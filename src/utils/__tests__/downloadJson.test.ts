import { describe, expect, it } from 'vitest';
import { snapshotFileName } from '../downloadJson';

describe('snapshotFileName', () => {
  const now = new Date(2026, 10, 26, 15, 34, 7); // 26 Nov 2026, 15:34:07 local time

  it("names a snapshot after the current option, with the date and time to the second", () => {
    expect(snapshotFileName('Taller', now)).toBe('Taller_261126_153407.heath.json');
  });

  it('uses "heath" for the starting baseline or no name', () => {
    expect(snapshotFileName('Baseline', now)).toBe('heath_261126_153407.heath.json');
    expect(snapshotFileName(undefined, now)).toBe('heath_261126_153407.heath.json');
    expect(snapshotFileName(' / ', now)).toBe('heath_261126_153407.heath.json');
  });

  it('replaces spaces and characters file systems refuse', () => {
    expect(snapshotFileName('Taller, more glass: v2?', now)).toBe('Taller,-more-glass-v2_261126_153407.heath.json');
  });

  it('shortens long names to 60 characters without a "-" at the end or half an emoji', () => {
    expect(snapshotFileName(`${'a'.repeat(59)} b`, now)).toBe(`${'a'.repeat(59)}_261126_153407.heath.json`);
    expect(snapshotFileName(`${'a'.repeat(59)}🏠🏠`, now)).toBe(`${'a'.repeat(59)}🏠_261126_153407.heath.json`);
  });
});
