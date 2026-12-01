// @vitest-environment node
import { handleApiRequest, looksLikeSession, SESSION_FORMAT, type ApiRequest } from './api.ts';
import { openProjectStore, type ProjectStore } from './projects.ts';
import { SESSION_FORMAT as APP_SESSION_FORMAT } from '../src/services/SessionFormat';

const session = (name = 'A') => ({ format: SESSION_FORMAT, version: 1, savedAt: '2026-12-03T09:00:00.000Z', history: { name } });

const request = (overrides: Partial<ApiRequest>): ApiRequest => ({
  method: 'GET', path: '/api/me', user: 'abcde', contentType: undefined, body: '', ...overrides,
});
const put = (user: string | undefined, body: unknown, contentType = 'application/json') =>
  request({ method: 'PUT', path: '/api/project', user, contentType, body: typeof body === 'string' ? body : JSON.stringify(body) });

let store: ProjectStore;
beforeEach(() => { store = openProjectStore(':memory:'); });
afterEach(() => store.close());

describe('handleApiRequest', () => {
  it('uses the same format name as the app', () => {
    expect(SESSION_FORMAT).toBe(APP_SESSION_FORMAT);
  });

  it('refuses every call without a user', () => {
    const nobody = { user: undefined };
    for (const r of [request(nobody), request({ ...nobody, path: '/api/project' }), put(undefined, { session: session() }), request({ user: '  ' })]) {
      expect(handleApiRequest(r, store).status).toBe(401);
    }
  });

  it('answers who is asking, as one spelling', () => {
    expect(handleApiRequest(request({ user: ' ABCDE ' }), store)).toEqual({ status: 200, body: { cid: 'abcde' } });
  });

  it('has no project before the first save, then gives back what was saved', () => {
    expect(handleApiRequest(request({ path: '/api/project' }), store).status).toBe(404);
    const now = new Date('2026-12-03T10:15:00.000Z');
    expect(handleApiRequest(put('abcde', { session: session() }), store, () => now))
      .toEqual({ status: 200, body: { savedAt: '2026-12-03T10:15:00.000Z' } });
    expect(handleApiRequest(request({ path: '/api/project' }), store))
      .toEqual({ status: 200, body: { savedAt: '2026-12-03T10:15:00.000Z', session: session() } });
  });

  it('lets the last save win, for any spelling of the same user', () => {
    handleApiRequest(put('abcde', { session: session('first') }), store, () => new Date('2026-12-03T10:00:00Z'));
    handleApiRequest(put('ABCDE ', { session: session('second') }), store, () => new Date('2026-12-03T11:00:00Z'));
    expect(handleApiRequest(request({ path: '/api/project' }), store).body)
      .toEqual({ savedAt: '2026-12-03T11:00:00.000Z', session: session('second') });
  });

  it("never gives one user another's project", () => {
    handleApiRequest(put('abcde', { session: session('mine') }), store);
    expect(handleApiRequest(request({ path: '/api/project', user: 'fghij' }), store).status).toBe(404);
    handleApiRequest(put('fghij', { session: session('theirs') }), store);
    expect((handleApiRequest(request({ path: '/api/project' }), store).body as { session: unknown }).session).toEqual(session('mine'));
  });

  it('saves only JSON', () => {
    expect(handleApiRequest(put('abcde', { session: session() }, 'text/plain'), store).status).toBe(415);
    expect(handleApiRequest(put('abcde', { session: session() }, ''), store).status).toBe(415);
    expect(handleApiRequest(put('abcde', { session: session() }, 'Application/JSON; charset=utf-8'), store).status).toBe(200);
  });

  it('refuses a body that is not a session', () => {
    for (const body of ['{', 'null', '[]', {}, { session: null }, { session: [] }, { session: { ...session(), format: 'other' } },
      { session: { ...session(), version: '1' } }, { session: { ...session(), version: 1.5 } }]) {
      expect(handleApiRequest(put('abcde', body), store).status).toBe(400);
    }
    expect(handleApiRequest(request({ path: '/api/project' }), store).status).toBe(404);
  });

  it('answers unknown calls and methods', () => {
    expect(handleApiRequest(request({ path: '/api/projects' }), store).status).toBe(404);
    expect(handleApiRequest(request({ path: '/api/me', method: 'PUT' }), store).status).toBe(405);
    expect(handleApiRequest(request({ path: '/api/project', method: 'DELETE' }), store).status).toBe(405);
  });
});

describe('looksLikeSession', () => {
  it('needs the format name and a whole-number version', () => {
    expect(looksLikeSession(session())).toBe(true);
    expect(looksLikeSession({ format: SESSION_FORMAT })).toBe(false);
    expect(looksLikeSession('heath-session')).toBe(false);
  });
});
