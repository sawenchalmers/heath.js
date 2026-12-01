import { describe, expect, it, vi } from 'vitest';
import { createProjectClient, createProjectSaver, ProjectClientError, projectClientUrl } from '../projectClient';
import type { HeathSession } from '../SessionFormat';

const session = (name: string) => ({ format: 'heath-session', version: 1, savedAt: name }) as unknown as HeathSession;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('projectClientUrl', () => {
  it('puts the calls under the base path', () => {
    expect(projectClientUrl('/heath/', 'project')).toBe('/heath/api/project');
    expect(projectClientUrl('/', 'me')).toBe('/api/me');
  });
});

describe('createProjectClient', () => {
  it('reads the saved project, or null when none is saved', async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(json(200, { savedAt: 't', session: { a: 1 } }))
      .mockResolvedValueOnce(json(404, { error: 'no project saved yet' }));
    const api = createProjectClient('/heath/', fetchFn);
    expect(await api.read()).toEqual({ savedAt: 't', session: { a: 1 } });
    expect(await api.read()).toBeNull();
    expect(fetchFn).toHaveBeenCalledWith('/heath/api/project', expect.anything());
  });

  it('saves as JSON with PUT', async () => {
    const fetchFn = vi.fn().mockResolvedValue(json(200, { savedAt: 't' }));
    expect(await createProjectClient('/', fetchFn).save(session('a'))).toEqual({ savedAt: 't' });
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('/api/project');
    expect(init.method).toBe('PUT');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body)).toEqual({ session: session('a') });
  });

  it("gives the backend's reason and status on a failure", async () => {
    const api = createProjectClient('/', vi.fn().mockResolvedValue(json(401, { error: 'not logged in' })));
    await expect(api.me()).rejects.toMatchObject({ status: 401, message: 'not logged in' });
    // A 404 from anything but reading the project is still an error.
    await expect(createProjectClient('/', vi.fn().mockResolvedValue(json(404, { error: 'no such call' }))).me()).rejects.toMatchObject({ status: 404 });
  });

  it("refuses a successful answer that isn't the backend's", async () => {
    const page = new Response('<html>Log in</html>', { status: 200 });
    await expect(createProjectClient('/', vi.fn().mockResolvedValue(page)).save(session('a'))).rejects.toBeInstanceOf(ProjectClientError);
    await expect(createProjectClient('/', vi.fn().mockResolvedValue(json(200, { ok: true }))).save(session('a'))).rejects.toBeInstanceOf(ProjectClientError);
    await expect(createProjectClient('/', vi.fn().mockResolvedValue(json(200, { savedAt: 't' }))).read()).rejects.toBeInstanceOf(ProjectClientError);
  });

  it(`takes only the backend's own 404 for "nothing saved"`, async () => {
    const page404 = new Response('<html>Not Found</html>', { status: 404 });
    await expect(createProjectClient('/', vi.fn().mockResolvedValue(page404)).read()).rejects.toMatchObject({ status: 404, fromBackend: false });
    expect(await createProjectClient('/', vi.fn().mockResolvedValue(json(404, { error: 'no project saved yet' }))).read()).toBeNull();
  });

  it('gives up on a backend that takes too long', async () => {
    // A fetch that never answers, but stops when its signal does.
    const hanging = vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
    }));
    await expect(createProjectClient('/', hanging, 20).read()).rejects.toMatchObject({ status: 0 });
  });

  it('turns an unreachable backend or a non-JSON answer into an error', async () => {
    await expect(createProjectClient('/', vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))).read())
      .rejects.toMatchObject({ status: 0 });
    const html = new Response('<html>Bad gateway</html>', { status: 502 });
    await expect(createProjectClient('/', vi.fn().mockResolvedValue(html)).read()).rejects.toBeInstanceOf(ProjectClientError);
  });
});

describe('createProjectSaver', () => {
  /** A save the test finishes by hand, to control the order. */
  const controlledSave = () => {
    const pending: Array<{ session: HeathSession; finish: () => void; fail: () => void }> = [];
    const save = (s: HeathSession) => new Promise<{ savedAt: string }>((resolve, reject) => {
      pending.push({ session: s, finish: () => resolve({ savedAt: s.savedAt }), fail: () => reject(new Error('down')) });
    });
    return { save, pending };
  };
  const flush = () => new Promise(resolve => setTimeout(resolve, 0));

  it('sends one save at a time, and only the newest of those waiting', async () => {
    const { save, pending } = controlledSave();
    const results: unknown[] = [];
    const saver = createProjectSaver(save, outcome => results.push(outcome));
    for (const name of ['1', '2', '3']) saver.save(session(name));
    expect(pending.map(p => p.session.savedAt)).toEqual(['1']);
    pending[0].finish();
    await flush();
    expect(pending.map(p => p.session.savedAt)).toEqual(['1', '3']);
    pending[1].finish();
    await flush();
    // Only the newest save's outcome: 1's answer came while 3 was waiting.
    expect(results).toEqual([{ savedAt: '3' }]);
    saver.save(session('4'));
    expect(pending.map(p => p.session.savedAt)).toEqual(['1', '3', '4']);
  });

  it('reports a failed save when nothing else is waiting', async () => {
    const { save, pending } = controlledSave();
    const results: unknown[] = [];
    const saver = createProjectSaver(save, outcome => results.push(outcome));
    saver.save(session('1'));
    pending[0].fail();
    await flush();
    expect(results).toEqual([{ error: new Error('down') }]);
  });

  it('goes on with the next after a failed save, and reports only the newest', async () => {
    const { save, pending } = controlledSave();
    const results: unknown[] = [];
    const saver = createProjectSaver(save, outcome => results.push(outcome));
    saver.save(session('1'));
    saver.save(session('2'));
    pending[0].fail();
    await flush();
    pending[1].finish();
    await flush();
    expect(results).toEqual([{ savedAt: '2' }]);
  });
});
