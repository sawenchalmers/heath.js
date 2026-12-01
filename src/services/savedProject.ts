// The user's saved project (#56), between the app and heath-backend: when a save may go out, and the "Continue?" offer.
// Plain TypeScript, so it can be tested without the app; SimpleBuildingCreator only shows what it reports.
import { createProjectSaver, type ProjectClient, type SavedProject } from './projectClient';
import type { HeathSession } from './SessionFormat';

/**
 * How the newest save is going. "kept": not saved, because a saved project turned up that the user hasn't answered yet
 * (the lookup when the app opened had failed); it wasn't replaced.
 */
export type ProjectSaveState = 'saving' | 'saved' | 'failed' | 'kept';

export interface SavedProjectEvents {
  /** A saved project to offer ("Continue where you left off?"), or null when the offer closes. */
  onOffer: (saved: SavedProject | null) => void;
  /** How the newest save is going. */
  onSave: (state: ProjectSaveState) => void;
}

/**
 * The saved project. A save never replaces a project the user hasn't seen: until a lookup has worked (e.g. the backend
 * was restarting when the app opened), each save looks first, and while the offer is open, nothing is saved. Each
 * session is checked with `check` first (heath.js's own reader, which throws on a session it couldn't open again).
 */
export const createSavedProject = (
  client: Pick<ProjectClient, 'read' | 'save'>,
  check: (session: HeathSession) => unknown,
  events: SavedProjectEvents,
) => {
  /** Whether a lookup has worked. */
  let known = false;
  let offer: SavedProject | null = null;
  /** The lookup on its way, shared by everyone waiting for it. */
  let lookup: Promise<void> | null = null;
  /** The newest save didn't go out (it failed its check, its lookup, or was kept back): an older save's answer is old news. */
  let newestStopped = false;

  const saver = createProjectSaver(client.save, outcome => {
    if (newestStopped) return;
    if ('error' in outcome) console.warn('The project was not saved:', outcome.error);
    events.onSave('error' in outcome ? 'failed' : 'saved');
  });
  const setOffer = (saved: SavedProject | null) => {
    offer = saved;
    events.onOffer(saved);
  };
  /** The newest save stops here, for `reason`. */
  const stop = (state: 'failed' | 'kept', reason?: string, problem?: unknown) => {
    newestStopped = true;
    if (reason) console.warn(`The project was not saved: ${reason}`, problem);
    events.onSave(state);
  };

  /** Look up the saved project and offer it, if there is one; rejects if the backend didn't answer. */
  const lookUp = (): Promise<void> => {
    lookup ??= client.read()
      .then(saved => {
        known = true;
        if (saved) setOffer(saved);
      })
      .finally(() => { lookup = null; });
    return lookup;
  };

  return {
    lookUp,
    /** Save `session` as the user's project, once that can't replace a project they haven't seen. */
    save: (session: HeathSession): void => {
      try {
        check(session);
      } catch (problem) {
        stop('failed', "heath.js couldn't open it again.", problem);
        return;
      }
      events.onSave('saving');
      const send = () => {
        if (offer) return stop('kept');
        newestStopped = false;
        saver.save(session);
      };
      if (known) send();
      else lookUp().then(send, error => stop('failed', "the saved project couldn't be looked up.", error));
    },
    /** "Continue": closes the offer and gives its project, to open. */
    takeOffer: (): SavedProject | null => {
      const saved = offer;
      setOffer(null);
      return saved;
    },
    /** "Start new": closes the offer; the next run's save replaces the saved project. */
    dismissOffer: (): void => setOffer(null),
  };
};

export type SavedProjectController = ReturnType<typeof createSavedProject>;
