import { describe, expect, it, vi } from 'vitest';
import { createSavedProject, type ProjectSaveState } from '../savedProject';
import type { SavedProject } from '../projectClient';
import type { HeathSession } from '../SessionFormat';

const session = (name: string) => ({ format: 'heath-session', version: 1, savedAt: name }) as unknown as HeathSession;
const saved: SavedProject = { savedAt: '2026-11-30T10:00:00.000Z', session: session('last week') };
const flush = () => new Promise(resolve => setTimeout(resolve, 0));

/** A stand-in backend: `read` answers with `project` (or fails), and the test answers each save by hand. */
const standIn = (project: SavedProject | null | 'down' = null) => {
  const saves: Array<{ session: HeathSession; answer: () => void; fail: () => void }> = [];
  const client = {
    read: vi.fn(async () => {
      if (project === 'down') throw new Error('down');
      return project;
    }),
    save: vi.fn((s: HeathSession) => new Promise<{ savedAt: string }>((resolve, reject) =>
      saves.push({ session: s, answer: () => resolve({ savedAt: 'now' }), fail: () => reject(new Error('down')) }))),
  };
  const states: ProjectSaveState[] = [];
  const offers: Array<SavedProject | null> = [];
  const check = vi.fn();
  const savedProject = createSavedProject(client, check, { onOffer: offer => offers.push(offer), onSave: state => states.push(state) });
  return { saves, states, offers, check, savedProject };
};

describe('createSavedProject', () => {
  it('saves nothing until the lookup has worked', async () => {
    const { saves, states, savedProject } = standIn('down');
    savedProject.save(session('before'));
    await expect(savedProject.lookUp()).rejects.toThrow('down');
    savedProject.save(session('after a failed lookup'));
    expect(saves).toHaveLength(0);
    expect(states).toEqual([]);
  });

  it('saves after a lookup that found nothing, and reports the outcome', async () => {
    const { saves, states, savedProject } = standIn(null);
    await savedProject.lookUp();
    savedProject.save(session('a'));
    expect(saves.map(s => s.session.savedAt)).toEqual(['a']);
    saves[0].answer();
    await flush();
    expect(states).toEqual(['saving', 'saved']);
  });

  it('offers a saved project, and saves nothing until the offer is answered', async () => {
    const { saves, states, offers, savedProject } = standIn(saved);
    await savedProject.lookUp();
    expect(offers).toEqual([saved]);
    savedProject.save(session('while offered'));
    expect(saves).toHaveLength(0);
    expect(states).toEqual([]);
    savedProject.dismissOffer();
    savedProject.save(session('after Start new'));
    expect(saves.map(s => s.session.savedAt)).toEqual(['after Start new']);
  });

  it('gives the offered project to Continue, and closes the offer', async () => {
    const { offers, savedProject } = standIn(saved);
    await savedProject.lookUp();
    expect(savedProject.takeOffer()).toBe(saved);
    expect(offers).toEqual([saved, null]);
    expect(savedProject.takeOffer()).toBeNull();
  });

  it('sends nothing for a session that fails its check, and an older save answering later changes nothing', async () => {
    const { saves, states, check, savedProject } = standIn(null);
    await savedProject.lookUp();
    savedProject.save(session('start'));
    check.mockImplementationOnce(() => { throw new Error('unreadable'); });
    savedProject.save(session('end'));
    expect(saves.map(s => s.session.savedAt)).toEqual(['start']);
    saves[0].answer();
    await flush();
    expect(states).toEqual(['saving', 'failed']);
  });

  it('shows the next good save as saved after one that failed its check', async () => {
    const { saves, states, check, savedProject } = standIn(null);
    await savedProject.lookUp();
    check.mockImplementationOnce(() => { throw new Error('unreadable'); });
    savedProject.save(session('unreadable'));
    savedProject.save(session('good'));
    saves[0].answer();
    await flush();
    expect(states).toEqual(['failed', 'saving', 'saved']);
  });

  it('reports a failed save', async () => {
    const { saves, states, savedProject } = standIn(null);
    await savedProject.lookUp();
    savedProject.save(session('a'));
    saves[0].fail();
    await flush();
    expect(states).toEqual(['saving', 'failed']);
  });
});
