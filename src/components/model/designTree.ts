// Where the design history draws each option: a tree growing left to right, as in a git graph.
import type { DaylightRunStatus, DesignExplorationGraph, DesignNode, EnergyRunStatus } from '../../types/designExploration';

/** An item in the tree: its id and its parent's (none for a root). */
export interface DesignTreeItem { id: string; parentId?: string | null }

/** Where an item sits: its column (how many steps from the root) and its row. */
export interface DesignTreePosition { column: number; row: number }

/**
 * Where later branches go (to compare with users, #125): `below` (the default) keeps the first line of runs on the top
 * row and puts every later branch below it, like a git graph; `alternating` keeps the first line straight and puts each
 * later branch on whichever side of it takes less room so far (below on a tie), so the tree stays balanced around it;
 * `balanced` puts each option midway between its first and last child.
 */
export type DesignTreeBranches = 'below' | 'alternating' | 'balanced';

/** A branch laid out on its own: rows relative to its first item (at row 0), and the rows it spans. */
interface Branch { rows: Map<string, DesignTreePosition>; top: number; bottom: number }

/** A branch moved by `offset` rows. */
const shifted = (branch: Branch, offset: number): Branch => ({
  rows: new Map([...branch.rows].map(([id, p]) => [id, { column: p.column, row: p.row + offset }])),
  top: branch.top + offset, bottom: branch.bottom + offset,
});

/**
 * Lay out the design history as a tree, left to right: the root in column 0, each child one column further. Each
 * branch is placed as a block, so branches never overlap; `branches` says where later branches go (see
 * DesignTreeBranches). Children keep the order of `items` (creation order). Items whose parent is missing are roots
 * of their own, stacked below each other. Rows start at 0 at the top; `balanced` can give half rows.
 */
export const layoutDesignTree = (items: readonly DesignTreeItem[], branches: DesignTreeBranches = 'below'): Map<string, DesignTreePosition> => {
  const ids = new Set(items.map(item => item.id));
  const children = new Map<string, DesignTreeItem[]>();
  const roots: DesignTreeItem[] = [];
  for (const item of items) {
    if (item.parentId && ids.has(item.parentId) && item.parentId !== item.id) {
      children.set(item.parentId, [...(children.get(item.parentId) ?? []), item]);
    } else {
      roots.push(item);
    }
  }
  const seen = new Set<string>();
  /** Lay out an item and everything after it, with the item at row 0. */
  const layOut = (item: DesignTreeItem, column: number): Branch => {
    seen.add(item.id);
    const kids = (children.get(item.id) ?? []).filter(kid => !seen.has(kid.id)); // a loop: already placed
    const own: Branch = { rows: new Map([[item.id, { column, row: 0 }]]), top: 0, bottom: 0 };
    if (kids.length === 0) return own;
    const laid = kids.map(kid => layOut(kid, column + 1));
    const placed: Branch[] = [laid[0]];
    let above = laid[0].top - 1;
    let below = laid[0].bottom + 1;
    laid.slice(1).forEach(branch => {
      const up = branches === 'alternating' && -(above + 1) < below - 1;
      const moved = up ? shifted(branch, above - branch.bottom) : shifted(branch, below - branch.top);
      if (up) above = moved.top - 1; else below = moved.bottom + 1;
      placed.push(moved);
    });
    // Balanced: the item midway between its first and last child, so the children move to keep the item at row 0.
    const middle = branches === 'balanced' ? (placed[0].rows.get(kids[0].id)!.row + placed[placed.length - 1].rows.get(kids[kids.length - 1].id)!.row) / 2 : 0;
    const all = placed.map(branch => shifted(branch, -middle));
    return {
      rows: new Map([...own.rows, ...all.flatMap(branch => [...branch.rows])]),
      top: Math.min(0, ...all.map(branch => branch.top)),
      bottom: Math.max(0, ...all.map(branch => branch.bottom)),
    };
  };
  const positions = new Map<string, DesignTreePosition>();
  let next = 0;
  /** Stack a root's branch below what's placed so far. */
  const stack = (root: DesignTreeItem) => {
    const branch = layOut(root, 0);
    const moved = shifted(branch, next - branch.top);
    moved.rows.forEach((p, id) => positions.set(id, p));
    next = moved.bottom + 1;
  };
  roots.forEach(stack);
  // Items in a loop with no way back to a root: placed as roots, so nothing is lost.
  items.forEach(item => { if (!seen.has(item.id)) stack(item); });
  return positions;
};

/** A card in the design history's tree: a design option, or the draft after one. */
export interface DesignTreeCard {
  /** The option's id, or draftCardId(option) for its draft. */
  id: string;
  /** The card it hangs from: an option's parent, or a draft's option. */
  parentId?: string;
  kind: 'option' | 'draft';
  /** The option itself, or the one the draft starts from. */
  node: DesignNode;
  /** Where you are: the current option, or its draft while the scene has changes. */
  isCurrent: boolean;
}

/** A draft's card id. */
export const draftCardId = (optionId: string) => `draft:${optionId}`;

/**
 * The design history's cards: every option, then a draft after each option that has one. `liveDraftOf` is the
 * current option while the scene differs from it; its draft is then the scene, and the card you're on.
 */
export const designTreeCards = (graph: DesignExplorationGraph, liveDraftOf?: string): DesignTreeCard[] => {
  const withDraft = new Set((graph.drafts ?? []).map(draft => draft.optionId));
  if (liveDraftOf) withDraft.add(liveDraftOf);
  return [
    ...graph.nodes.map((node): DesignTreeCard => ({
      id: node.id, parentId: node.parentId, kind: 'option', node, isCurrent: !liveDraftOf && node.id === graph.currentNodeId,
    })),
    ...graph.nodes.filter(node => withDraft.has(node.id)).map((node): DesignTreeCard => ({
      id: draftCardId(node.id), parentId: node.id, kind: 'draft', node, isCurrent: node.id === liveDraftOf,
    })),
  ];
};

/** Where an option's daylight or energy study stands; only a completed study has values, 0 included. */
export type StudyState = 'complete' | 'running' | 'failed' | 'not run';
export const studyState = (status: DaylightRunStatus | EnergyRunStatus | undefined): StudyState => {
  switch (status) {
    case 'complete': return 'complete';
    case 'queued': case 'running': return 'running';
    case 'failed': return 'failed';
    default: return 'not run';
  }
};

/** The smallest zoom the design history opens at; below it, cards can't be read. */
export const READABLE_ZOOM = 0.9;

/**
 * The view the design history opens with, as a zoom `k` and a shift `x`, `y` in the view's pixels (to be tried with
 * users). If the whole tree fits at a readable size (never above 100%), it's centred in the view. Otherwise it opens at
 * a readable size centred on `focus`, the centre of the card you're on, but never with empty space past the tree's
 * ends while part of it is cut off: so a card at the tree's right end sits at the view's right edge. In a direction
 * where the tree is smaller than the view, it's centred as a whole.
 */
export const openingView = ({ content, view, focus }: {
  content: { width: number; height: number }; view: { width: number; height: number }; focus: { x: number; y: number };
}) => {
  const fit = Math.min(1, view.width / content.width, view.height / content.height);
  const centred = (contentSize: number, viewSize: number, k: number) => (viewSize - contentSize * k) / 2;
  if (fit >= READABLE_ZOOM) return { k: fit, x: centred(content.width, view.width, fit), y: centred(content.height, view.height, fit) };
  const k = READABLE_ZOOM;
  /** The shift that centres `at`, kept within the tree's ends; a tree smaller than the view is centred as a whole. */
  const shift = (at: number, contentSize: number, viewSize: number) => contentSize * k <= viewSize
    ? centred(contentSize, viewSize, k)
    : Math.min(0, Math.max(viewSize - contentSize * k, viewSize / 2 - at * k));
  return { k, x: shift(focus.x, content.width, view.width), y: shift(focus.y, content.height, view.height) };
};
