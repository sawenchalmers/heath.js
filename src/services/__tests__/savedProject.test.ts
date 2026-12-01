import { describe, expect, it, vi } from 'vitest';
import { createSavedProject, type ProjectSaveState } from '../savedProject';
import type { SavedProject } from '../projectClient';
import type { HeathSession } from '../SessionFormat';

const session = (name: string) => ({ format: 'heath-session', version: 1, savedAt: name }) as unknown as HeathSession;
const saved: SavedProject = { savedAt: '2026-11-30T10:00:00.000Z', session: session('last week') };
const flush = () => new Promise(resolve => setTimeout(resolve, 0));

/** A stand-in backend whose lookups and saves the test answers by hand. */
const standIn = () => {
  const reads: Array<{ answer: (project: SavedProject | null) => void; fail: () => void }> = [];
  const saves: Array<{ session: HeathSession; answer: () => void; fail: () => void }> = [];
  const client = {
    read: vi.fn(() => new Promise<SavedProject | null>((resolve, reject) => reads.push({ answer: resolve, fail: () => reject(new Error('down')) }))),
    save: vi.fn((s: HeathSession) => new Promise<{ savedAt: string }>((resolve, reject) =>
      saves.push({ session: s, answer: () => resolve({ savedAt: 'now' }), fail: () => reject(new Error('down')) }))),
  };
  const states: ProjectSaveState[] = [];
  const offers: Array<SavedProject | null> = [];
  const check = vi.fn();
  const project = createSavedProject(client, check, { onOffer: offer => offers.push(offer), onSave: state => states.push(state) });
  return { client, reads, saves, states, offers, check, project };
};

describe('createSavedProject', () => {
  it('saves only once a lookup has worked, and looks again after one that failed', async () => {
    const { reads, saves, states, project } = standIn();
    project.lookUp().catch(() => {});
    reads[0].fail();
    await flush();
    project.save(session('a'));
    expect(reads).toHaveLength(2);
    expect(saves).toHaveLength(0);
    reads[1].answer(null);
    await flush();
    expect(saves.map(s => s.session.savedAt)).toEqual(['a']);
    saves[0].answer();
    await flush();
    expect(states).toEqual(['saving', 'saved']);
  });

  it('shares one lookup between saves waiting for it', async () => {
    const { reads, saves, project } = standIn();
    project.save(session('start'));
    project.save(session('end'));
    expect(reads).toHaveLength(1);
    reads[0].answer(null);
    await flush();
    expect(saves.map(s => s.session.savedAt)).toEqual(['start']);
  });

  it('keeps a saved project the user has not answered: offers it, and saves nothing until it is answered', async () => {
    const { reads, saves, states, offers, project } = standIn();
    project.save(session('a'));
    reads[0].answer(saved);
    await flush();
    expect(offers).toEqual([saved]);
    expect(saves).toHaveLength(0);
    expect(states).toEqual(['saving', 'kept']);
    project.save(session('b'));
    expect(saves).toHaveLength(0);
    project.dismissOffer();
    project.save(session('c'));
    expect(saves.map(s => s.session.savedAt)).toEqual(['c']);
  });

  it('gives the offered project to Continue, and closes the offer', async () => {
    const { reads, offers, project } = standIn();
    project.lookUp();
    reads[0].answer(saved);
    await flush();
    expect(project.takeOffer()).toBe(saved);
    expect(offers).toEqual([saved, null]);
    expect(project.takeOffer()).toBeNull();
  });

  it('sends nothing for a session that fails its check, and an older save answering later changes nothing', async () => {
    const { reads, saves, states, check, project } = standIn();
    project.lookUp();
    reads[0].answer(null);
    await flush();
    project.save(session('start'));
    check.mockImplementationOnce(() => { throw new Error('unreadable'); });
    project.save(session('end'));
    expect(saves.map(s => s.session.savedAt)).toEqual(['start']);
    saves[0].answer();
    await flush();
    expect(states).toEqual(['saving', 'failed']);
  });

  it('reports a failed save, and a failed lookup as failed', async () => {
    const { reads, saves, states, project } = standIn();
    project.save(session('a'));
    reads[0].fail();
    await flush();
    expect(states).toEqual(['saving', 'failed']);
    project.save(session('b'));
    reads[1].answer(null);
    await flush();
    saves[0].fail();
    await flush();
    expect(states).toEqual(['saving', 'failed', 'saving', 'failed']);
  });
});
