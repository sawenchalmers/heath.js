// The saved projects: one SQLite file, one project per user (#56).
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
    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY,
      owner TEXT NOT NULL UNIQUE,
      session TEXT NOT NULL,
      saved_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
  const readOne = db.prepare('SELECT session, saved_at FROM projects WHERE owner = ?');
  // One project per user for now (owner is unique): saving replaces it, and the last save wins.
  const upsert = db.prepare(`
    INSERT INTO projects (owner, session, saved_at, created_at) VALUES (?, ?, ?, ?)
    ON CONFLICT (owner) DO UPDATE SET session = excluded.session, saved_at = excluded.saved_at
  `);
  return {
    read: owner => {
      const row = readOne.get(owner) as { session: string; saved_at: string } | undefined;
      return row && { savedAt: row.saved_at, session: row.session };
    },
    save: (owner, session, now) => {
      const savedAt = now.toISOString();
      upsert.run(owner, session, savedAt, savedAt);
      return { savedAt, session };
    },
    close: () => db.close(),
  };
};
