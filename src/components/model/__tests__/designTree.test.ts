import { describe, expect, it } from 'vitest';
import { daylightAutonomyState, layoutDesignTree, openingView, READABLE_ZOOM } from '../designTree';
import type { DesignNode } from '../../../types/designExploration';

/** The layout as "id: column,row" strings, for compact expectations. */
const laidOut = (items: Parameters<typeof layoutDesignTree>[0]) =>
  [...layoutDesignTree(items)].map(([id, p]) => `${id}: ${p.column},${p.row}`);

describe('daylightAutonomyState', () => {
  const node = (status?: 'idle' | 'queued' | 'running' | 'complete' | 'failed') => ({ id: 'n', name: 'n', timestamp: new Date(), buildings: [],
    metrics: { globalWarmingPotential: 0, spatialDaylightAutonomy: 0 }, ...(status ? { daylightRun: { status } } : {}) }) as DesignNode;
  it('has a value only once the run completed, 0% included', () => {
    expect(daylightAutonomyState(node('complete'))).toBe('complete');
    expect(daylightAutonomyState(node('queued'))).toBe('running');
    expect(daylightAutonomyState(node('running'))).toBe('running');
    expect(daylightAutonomyState(node('failed'))).toBe('failed');
    expect(daylightAutonomyState(node('idle'))).toBe('not run');
    expect(daylightAutonomyState(node())).toBe('not run');
  });
});

describe('layoutDesignTree', () => {
  it('keeps a line of runs on one row, one column per run', () => {
    expect(laidOut([{ id: 'baseline' }, { id: 'a', parentId: 'baseline' }, { id: 'b', parentId: 'a' }]))
      .toEqual(['baseline: 0,0', 'a: 1,0', 'b: 2,0']);
  });

  it('puts later branches below, each on rows of its own, in creation order', () => {
    const items = [
      { id: 'baseline' },
      { id: 'a', parentId: 'baseline' },
      { id: 'b', parentId: 'baseline' },
      { id: 'a2', parentId: 'a' },
      { id: 'a3', parentId: 'a' },
      { id: 'b2', parentId: 'b' },
    ];
    expect(Object.fromEntries(layoutDesignTree(items))).toEqual({
      baseline: { column: 0, row: 0 },
      a: { column: 1, row: 0 }, a2: { column: 2, row: 0 }, a3: { column: 2, row: 1 },
      b: { column: 1, row: 2 }, b2: { column: 2, row: 2 },
    });
  });

  it('alternating: keeps the first line straight and puts each later branch on the side with less room taken', () => {
    // The shape of the "Branching design history" preset: every option that branches has two children.
    const items = [{ id: 'baseline' }, { id: 'main-1', parentId: 'baseline' }, { id: 'main-2', parentId: 'main-1' },
      { id: 'main-3', parentId: 'main-2' }, { id: 'main-4', parentId: 'main-3' }, { id: 'glass-1', parentId: 'main-1' },
      { id: 'glass-2', parentId: 'glass-1' }, { id: 'less-1', parentId: 'main-3' }, { id: 'base-alt', parentId: 'baseline' }];
    const row = (id: string) => layoutDesignTree(items, 'alternating').get(id)!.row;
    const main = row('baseline');
    expect(['main-1', 'main-2', 'main-3', 'main-4'].map(row)).toEqual([main, main, main, main]);
    expect(row('less-1')).toBeGreaterThan(main); // the first branch: both sides empty, so below
    expect(row('glass-1')).toBeLessThan(main); // then above, the side with less room taken
    expect(row('glass-2')).toBe(row('glass-1'));
    expect(row('base-alt')).toBeGreaterThan(main); // a tie again: below
  });

  it('balanced: puts each option midway between its first and last child', () => {
    const items = [{ id: 'baseline' }, { id: 'a', parentId: 'baseline' }, { id: 'b', parentId: 'baseline' }];
    expect(Object.fromEntries(layoutDesignTree(items, 'balanced'))).toEqual({
      baseline: { column: 0, row: 0.5 }, a: { column: 1, row: 0 }, b: { column: 1, row: 1 },
    });
  });

  it('places items whose parent is missing, or that form a loop, instead of dropping them', () => {
    const positions = layoutDesignTree([{ id: 'x', parentId: 'gone' }, { id: 'p', parentId: 'q' }, { id: 'q', parentId: 'p' }]);
    expect([...positions.keys()].sort()).toEqual(['p', 'q', 'x']);
    expect(new Set([...positions.values()].map(p => p.row)).size).toBe(2);
  });
});

describe('openingView', () => {
  const view = { width: 600, height: 400 };

  it('centres a tree that fits, at 100% at most', () => {
    expect(openingView({ content: { width: 300, height: 200 }, view, focus: { x: 50, y: 100 } })).toEqual({ k: 1, x: 150, y: 100 });
    const opened = openingView({ content: { width: 650, height: 200 }, view, focus: { x: 50, y: 100 } });
    expect(opened.k).toBeCloseTo(600 / 650);
    expect(opened.x).toBeCloseTo(0);
  });

  it('opens a long history at a readable size, centred on the card you are on', () => {
    const opened = openingView({ content: { width: 6000, height: 400 }, view, focus: { x: 3000, y: 200 } });
    expect(opened.k).toBe(READABLE_ZOOM);
    expect(3000 * opened.k + opened.x).toBe(300); // the green card in the middle of the view
    expect(200 * opened.k + opened.y).toBe(200); // the tree is shorter than the view: centred vertically
  });

  it("puts a card at the tree's end at the view's edge, never showing empty space past the tree", () => {
    const atRightEnd = openingView({ content: { width: 6000, height: 400 }, view, focus: { x: 5950, y: 200 } });
    expect(6000 * atRightEnd.k + atRightEnd.x).toBe(600); // the tree's right end at the view's right edge
    const nearStart = openingView({ content: { width: 6000, height: 400 }, view, focus: { x: 100, y: 200 } });
    expect(nearStart.x).toBe(0); // the tree's left end at the view's left edge
    const tall = openingView({ content: { width: 6000, height: 3000 }, view, focus: { x: 3000, y: 100 } });
    expect(tall.y).toBe(0); // near the top: the tree's top edge stays at the view's top
  });
});
