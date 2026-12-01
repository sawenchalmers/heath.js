// heath.js's client for heath-backend's API (#56): the user's one saved project. The contract is on #56; the backend is
// in backend/. Under the app's base path: /heath/api/… on the server; in dev, Vite forwards /api/… to `npm run backend`.
import type { HeathSession } from './SessionFormat';

/** The user's saved project, as the backend gives it back. The session is unchecked: open it with readSession. */
export interface SavedProject { savedAt: string; session: unknown }

/** A call to the backend that didn't work: `status` is the HTTP status, or 0 if the backend couldn't be reached. */
export class ProjectClientError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = 'ProjectClientError';
  }
}

/** The fetch the calls use; tests pass their own. */
type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/** The backend's address for a call, under the app's base path (which ends in /). */
export const projectClientUrl = (base: string, call: 'me' | 'project') => `${base}api/${call}`;

/** Sends one call and reads its JSON answer; a failure becomes a ProjectClientError with the backend's reason. */
const call = async <T>(fetchFn: Fetch, url: string, init?: RequestInit): Promise<T> => {
  let response: Response;
  try {
    response = await fetchFn(url, { ...init, headers: { Accept: 'application/json', ...init?.headers } });
  } catch (error) {
    throw new ProjectClientError(0, error instanceof Error ? error.message : 'The backend could not be reached.');
  }
  const body = await response.json().catch(() => null) as { error?: string } | null;
  if (!response.ok) throw new ProjectClientError(response.status, body?.error ?? `The backend answered ${response.status}.`);
  return body as T;
};

/** A client for the three calls of the contract, against the backend under `base`. */
export const createProjectClient = (base: string = import.meta.env.BASE_URL, fetchFn: Fetch = (input, init) => fetch(input, init)) => ({
  /** Who the front page says is logged in. */
  me: () => call<{ cid: string }>(fetchFn, projectClientUrl(base, 'me')),
  /** The user's saved project, or null if none is saved yet. */
  read: async (): Promise<SavedProject | null> => {
    try {
      return await call<SavedProject>(fetchFn, projectClientUrl(base, 'project'));
    } catch (error) {
      if (error instanceof ProjectClientError && error.status === 404) return null;
      throw error;
    }
  },
  /** Saves the project (replacing the saved one: the last save wins); answers when it was saved. */
  save: (session: HeathSession) => call<{ savedAt: string }>(fetchFn, projectClientUrl(base, 'project'), {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ session }),
  }),
});

export type ProjectClient = ReturnType<typeof createProjectClient>;

/** How a save went. */
export type SaveOutcome = { savedAt: string } | { error: unknown };

/**
 * Saves one session at a time, in order: a save asked for while another is on its way waits, and only the newest
 * waiting one is sent. Two saves sent together could arrive in either order, and the older one could win.
 * `onResult` hears each sent save's outcome.
 */
export const createProjectSaver = (save: (session: HeathSession) => Promise<{ savedAt: string }>, onResult: (outcome: SaveOutcome) => void) => {
  let sending = false;
  let waiting: HeathSession | null = null;
  const send = async (session: HeathSession) => {
    sending = true;
    try {
      onResult(await save(session));
    } catch (error) {
      onResult({ error });
    }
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
