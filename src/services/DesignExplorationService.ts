import { DaylightRunMetadata, DesignDraft, DesignNode, DesignExplorationGraph, DesignMetrics, EnergyRunMetadata } from '../types/designExploration';
import { BuildingModel } from '../types/building';
import { DaylightRunSummary } from '../types/daylight';
import { cloneBuildingModels } from '../utils/buildingModel';
import { NO_CUSTOM_CONSTRUCTIONS, type CustomConstructionLists } from './CustomConstructions';
import { keepDraft, optionHasRun, takeDraft } from './designDrafts';

/**
 * The next free default name for a new design option: "Design 01", "Design 02", ..., numbered after the options
 * there are besides the baseline, skipping any number already taken.
 */
export const nextDesignName = (existingNames: readonly string[]): string => {
  const taken = new Set(existingNames);
  const name = (n: number) => `Design ${String(n).padStart(2, '0')}`;
  let n = Math.max(1, existingNames.length);
  while (taken.has(name(n))) n += 1;
  return name(n);
};

export class DesignExplorationService {
  private graph: DesignExplorationGraph = {
    nodes: [],
    edges: [],
    currentNodeId: undefined,
    drafts: [],
    constructions: NO_CUSTOM_CONSTRUCTIONS,
  };

  private listeners: Array<(graph: DesignExplorationGraph) => void> = [];
  /** Counts whole-history replacements, so a run can tell its node was replaced. */
  private generation = 0;

  /** Changes whenever the whole history is replaced (opening a snapshot, or undoing that). */
  get graphGeneration(): number { return this.generation; }

  constructor() {
    // Don't load from storage - start fresh each session
    this.createBaselineNode();
  }

  /** The option a new design history starts with: "Baseline", no buildings yet. */
  private newBaselineNode(): DesignNode {
    return { id: 'baseline', timestamp: new Date(), name: 'Baseline', buildings: [], metrics: this.generateBaseMetrics() };
  }

  // Create the initial baseline node
  private createBaselineNode() {
    if (this.graph.nodes.length === 0) {
      this.graph.nodes.push(this.newBaselineNode());
      this.graph.currentNodeId = 'baseline';
    }
  }

  /** Replace the design history with a new one that has only the baseline option, for a new project (#156). */
  startNewHistory(): void {
    this.setGraph({ nodes: [this.newBaselineNode()], edges: [], currentNodeId: 'baseline', drafts: [] });
  }

  // Generate baseline metrics — GWP and energy are computed elsewhere; SDA starts at 0
  private generateBaseMetrics(): DesignMetrics {
    return {
      spatialDaylightAutonomy: 0,
    };
  }

  // Save current configuration as a new node
  saveConfiguration(
    buildings: readonly BuildingModel[],
    name?: string,
    metricsOverride?: Partial<DesignMetrics>,
    daylightRun?: DaylightRunMetadata,
    daylightResultsByBuildingId?: Record<string, DaylightRunSummary>,
    contextShade?: boolean
  ): DesignNode {
    const nodeId = `node_${Date.now()}`;
    const parentId = this.graph.currentNodeId;
    const baseMetrics = this.generateBaseMetrics();
    
    const newNode: DesignNode = {
      id: nodeId,
      timestamp: new Date(),
      name: name || nextDesignName(this.graph.nodes.map(node => node.name)),
      buildings: cloneBuildingModels(buildings),
      metrics: {
        ...baseMetrics,
        ...(metricsOverride || {})
      },
      daylightRun,
      daylightResultsByBuildingId: daylightResultsByBuildingId ? { ...daylightResultsByBuildingId } : undefined,
      parentId: parentId,
      contextShade,
    };

    this.graph.nodes.push(newNode);
    
    if (parentId) {
      this.graph.edges.push({ from: parentId, to: nodeId });
    }

    this.graph.currentNodeId = nodeId;
    this.notifyListeners();
    
    return this.cloneNode(newNode);
  }

  updateNode(
    nodeId: string,
    updates: {
      metrics?: Partial<DesignMetrics>;
      daylightRun?: DaylightRunMetadata;
      daylightResultsByBuildingId?: Record<string, DaylightRunSummary>;
      energyRun?: EnergyRunMetadata;
    }
  ): DesignNode | null {
    const node = this.graph.nodes.find((candidate) => candidate.id === nodeId);
    if (!node) {
      return null;
    }

    if (updates.metrics) {
      node.metrics = {
        ...node.metrics,
        ...updates.metrics
      };
    }

    if (updates.daylightRun) {
      node.daylightRun = updates.daylightRun;
    }

    if (updates.daylightResultsByBuildingId) {
      node.daylightResultsByBuildingId = {
        ...(node.daylightResultsByBuildingId || {}),
        ...updates.daylightResultsByBuildingId
      };
    }

    if (updates.energyRun) {
      node.energyRun = { ...node.energyRun, ...updates.energyRun };
    }

    this.notifyListeners();
    return node;
  }

  updateNodeSnapshot(
    nodeId: string,
    updates: {
      /** Renames the node, e.g. the baseline when a session's first run is stored on it (#32 review). */
      name?: string;
      buildings?: readonly BuildingModel[];
      metrics?: Partial<DesignMetrics>;
      daylightRun?: DaylightRunMetadata;
      daylightResultsByBuildingId?: Record<string, DaylightRunSummary>;
      energyRun?: EnergyRunMetadata;
      contextShade?: boolean;
    }
  ): DesignNode | null {
    const node = this.graph.nodes.find((candidate) => candidate.id === nodeId);
    if (!node) {
      return null;
    }

    if (updates.name) {
      node.name = updates.name;
    }

    if (updates.contextShade !== undefined) {
      node.contextShade = updates.contextShade;
    }

    if (updates.buildings) {
      node.buildings = cloneBuildingModels(updates.buildings);
    }

    if (updates.metrics) {
      node.metrics = {
        ...node.metrics,
        ...updates.metrics
      };
    }

    if (updates.daylightRun) {
      node.daylightRun = updates.daylightRun;
    }

    if (updates.daylightResultsByBuildingId) {
      node.daylightResultsByBuildingId = {
        ...(updates.daylightResultsByBuildingId || {})
      };
    }

    if (updates.energyRun) {
      node.energyRun = { ...node.energyRun, ...updates.energyRun };
    }

    this.notifyListeners();
    return node;
  }

  private cloneNode(node: DesignNode): DesignNode {
    return {
      ...node,
      timestamp: new Date(node.timestamp),
      buildings: cloneBuildingModels(node.buildings),
      metrics: { ...node.metrics },
      daylightRun: node.daylightRun ? { ...node.daylightRun } : undefined,
      daylightResultsByBuildingId: node.daylightResultsByBuildingId
        ? { ...node.daylightResultsByBuildingId }
        : undefined,
      energyRun: node.energyRun ? { ...node.energyRun } : undefined,
      previousRun: node.previousRun ? structuredClone(node.previousRun) : undefined,
    };
  }

  /**
   * Leave the current option's branch with `scene` on it: if the scene differs from the option, it's kept as the
   * option's draft, replacing an earlier one; an option that hasn't run takes the scene itself. Says whether a draft
   * was kept, and whether it replaced one.
   */
  leaveBranch(scene: readonly BuildingModel[]): { kept: boolean; replaced: boolean } {
    const option = this.graph.nodes.find(node => node.id === this.graph.currentNodeId);
    if (!option) return { kept: false, replaced: false };
    // An option that hasn't run takes the changes itself (it's edited directly), so nothing becomes a draft.
    if (!optionHasRun(option)) {
      option.buildings = cloneBuildingModels(scene);
      this.notifyListeners();
      return { kept: false, replaced: false };
    }
    const result = keepDraft(this.graph.drafts ?? [], option, scene);
    this.graph.drafts = result.drafts;
    if (result.kept) this.notifyListeners();
    return { kept: result.kept, replaced: result.replaced };
  }

  /** Put a draft back among the kept drafts (e.g. when undo brings a replaced draft back), in place of any for its option. */
  restoreDraft(draft: DesignDraft): void {
    this.graph.drafts = [...(this.graph.drafts ?? []).filter(other => other.optionId !== draft.optionId), this.cloneDraft(draft)];
    this.notifyListeners();
  }

  /** Whether an option has a kept draft. */
  hasDraft(optionId: string): boolean {
    return (this.graph.drafts ?? []).some(draft => draft.optionId === optionId);
  }

  /** Discard an option's kept draft, if it has one; says whether it had one. */
  discardDraft(optionId: string): boolean {
    return this.takeDraft(optionId) !== null;
  }

  /** Take an option's draft out of the kept drafts, to open it (it becomes the scene); null if it has none. */
  takeDraft(optionId: string): DesignDraft | null {
    const result = takeDraft(this.graph.drafts ?? [], optionId);
    if (!result.draft) return null;
    this.graph.drafts = result.drafts;
    this.notifyListeners();
    return this.cloneDraft(result.draft);
  }

  private cloneDraft(draft: DesignDraft): DesignDraft {
    return { optionId: draft.optionId, buildings: cloneBuildingModels(draft.buildings), updatedAt: new Date(draft.updatedAt) };
  }

  // Reinstate a configuration
  reinstateConfiguration(nodeId: string): DesignNode | null {
    const node = this.graph.nodes.find(n => n.id === nodeId);
    if (!node) return null;

    this.graph.currentNodeId = nodeId;
    // Don't persist to storage - graph resets on page reload
    this.notifyListeners();
    
    return this.cloneNode(node);
  }

  // Replace the whole history, e.g. when opening a snapshot or undoing that.
  /** Replace the whole design history (copied in), parents before their children. */
  setGraph(graph: DesignExplorationGraph): void {
    const nodes = graph.nodes.map(node => this.cloneNode(node));
    this.generation += 1;
    this.graph = { nodes: [], edges: [], currentNodeId: graph.currentNodeId,
      drafts: (graph.drafts ?? []).filter(draft => nodes.some(node => node.id === draft.optionId)).map(draft => this.cloneDraft(draft)),
      constructions: graph.constructions ?? NO_CUSTOM_CONSTRUCTIONS };
    const placed = new Set<string>();
    const place = (node: DesignNode) => {
      if (placed.has(node.id)) return;
      const parent = node.parentId ? nodes.find(other => other.id === node.parentId) : undefined;
      if (parent) place(parent);
      this.graph.nodes.push(node);
      if (node.parentId) this.graph.edges.push({ from: node.parentId, to: node.id });
      placed.add(node.id);
    };
    nodes.forEach(place);
    this.notifyListeners();
  }

  // Get current graph
  getGraph(): DesignExplorationGraph {
    return {
      nodes: this.graph.nodes.map(node => this.cloneNode(node)),
      edges: this.graph.edges.map(edge => ({ ...edge })),
      currentNodeId: this.graph.currentNodeId,
      drafts: (this.graph.drafts ?? []).map(draft => this.cloneDraft(draft)),
      constructions: this.getConstructions(),
    };
  }

  /** The project's custom constructions (#110); the same object until they change. */
  getConstructions(): CustomConstructionLists {
    return this.graph.constructions ?? NO_CUSTOM_CONSTRUCTIONS;
  }

  /** Replace the project's custom constructions, e.g. with one added or edited. */
  setConstructions(constructions: CustomConstructionLists): void {
    this.graph.constructions = constructions;
    this.notifyListeners();
  }

  // Get current node
  getCurrentNode(): DesignNode | null {
    if (!this.graph.currentNodeId) return null;
    const node = this.graph.nodes.find(n => n.id === this.graph.currentNodeId);
    return node ? this.cloneNode(node) : null;
  }

  // Add listener for graph changes
  addListener(callback: (graph: DesignExplorationGraph) => void) {
    this.listeners.push(callback);
  }

  // Remove listener
  removeListener(callback: (graph: DesignExplorationGraph) => void) {
    this.listeners = this.listeners.filter(l => l !== callback);
  }

  // Notify all listeners
  private notifyListeners() {
    this.listeners.forEach(callback => callback(this.getGraph()));
  }
}

export const designExplorationService = new DesignExplorationService();
