import { createProjectSaver, type ProjectClient, type SavedProject } from './projectClient';
import type { HeathSession } from './SessionFormat';

/** How the newest save is going. */
export type ProjectSaveState = 'saving' | 'saved' | 'failed';

export interface SavedProjectEvents {
  /** How the newest save is going. */
  onSave: (state: ProjectSaveState) => void;
}

/**
 * The user's saved project (#56): looked up once when the app opens and continued (#156), then saved with each run,
 * on New project and when a custom construction is added or edited.
 * Saves go out only after the lookup worked, and only sessions that pass `check` (heath.js's reader).
 */
export const createSavedProject = (
  client: Pick<ProjectClient, 'read' | 'save'>,
  check: (session: HeathSession) => unknown,
  events: SavedProjectEvents,
) => {
  let lookupWorked = false;
  /** The newest save failed its check and wasn't sent, so an older save's later answer isn't news. */
  let newestSaveStopped = false;

  const saver = createProjectSaver(client.save, outcome => {
    if (newestSaveStopped) return;
    if ('error' in outcome) console.warn('The project was not saved:', outcome.error);
    events.onSave('error' in outcome ? 'failed' : 'saved');
  });

  return {
    /** The saved project to continue, or null if there is none; rejects if the backend didn't answer. */
    lookUp: async (): Promise<SavedProject | null> => {
      const saved = await client.read();
      lookupWorked = true;
      return saved;
    },
    /** Save `session` as the user's project. Ignored before the lookup worked (Run is disabled then). */
    save: (session: HeathSession): void => {
      if (!lookupWorked) return;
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
  };
};
