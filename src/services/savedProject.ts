import { createProjectSaver, type ProjectClient, type SavedProject } from './projectClient';
import type { HeathSession } from './SessionFormat';

/** How the newest save is going. */
export type ProjectSaveState = 'saving' | 'saved' | 'failed';

export interface SavedProjectEvents {
  /** A saved project to offer ("Continue where you left off?"), or null when the offer closes. */
  onOffer: (saved: SavedProject | null) => void;
  /** How the newest save is going. */
  onSave: (state: ProjectSaveState) => void;
}

/**
 * The user's saved project (#56): looked up once when the app opens, then saved after each run. Saves go out only after
 * the lookup worked and the offer was answered, and only sessions that pass `check` (heath.js's reader).
 */
export const createSavedProject = (
  client: Pick<ProjectClient, 'read' | 'save'>,
  check: (session: HeathSession) => unknown,
  events: SavedProjectEvents,
) => {
  let lookupWorked = false;
  let offeredProject: SavedProject | null = null;
  /** The newest save failed its check and wasn't sent, so an older save's later answer isn't news. */
  let newestSaveStopped = false;

  const saver = createProjectSaver(client.save, outcome => {
    if (newestSaveStopped) return;
    if ('error' in outcome) console.warn('The project was not saved:', outcome.error);
    events.onSave('error' in outcome ? 'failed' : 'saved');
  });
  const offer = (saved: SavedProject | null) => {
    offeredProject = saved;
    events.onOffer(saved);
  };

  return {
    /** Look up the saved project and offer it, if there is one; rejects if the backend didn't answer. */
    lookUp: async (): Promise<void> => {
      const saved = await client.read();
      lookupWorked = true;
      if (saved) offer(saved);
    },
    /** Save `session` as the user's project. Ignored before the lookup worked or while the offer is open (Run is disabled then). */
    save: (session: HeathSession): void => {
      if (!lookupWorked || offeredProject) return;
      try {
        check(session);
      } catch (problem) {
        newestSaveStopped = true;
        console.warn("The project was not saved: heath.js couldn't open it again.", problem);
        events.onSave('failed');
        return;
      }
      newestSaveStopped = false;
      events.onSave('saving');
      saver.save(session);
    },
    /** "Continue": closes the offer and gives its project, to open. */
    takeOffer: (): SavedProject | null => {
      const saved = offeredProject;
      offer(null);
      return saved;
    },
    /** "Start new": closes the offer; the next run's save replaces the saved project. */
    dismissOffer: (): void => offer(null),
  };
};
