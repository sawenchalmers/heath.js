// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openProjectStore, type ProjectStore } from './projects.ts';

/** The sessions saved in the file, oldest first. */
const savedSessions = (path: string) => {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    return db.prepare('SELECT session FROM project_saves ORDER BY id').all().map(row => (row as { session: string }).session);
  } finally {
    db.close();
  }
};

let folder: string;
let store: ProjectStore | undefined;
beforeEach(() => { folder = mkdtempSync(join(tmpdir(), 'heath-projects-')); });
// Closed here too, so a failed assertion doesn't leave the file open (Windows can't delete an open file).
afterEach(() => {
  store?.close();
  store = undefined;
  rmSync(folder, { recursive: true, force: true });
});
/** Close the store now, e.g. before reading the file directly. */
const closeStore = () => {
  store?.close();
  store = undefined;
};

describe('openProjectStore', () => {
  it('keeps every save, and reads the newest per user', () => {
    const path = join(folder, 'heath.db');
    store = openProjectStore(path);
    store.save('abcde', '{"v":1}', new Date('2026-12-02T10:00:00Z'));
    store.save('fghij', '{"v":"other"}', new Date('2026-12-02T10:30:00Z'));
    store.save('abcde', '{"v":2}', new Date('2026-12-02T11:00:00Z'));
    expect(store.read('abcde')).toEqual({ savedAt: '2026-12-02T11:00:00.000Z', session: '{"v":2}' });
    expect(store.read('fghij')).toEqual({ savedAt: '2026-12-02T10:30:00.000Z', session: '{"v":"other"}' });
    expect(store.read('nobody')).toBeUndefined();
    closeStore();
    expect(savedSessions(path)).toEqual(['{"v":1}', '{"v":"other"}', '{"v":2}']);
  });

  it('takes the newest by save order, not by the time it carries', () => {
    store = openProjectStore(join(folder, 'heath.db'));
    store.save('abcde', '{"v":"first"}', new Date('2026-12-02T12:00:00Z'));
    // E.g. the clock went back: the later save is still the newest.
    store.save('abcde', '{"v":"second"}', new Date('2026-12-02T11:00:00Z'));
    expect(store.read('abcde')?.session).toBe('{"v":"second"}');
  });

  it("works in a file with the first version's table, leaving that table alone", () => {
    const path = join(folder, 'heath.db');
    const old = new DatabaseSync(path);
    old.exec(`CREATE TABLE projects (id INTEGER PRIMARY KEY, owner TEXT NOT NULL UNIQUE, session TEXT NOT NULL,
      saved_at TEXT NOT NULL, created_at TEXT NOT NULL)`);
    old.prepare('INSERT INTO projects (owner, session, saved_at, created_at) VALUES (?, ?, ?, ?)')
      .run('abcde', '{"v":"before"}', '2026-12-01T20:00:00.000Z', '2026-12-01T19:00:00.000Z');
    old.close();

    store = openProjectStore(path);
    expect(store.read('abcde')).toBeUndefined();
    store.save('abcde', '{"v":1}', new Date('2026-12-02T12:00:00Z'));
    store.save('abcde', '{"v":2}', new Date('2026-12-02T13:00:00Z'));
    expect(store.read('abcde')?.session).toBe('{"v":2}');
  });
});
