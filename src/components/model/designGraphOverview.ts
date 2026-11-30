// Where the design history card draws each option: the design tree (left to right) scaled into the card's small view.
import type { DesignExplorationGraph } from '../../types/designExploration';
import { layoutDesignTree, type DesignTreeBranches } from './designTree';
import type { DesignTreeConnectors } from './designTreeSettings';

export const OVERVIEW_WIDTH = 168;
export const OVERVIEW_HEIGHT = 112;
const OVERVIEW_PADDING = 10;
/** A row's height relative to a column's width, in the tree's own units. */
const ROW_HEIGHT = 0.7;
/** At most this many pixels per column. */
const MAX_SCALE = 36;

/** The design history in the card's pixels: each option's place, and the parent-to-child edges. */
export const projectDesignGraphOverview = (graph: DesignExplorationGraph, branches: DesignTreeBranches = 'below') => {
  if (graph.nodes.length === 0) {
    return {
      projectedNodes: [],
      projectedEdges: [],
    };
  }

  const layout = layoutDesignTree(graph.nodes, branches);
  const nodesInTreeUnits = graph.nodes.map(node => {
    const at = layout.get(node.id) ?? { column: 0, row: 0 };
    return { ...node, x: at.column, y: at.row * ROW_HEIGHT };
  });

  const minX = Math.min(...nodesInTreeUnits.map((node) => node.x));
  const maxX = Math.max(...nodesInTreeUnits.map((node) => node.x));
  const minY = Math.min(...nodesInTreeUnits.map((node) => node.y));
  const maxY = Math.max(...nodesInTreeUnits.map((node) => node.y));
  const worldWidth = maxX - minX;
  const worldHeight = maxY - minY;
  const availableWidth = OVERVIEW_WIDTH - OVERVIEW_PADDING * 2;
  const availableHeight = OVERVIEW_HEIGHT - OVERVIEW_PADDING * 2;
  const scaleCandidates = [
    MAX_SCALE,
    worldWidth > 1e-6 ? availableWidth / worldWidth : Number.POSITIVE_INFINITY,
    worldHeight > 1e-6 ? availableHeight / worldHeight : Number.POSITIVE_INFINITY,
  ];
  const scale = Math.min(...scaleCandidates);
  const offsetX = (OVERVIEW_WIDTH - worldWidth * scale) / 2;
  const offsetY = (OVERVIEW_HEIGHT - worldHeight * scale) / 2;

  const projectedNodes = nodesInTreeUnits.map((node) => ({
    id: node.id,
    name: node.name,
    isCurrent: node.id === graph.currentNodeId,
    x: offsetX + (node.x - minX) * scale,
    y: offsetY + (node.y - minY) * scale,
  }));

  const nodeById = new Map(projectedNodes.map((node) => [node.id, node]));
  const projectedEdges = graph.edges.flatMap((edge) => {
    const from = nodeById.get(edge.from);
    const to = nodeById.get(edge.to);
    return from && to ? [{ from, to }] : [];
  });

  return {
    projectedNodes,
    projectedEdges,
  };
};

/** An edge as a smooth S-curve from parent to child: it leaves the parent and reaches the child horizontally. */
export const branchCurve = (from: { x: number; y: number }, to: { x: number; y: number }) => {
  const mid = (from.x + to.x) / 2;
  return `M${from.x},${from.y} C${mid},${from.y} ${mid},${to.y} ${to.x},${to.y}`;
};

/** An edge as a square elbow from parent to child: across to halfway, up or down to the child's row, then across. */
export const branchElbow = (from: { x: number; y: number }, to: { x: number; y: number }) => {
  const mid = (from.x + to.x) / 2;
  return `M${from.x},${from.y} H${mid} V${to.y} H${to.x}`;
};

/** The function that draws a connector in the given style. */
export const branchConnector = (style: DesignTreeConnectors) => (style === 'elbow' ? branchElbow : branchCurve);
