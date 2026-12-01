// @vitest-environment node
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createBackendServer, MAX_BODY_BYTES, readBody } from './server.ts';
import { openProjectStore, type ProjectStore } from './projects.ts';

let store: ProjectStore;
let server: Server;
let base: string;

beforeEach(async () => {
  store = openProjectStore(':memory:');
  server = createBackendServer(store);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(async () => {
  await new Promise(resolve => server.close(resolve));
  store.close();
});

const session = { format: 'heath-session', version: 1 };

describe('the backend over HTTP', () => {
  it('saves and gives back a project, as JSON with no CORS headers', async () => {
    const saved = await fetch(`${base}/api/project`, {
      method: 'PUT', headers: { 'X-Ace-User': 'abcde', 'Content-Type': 'application/json' }, body: JSON.stringify({ session }),
    });
    expect(saved.status).toBe(200);
    const read = await fetch(`${base}/api/project`, { headers: { 'X-Ace-User': 'abcde', Origin: 'https://elsewhere.example' } });
    expect(read.headers.get('content-type')).toMatch(/^application\/json/);
    expect(read.headers.get('cache-control')).toBe('no-store');
    expect(read.headers.get('access-control-allow-origin')).toBeNull();
    expect((await read.json()).session).toEqual(session);
  });

  it('refuses a body over the limit, also without a Content-Length', async () => {
    const tooLarge = JSON.stringify({ session: { ...session, padding: 'x'.repeat(MAX_BODY_BYTES) } });
    const declared = await fetch(`${base}/api/project`, {
      method: 'PUT', headers: { 'X-Ace-User': 'abcde', 'Content-Type': 'application/json' }, body: tooLarge,
    });
    expect(declared.status).toBe(413);
    // A stream has no Content-Length, so the limit is found while reading.
    const streamed = await fetch(`${base}/api/project`, {
      method: 'PUT', headers: { 'X-Ace-User': 'abcde', 'Content-Type': 'application/json' }, duplex: 'half',
      body: new Blob([tooLarge]).stream(),
    } as RequestInit);
    expect(streamed.status).toBe(413);
    expect((await fetch(`${base}/api/project`, { headers: { 'X-Ace-User': 'abcde' } })).status).toBe(404);
  });

  it('ignores a query string', async () => {
    const me = await fetch(`${base}/api/me?x=1`, { headers: { 'X-Ace-User': 'abcde' } });
    expect(await me.json()).toEqual({ cid: 'abcde' });
  });
});

describe('readBody', () => {
  const chunks = async function* (...parts: string[]) { yield* parts; };

  it('joins the chunks', async () => {
    expect(await readBody(chunks('ab', 'cd'), 4)).toBe('abcd');
  });

  it('reads to the end, but keeps nothing past the limit', async () => {
    expect(await readBody(chunks('ab', 'cde'), 4)).toBe('too large');
  });

  it('counts bytes, not characters', async () => {
    expect(await readBody(chunks('åäö'), 3)).toBe('too large');
  });
});
