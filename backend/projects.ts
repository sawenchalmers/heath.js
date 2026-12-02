// The saved projects: one SQLite file, every save of every user kept as its own row; a user's project is their newest
// save (#56, #151).
import { DatabaseSync } from 'node:sqlite';

/** A user's saved project: the session as JSON text, and when it was saved. */
export type SavedProject = { savedAt: string; session: string };

/** Reads and saves projects; `close` ends the connection when the server stops. */
export type ProjectStore = {
  read: (owner: string) => SavedProject | undefined;
  save: (owner: string, session: string, now: Date) => SavedProject;
  close: () => void;
};

/** Opens (or creates) the projects file at `path`; ":memory:" keeps it in memory, for tests. */
export const openProjectStore = (path: string): ProjectStore => {
  const db = new DatabaseSync(path);
  // WAL: a crash mid-save leaves the last complete save; busy_timeout: wait briefly instead of failing on a lock.
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS project_saves (
      id INTEGER PRIMARY KEY,
      owner TEXT NOT NULL,
      session TEXT NOT NULL,
      saved_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS project_saves_by_owner ON project_saves (owner, id);
  `);
  const newest = db.prepare('SELECT session, saved_at FROM project_saves WHERE owner = ? ORDER BY id DESC LIMIT 1');
  // Every save is a new row, so earlier versions (and abandoned projects) stay; the newest one is the project.
  const insert = db.prepare('INSERT INTO project_saves (owner, session, saved_at) VALUES (?, ?, ?)');
  return {
    read: owner => {
      const row = newest.get(owner) as { session: string; saved_at: string } | undefined;
      return row && { savedAt: row.saved_at, session: row.session };
    },
    save: (owner, session, now) => {
      const savedAt = now.toISOString();
      insert.run(owner, session, savedAt);
      return { savedAt, session };
    },
    close: () => db.close(),
  };
};
