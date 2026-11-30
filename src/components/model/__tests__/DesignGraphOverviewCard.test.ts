import { describe, expect, it } from 'vitest';
import type { DesignExplorationGraph, DesignNode } from '../../../types/designExploration';
import { branchCurve, branchElbow, projectDesignGraphOverview } from '../designGraphOverview';

const node = (id: string, parentId?: string): DesignNode => ({
  id,
  name: id === 'baseline' ? 'Baseline' : id,
  timestamp: new Date('2026-01-01T00:00:00Z'),
  buildings: [],
  metrics: { globalWarmingPotential: 0, spatialDaylightAutonomy: 0 },
  ...(parentId ? { parentId } : {}),
});

describe('projectDesignGraphOverview', () => {
  it('centers a single baseline node', () => {
    const graph: DesignExplorationGraph = {
      nodes: [node('baseline')],
      edges: [],
      currentNodeId: 'baseline',
    };

    const geometry = projectDesignGraphOverview(graph);
    expect(geometry.projectedNodes[0]).toMatchObject({
      x: 84,
      y: 56,
      isCurrent: true,
      name: 'Baseline',
    });
  });

  it('centers a horizontal two-node history without vertical drift', () => {
    const graph: DesignExplorationGraph = {
      nodes: [node('baseline'), node('option-1', 'baseline')],
      edges: [{ from: 'baseline', to: 'option-1' }],
      currentNodeId: 'option-1',
    };

    const geometry = projectDesignGraphOverview(graph);
    expect(geometry.projectedNodes.map((item) => item.y)).toEqual([56, 56]);
    expect((geometry.projectedNodes[0].x + geometry.projectedNodes[1].x) / 2).toBeCloseTo(84);
    expect(geometry.projectedEdges).toHaveLength(1);
  });

  it('draws a tree left to right: runs to the right, a branch below, everything inside the card', () => {
    const graph: DesignExplorationGraph = {
      nodes: [node('baseline'), node('a', 'baseline'), node('b', 'baseline'), node('a2', 'a')],
      edges: [{ from: 'baseline', to: 'a' }, { from: 'baseline', to: 'b' }, { from: 'a', to: 'a2' }],
      currentNodeId: 'a2',
    };
    const at = Object.fromEntries(projectDesignGraphOverview(graph).projectedNodes.map(n => [n.id, n]));
    expect(at.a.x).toBeGreaterThan(at.baseline.x);
    expect(at.a2.x).toBeGreaterThan(at.a.x);
    expect(at.a.y).toBe(at.baseline.y);
    expect(at.b.y).toBeGreaterThan(at.a.y);
    for (const n of Object.values(at)) {
      expect(n.x).toBeGreaterThanOrEqual(0); expect(n.x).toBeLessThanOrEqual(168);
      expect(n.y).toBeGreaterThanOrEqual(0); expect(n.y).toBeLessThanOrEqual(112);
    }
    expect(branchCurve({ x: 0, y: 0 }, { x: 10, y: 20 })).toBe('M0,0 C5,0 5,20 10,20');
    expect(branchElbow({ x: 0, y: 0 }, { x: 10, y: 20 })).toBe('M0,0 H5 V20 H10');
  });
});
