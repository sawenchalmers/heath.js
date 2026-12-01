// heath.js's client for heath-backend's API (#56): the user's one saved project. The contract is on #56; the backend is
// in backend/. Under the app's base path: /heath/api/… on the server; in dev, Vite forwards /api/… to `npm run backend`.
import type { HeathSession } from './SessionFormat';

/** The user's saved project, as the backend gives it back. The session is unchecked: open it with readSession. */
export interface SavedProject { savedAt: string; session: unknown }

/**
 * A call to the backend that didn't work: `status` is the HTTP status, or 0 if the backend couldn't be reached or took
 * too long. `fromBackend`: the answer was the backend's own (its JSON `{ error }`), not e.g. a proxy's error page.
 */
export class ProjectClientError extends Error {
  constructor(readonly status: number, message: string, readonly fromBackend = false) {
    super(message);
    this.name = 'ProjectClientError';
  }
}

/** The fetch the calls use; tests pass their own. */
type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/** The backend's address for a call, under the app's base path (which ends in /). */
export const projectClientUrl = (base: string, call: 'me' | 'project') => `${base}api/${call}`;

/**
 * Sends one call and reads its JSON answer; a failure becomes a ProjectClientError with the backend's reason. An answer
 * that `isExpected` rejects is a failure too, e.g. a login page or a proxy's page answering "200 OK" instead of the backend.
 */
const call = async <T>(fetchFn: Fetch, url: string, timeoutMs: number, isExpected: (body: unknown) => boolean, init?: RequestInit): Promise<T> => {
  let response: Response;
  let body: { error?: unknown } | null;
  try {
    // A time limit, so a backend that hangs fails the call instead of holding every later save.
    response = await fetchFn(url, { ...init, signal: AbortSignal.timeout(timeoutMs), headers: { Accept: 'application/json', ...init?.headers } });
    body = await response.json().catch(() => null) as { error?: unknown } | null;
  } catch (error) {
    throw new ProjectClientError(0, error instanceof Error ? error.message : 'The backend could not be reached.');
  }
  if (!response.ok) {
    const fromBackend = typeof body?.error === 'string';
    throw new ProjectClientError(response.status, fromBackend ? String(body!.error) : `The backend answered ${response.status}.`, fromBackend);
  }
  if (!isExpected(body)) throw new ProjectClientError(response.status, "The backend's answer wasn't what it should be.");
  return body as T;
};

/** Whether `body` is an object with each of `keys` as a string (or, for "session", any object). */
const hasFields = (...keys: string[]) => (body: unknown) => typeof body === 'object' && body !== null
  && keys.every(key => key === 'session'
    ? typeof (body as Record<string, unknown>)[key] === 'object' && (body as Record<string, unknown>)[key] !== null
    : typeof (body as Record<string, unknown>)[key] === 'string');

/** A client for the three calls of the contract, against the backend under `base`; each call fails after `timeoutMs`. */
export const createProjectClient = (base: string = import.meta.env.BASE_URL, fetchFn: Fetch = (input, init) => fetch(input, init), timeoutMs = 30_000) => ({
  /** Who the front page says is logged in. */
  me: () => call<{ cid: string }>(fetchFn, projectClientUrl(base, 'me'), timeoutMs, hasFields('cid')),
  /** The user's saved project, or null if none is saved yet. */
  read: async (): Promise<SavedProject | null> => {
    try {
      return await call<SavedProject>(fetchFn, projectClientUrl(base, 'project'), timeoutMs, hasFields('savedAt', 'session'));
    } catch (error) {
      // Only the backend's own 404 means "nothing saved": another (e.g. the front page's, while it's being set up)
      // says nothing about the project, and taking it for "nothing saved" could let a save replace an unseen project.
      if (error instanceof ProjectClientError && error.status === 404 && error.fromBackend) return null;
      throw error;
    }
  },
  /** Saves the project (replacing the saved one: the last save wins); answers when it was saved. */
  save: (session: HeathSession) => call<{ savedAt: string }>(fetchFn, projectClientUrl(base, 'project'), timeoutMs, hasFields('savedAt'), {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ session }),
  }),
});

export type ProjectClient = ReturnType<typeof createProjectClient>;

/** How a save went. */
export type SaveOutcome = { savedAt: string } | { error: unknown };

/**
 * Saves one session at a time, in order: a save asked for while another is on its way waits, and only the newest
 * waiting one is sent. Two saves sent together could arrive in either order, and the older one could win.
 * `onResult` hears an outcome only when no other save is waiting: the newest save is the one that counts, since it
 * holds every earlier change, so "saved" isn't said while a newer save is still on its way.
 */
export const createProjectSaver = (save: (session: HeathSession) => Promise<{ savedAt: string }>, onResult: (outcome: SaveOutcome) => void) => {
  let sending = false;
  let waiting: HeathSession | null = null;
  const send = async (session: HeathSession) => {
    sending = true;
    let outcome: SaveOutcome;
    try {
      outcome = await save(session);
    } catch (error) {
      outcome = { error };
    }
    if (!waiting) onResult(outcome);
    const next = waiting;
    waiting = null;
    if (next) await send(next);
    else sending = false;
  };
  return {
    /** Save `session` now, or after the save on its way (replacing any other waiting one). */
    save: (session: HeathSession): void => {
      if (sending) waiting = session;
      else void send(session);
    },
  };
};
