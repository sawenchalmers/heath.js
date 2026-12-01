// heath-backend's API, as the contract on #56 describes it: who is asking, and their one saved project.
import type { ProjectStore } from './projects.ts';

/** The session format's name; a test checks it matches heath.js's own (src/services/SessionFormat.ts). */
export const SESSION_FORMAT = 'heath-session';

/** A request as the API sees it: the HTTP details it needs, with the body already read. */
export type ApiRequest = {
  method: string;
  path: string;
  /** The front page's X-Ace-User header: the logged-in CID. */
  user: string | undefined;
  contentType: string | undefined;
  body: string;
};

export type ApiResponse = { status: number; body: unknown };

const error = (status: number, reason: string): ApiResponse => ({ status, body: { error: reason } });

/**
 * The CID as one spelling (trimmed, lowercase, as the front page's admin page does), or undefined if missing. The header
 * is trusted because the front page's Apache *replaces* it (`RequestHeader set`) with the logged-in user; a request
 * repeating it would otherwise arrive as one joined value ("abcde, fghij").
 */
export const userOf = (header: string | undefined): string | undefined => header?.trim().toLowerCase() || undefined;

/** Whether a value has a session's outline; heath.js's reader checks the rest when it opens the project. */
export const looksLikeSession = (value: unknown): boolean =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
  && (value as { format?: unknown }).format === SESSION_FORMAT
  && Number.isInteger((value as { version?: unknown }).version);

/** Answers one request: GET /api/me, GET /api/project, PUT /api/project. */
export const handleApiRequest = (request: ApiRequest, store: ProjectStore, now: () => Date = () => new Date()): ApiResponse => {
  const routes: Record<string, string[]> = { '/api/me': ['GET'], '/api/project': ['GET', 'PUT'] };
  const methods = routes[request.path];
  if (!methods) return error(404, 'no such call');
  if (!methods.includes(request.method)) return error(405, 'method not allowed');

  const user = userOf(request.user);
  if (!user) return error(401, 'not logged in');

  if (request.path === '/api/me') return { status: 200, body: { cid: user } };

  if (request.method === 'GET') {
    const saved = store.read(user);
    if (!saved) return error(404, 'no project saved yet');
    return { status: 200, body: { savedAt: saved.savedAt, session: JSON.parse(saved.session) } };
  }

  // PUT: JSON only. Browsers won't send that from another site without CORS permission, which the backend never
  // gives, so another site can't save in a logged-in user's name.
  if (!request.contentType?.toLowerCase().startsWith('application/json')) return error(415, 'expected application/json');
  let parsed: unknown;
  try {
    parsed = JSON.parse(request.body);
  } catch {
    return error(400, 'not valid JSON');
  }
  const session = (parsed as { session?: unknown } | null)?.session;
  if (!looksLikeSession(session)) return error(400, `not a ${SESSION_FORMAT}`);
  const saved = store.save(user, JSON.stringify(session), now());
  return { status: 200, body: { savedAt: saved.savedAt } };
};
