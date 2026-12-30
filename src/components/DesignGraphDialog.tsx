import React, { useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';
import { X, RotateCcw, Zap, Loader2, Trash2 } from 'lucide-react';
import { DesignExplorationGraph, DesignNode } from '../types/designExploration';
import { designExplorationService } from '../services/DesignExplorationService';
import { designTreeCards, studyState, layoutDesignTree, openingView, type DesignTreeCard } from './model/designTree';
import { useDesignTreeSettings } from './model/designTreeSettings';
import { branchConnector } from './model/designGraphOverview';
import { buildingNameOf, formatRunTime, runBeforeSnapshot, simulatedBuildingIdOf } from '../utils/resultsForBuilding';
import { ENERGY_PART_COLOURS, INDICATOR_COLOURS } from './model/indicatorColours';

interface DesignGraphDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onReinstateConfiguration: (nodeId: string) => void;
  /** Open an option's draft (#125). */
  onOpenDraft?: (optionId: string) => void;
  /** Discard an option's draft (#125). */
  onDiscardDraft?: (optionId: string) => void;
  /** The current option, while the scene differs from it: its draft is where you are (#125). */
  liveDraftOf?: string;
  /** The latest draft or project notice (#125, #56), shown in the footer while the dialog covers the notice column. */
  notice?: string;
  onRunEnergySimulation?: (nodeId: string) => void;
  energySimAvailable?: boolean;
  /** Why Run is unavailable for now, e.g. while the saved project is looked up. */
  runBlockedReason?: string;
}

export const DesignGraphDialog: React.FC<DesignGraphDialogProps> = ({
  isOpen,
  onClose,
  onReinstateConfiguration,
  onOpenDraft,
  onDiscardDraft,
  liveDraftOf,
  notice,
  onRunEnergySimulation,
  energySimAvailable = false,
  runBlockedReason,
}) => {
  const GRAPH_WIDTH = 600;
  const GRAPH_HEIGHT = 400;

  const svgRef = useRef<SVGSVGElement>(null);
  const viewRef = useRef<d3.ZoomTransform | null>(null);
  const treeSettings = useDesignTreeSettings();
  const [graph, setGraph] = useState<DesignExplorationGraph>(designExplorationService.getGraph());
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const cards = designTreeCards(graph, liveDraftOf);
  // Each opening selects the current card.
  const [previousIsOpen, setPreviousIsOpen] = useState(false);
  if (isOpen !== previousIsOpen) {
    setPreviousIsOpen(isOpen);
    if (isOpen) setSelectedCardId(cards.find(card => card.isCurrent)?.id ?? null);
  }
  const selectedCard = cards.find(card => card.id === selectedCardId) ?? null;
  const selectedNode: DesignNode | null = selectedCard?.kind === 'option' ? selectedCard.node : null;
  const selectedDraft = selectedCard?.kind === 'draft' ? selectedCard : null;
  // Keys while the design history is open, caught before the workspace's (#41): Escape closes it; Delete discards the
  // selected draft (undo brings it back); Delete and Backspace (outside text fields) never reach the workspace, so they
  // can't delete a building behind it.
  useEffect(() => {
    if (!isOpen) return;
    const handleDialogKeyDown = (event: KeyboardEvent) => {
      const typingInField = (event.target as HTMLElement | null)?.matches?.('input, textarea');
      if (event.key === 'Escape') {
        event.preventDefault(); event.stopImmediatePropagation();
        onClose();
      } else if ((event.key === 'Delete' || event.key === 'Backspace') && !typingInField) {
        event.preventDefault(); event.stopImmediatePropagation();
        if (event.key === 'Delete' && selectedDraft) discardSelectedDraft();
      }
    };
    window.addEventListener('keydown', handleDialogKeyDown, true);
    return () => window.removeEventListener('keydown', handleDialogKeyDown, true);
  });

  useEffect(() => {
    const handleGraphUpdate = (updatedGraph: DesignExplorationGraph) => {
      setGraph(updatedGraph);
    };

    designExplorationService.addListener(handleGraphUpdate);
    
    return () => {
      designExplorationService.removeListener(handleGraphUpdate);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) viewRef.current = null;
    if (!isOpen || !svgRef.current || graph.nodes.length === 0) return;

    const svg = d3.select(svgRef.current);
    svg.selectAll("*").remove();

    // The view's real size; the fixed size is the fallback where nothing is laid out (e.g. in tests).
    const width = svgRef.current.clientWidth || GRAPH_WIDTH;
    const height = svgRef.current.clientHeight || GRAPH_HEIGHT;

    // Card dimensions
    const CW = 148; // card width
    const CH = 98;  // card height (name row, simulated building, 3 stacked metric rows)
    const CHW = CW / 2;
    const CHH = CH / 2;

    const fmt = (v: number | undefined, digits = 0) =>
      v != null ? v.toFixed(digits) : '—';

    // A tree, left to right: one column per run, branches on other rows, edges from a card's right side to its child's left.
    const COLUMN = CW + 40;
    const ROW = CH + 26;
    const PAD = 24;
    const layout = layoutDesignTree(cards, treeSettings.branches);
    const connector = branchConnector(treeSettings.connectors);
    const cardCentres = new Map(cards.map(card => {
      const p = layout.get(card.id) ?? { column: 0, row: 0 };
      return [card.id, { x: PAD + CHW + p.column * COLUMN, y: PAD + CHH + p.row * ROW }];
    }));
    const cardCentre = (id: string) => cardCentres.get(id) ?? { x: 0, y: 0 };

    // Pan and zoom; it opens as openingView says: the whole tree centred if it fits readably, otherwise the newest option
    // (the last one created) at the right edge.
    const container = svg.append("g");
    const zoom = d3.zoom<SVGSVGElement, unknown>()
      .extent([[0, 0], [width, height]])
      .scaleExtent([0.3, 3])
      .on("zoom", (event) => {
        container.attr("transform", event.transform);
        viewRef.current = event.transform;
      });
    // Both mouse buttons pan (d3's default is the left only), without the right button's context menu; Ctrl is left to
    // the browser's zoom except on the wheel.
    zoom.filter(event => (!event.ctrlKey || event.type === 'wheel') && (!event.button || event.button === 2));
    svg.call(zoom);
    svg.on("contextmenu", event => event.preventDefault());
    const contentWidth = Math.max(...[...cardCentres.values()].map(p => p.x)) + CHW + PAD;
    const contentHeight = Math.max(...[...cardCentres.values()].map(p => p.y)) + CHH + PAD;
    const greenCard = cards.find(card => card.isCurrent) ?? cards[0];
    const opening = openingView({ content: { width: contentWidth, height: contentHeight }, view: { width, height },
      focus: cardCentre(greenCard.id) });
    const initial = d3.zoomIdentity.translate(opening.x, opening.y).scale(opening.k);
    svg.call(zoom.transform, viewRef.current ?? initial);

    // Draw edges; the edge to a draft is dashed.
    container.append("g")
      .selectAll("path")
      .data(cards.filter(card => card.parentId && cardCentres.has(card.parentId)))
      .enter().append("path")
      .attr("d", card => connector({ x: cardCentre(card.parentId!).x + CHW, y: cardCentre(card.parentId!).y }, { x: cardCentre(card.id).x - CHW, y: cardCentre(card.id).y }))
      .attr("fill", "none")
      .attr("stroke", "#334155")
      .attr("stroke-width", 1.5)
      .attr("stroke-dasharray", card => (card.kind === 'draft' ? "5 4" : null))
      .attr("opacity", 0.7);

    // Draw the cards: options, and drafts (lighter, dashed, "Draft"); green marks where you are, blue the selection.
    const nodeElements = container.append("g")
      .selectAll("g")
      .data(cards)
      .enter().append("g")
      .attr("transform", (d: DesignTreeCard) => `translate(${cardCentre(d.id).x},${cardCentre(d.id).y})`)
      .style("cursor", "pointer")
      .on("click", (_event, d: DesignTreeCard) => setSelectedCardId(d.id));

    // Card background rect (re-selectable stroke for selected/current state)
    nodeElements.append("rect")
      .attr("x", -CHW)
      .attr("y", -CHH)
      .attr("width", CW)
      .attr("height", CH)
      .attr("rx", 8)
      .attr("fill", (d: DesignTreeCard) =>
        d.isCurrent ? "#dcfce7" : d.kind === 'draft' ? "#f8fafc" : "#ffffff")
      .attr("stroke", (d: DesignTreeCard) =>
        d.id === selectedCardId ? "#3b82f6"
        : d.isCurrent ? "#22c55e"
        : d.kind === 'draft' ? "#94a3b8"
        : "#cbd5e1")
      .attr("stroke-width", (d: DesignTreeCard) =>
        d.id === selectedCardId || d.isCurrent ? 2 : 1)
      .attr("stroke-dasharray", (d: DesignTreeCard) => (d.kind === 'draft' ? "5 4" : null));

    // Name row
    nodeElements.append("text")
      .text((d: DesignTreeCard) => {
        const name = d.kind === 'draft' ? 'Draft' : d.node.name;
        return name.length > 18 ? name.slice(0, 17) + '…' : name;
      })
      .attr("x", 0)
      .attr("y", -CHH + 16)
      .attr("text-anchor", "middle")
      .attr("fill", (d: DesignTreeCard) => d.isCurrent ? "#166534" : d.kind === 'draft' ? "#475569" : "#0f172a")
      .attr("font-size", "11px")
      .attr("font-weight", "600")
      .style("pointer-events", "none");

    // The building the option's studies simulated (#126), under its name; drafts and options not run yet have none.
    nodeElements.append("text")
      .text((d: DesignTreeCard) => {
        const name = d.kind === 'option' ? buildingNameOf(d.node.buildings, simulatedBuildingIdOf(d.node), '') : '';
        return name.length > 26 ? name.slice(0, 25) + '…' : name;
      })
      .attr("x", 0)
      .attr("y", -CHH + 28)
      .attr("text-anchor", "middle")
      .attr("fill", "#64748b")
      .attr("font-size", "9px")
      .style("pointer-events", "none");

    // Separator line
    nodeElements.append("line")
      .attr("x1", -CHW + 8).attr("x2", CHW - 8)
      .attr("y1", -CHH + 34).attr("y2", -CHH + 34)
      .attr("stroke", "#e2e8f0").attr("stroke-width", 1);

    // Metric rows, drawn as SVG rather than HTML in a foreignObject, which Safari drops or misplaces once the tree is
    // zoomed or panned (#101).
    nodeElements.each(function(card: DesignTreeCard) {
      const d = card.node;
      const g = d3.select(this);

      const sda   = d.metrics.spatialDaylightAutonomy;
      const enrg  = d.metrics.totalEnergy;
      const gwp   = d.metrics.globalWarmingPotential;

      // An option that ran before its snapshot shows "rerun" instead of a dash; a draft has no results.
      const isDraft = card.kind === 'draft';
      const empty = !isDraft && runBeforeSnapshot(d) ? 'rerun' : '—';
      const sdaState = studyState(d.daylightRun?.status), energyState = studyState(d.energyRun?.status);
      const sdaStr  = isDraft || sdaState === 'not run' ? empty : sdaState === 'complete' ? `${sda.toFixed(1)}%` : sdaState;
      const enrgStr = isDraft || energyState === 'not run' ? empty
        : energyState === 'complete' ? (enrg != null ? `${fmt(enrg)} kWh` : empty) : energyState;
      const gwpStr  = isDraft ? empty : gwp !== undefined ? `${fmt(gwp)} kg/m²` : d.metrics.embodiedCarbonBreakdown ? 'no data' : empty;

      const metricRows = [
        { label: 'sDA', value: sdaStr, colours: INDICATOR_COLOURS.daylight, tooltip: 'Spatial daylight autonomy — higher is better' },
        { label: 'Energy', value: enrgStr, colours: INDICATOR_COLOURS.energy, tooltip: 'Total energy demand (kWh/m²/year) — lower is better' },
        { label: 'GWP', value: gwpStr, colours: INDICATOR_COLOURS.embodiedCarbon, tooltip: 'Global warming potential (kg CO₂e/m²) — lower is better' },
      ];
      const rowHeight = 16, rowGap = 3, firstRowTop = -CHH + 39;
      metricRows.forEach((row, index) => {
        const top = firstRowTop + index * (rowHeight + rowGap);
        const rowGroup = g.append("g").style("font-family", "ui-sans-serif, system-ui, sans-serif").style("font-size", "9px");
        rowGroup.append("title").text(row.tooltip);
        rowGroup.append("rect")
          .attr("x", -CHW + 4).attr("y", top).attr("width", CW - 8).attr("height", rowHeight).attr("rx", 4)
          .attr("fill", row.colours.backgroundHex);
        rowGroup.append("text").text(row.label)
          .attr("x", -CHW + 9).attr("y", top + rowHeight / 2).attr("dominant-baseline", "central")
          .attr("fill", row.colours.textHex).attr("opacity", 0.8);
        rowGroup.append("text").text(row.value)
          .attr("x", CHW - 9).attr("y", top + rowHeight / 2).attr("dominant-baseline", "central").attr("text-anchor", "end")
          .attr("fill", row.colours.textHex).attr("font-weight", 700);
      });
    });

    // eslint-disable-next-line react-hooks/exhaustive-deps -- cards are derived from graph and liveDraftOf
  }, [isOpen, graph, liveDraftOf, selectedCardId, treeSettings]);

  // The current option can be reinstated too while you're on its draft: that goes back to the option, and the
  // changes stay as its draft.
  const handleReinstateConfiguration = () => {
    if (selectedNode && (selectedNode.id !== graph.currentNodeId || liveDraftOf === selectedNode.id)) {
      onReinstateConfiguration(selectedNode.id);
      setSelectedCardId(null);
    }
  };

  /** Discard the selected draft (#125); undo brings it back. */
  const discardSelectedDraft = () => {
    if (!selectedDraft) return;
    onDiscardDraft?.(selectedDraft.node.id);
    setSelectedCardId(null);
  };

  /** Open the selected draft (#125). */
  const handleOpenDraft = () => {
    if (selectedDraft && !selectedDraft.isCurrent) {
      onOpenDraft?.(selectedDraft.node.id);
      setSelectedCardId(null);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 backdrop-blur-sm p-4"
      // A press outside the dialog closes it; a pan that ends outside doesn't.
      onPointerDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="max-h-[90vh] w-full max-w-5xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-[16px] font-semibold text-slate-900">Design history</h2>
          <button
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex h-[28rem]">
          {/* Graph Canvas */}
          <div className="flex-1 relative">
            <svg
              ref={svgRef}
              width={GRAPH_WIDTH}
              height={GRAPH_HEIGHT}
              className="h-full w-full bg-slate-50"
            />
            <div className="absolute left-4 top-4 rounded-md border border-slate-200 bg-white/90 px-2.5 py-1 text-[11px] text-slate-500 shadow-sm">
              Mouse wheel to zoom • Drag (left or right button) to pan • Click an option to select it
            </div>
          </div>

          {/* Node Details Panel */}
          <div className="flex min-w-0 w-[340px] shrink-0 flex-col border-l border-slate-200 bg-slate-50/60">
            
            {selectedDraft ? (
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
                <div className="space-y-2">
                  <h3 className="break-words text-[14px] font-semibold leading-tight text-slate-900">Draft of “{selectedDraft.node.name}”</h3>
                  {selectedDraft.isCurrent && (
                    <span className="mt-1 inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                      Current Design
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-600">
                  Changes to this option that haven't run yet, so there are no results.{' '}
                  {selectedDraft.isCurrent
                    ? 'This is what you see now: run studies to make it a new option, or reinstate the option to revert to it.'
                    : 'Open it to go on from where you left this branch.'}
                </p>
                {!selectedDraft.isCurrent && (
                  <button
                    onClick={handleOpenDraft}
                    className="flex h-9 w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-4 text-[11px] font-semibold text-white transition-colors hover:bg-blue-700"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Open Draft</span>
                  </button>
                )}
                <button
                  onClick={discardSelectedDraft}
                  title="Discard Draft (Delete)"
                  className="flex h-9 w-full items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Discard Draft</span>
                </button>
              </div>
            ) : selectedNode ? (
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
                <div className="space-y-2">
                  <h3 className="break-words text-[14px] font-semibold leading-tight text-slate-900">{selectedNode.name}</h3>
                  <p className="text-[11px] text-slate-500">
                    {selectedNode.timestamp.toLocaleDateString()} at {selectedNode.timestamp.toLocaleTimeString()}
                  </p>
                  {selectedNode.id === graph.currentNodeId && liveDraftOf !== selectedNode.id && (
                    <span className="mt-1 inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                      Current Design
                    </span>
                  )}
                  {liveDraftOf === selectedNode.id && (
                    <p className="text-[11px] text-slate-600">Your changes to this option are in its draft. Reinstating the option reverts to it; the changes stay in the draft.</p>
                  )}
                </div>

                {/* At the top, where it's seen without scrolling (first test feedback, #101 finding 9). */}
                {(selectedNode.id !== graph.currentNodeId || liveDraftOf === selectedNode.id) && (
                  <button
                    onClick={handleReinstateConfiguration}
                    className="flex h-9 w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-4 text-[11px] font-semibold text-white transition-colors hover:bg-blue-700"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Reinstate Configuration</span>
                  </button>
                )}

                {(() => {
                  const earlier = runBeforeSnapshot(selectedNode);
                  if (!earlier) return null;
                  const studies = [earlier.daylight && 'daylight', earlier.energy && 'energy'].filter(Boolean).join(' and ');
                  return (
                    <div className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50 p-3" role="note">
                      <h4 className="text-[12px] font-semibold text-amber-900">Ran before it was saved</h4>
                      <p className="text-[11px] text-amber-900">
                        This option ran {studies || 'its studies'} on {formatRunTime(earlier.ranAt)}{earlier.daylight?.quality ? ` (${earlier.daylight.quality} daylight)` : ''}.
                        Saved work doesn't keep results: reinstate it and run studies to see them again.
                      </p>
                    </div>
                  );
                })()}

                <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3">
                  <h4 className="text-[12px] font-semibold text-slate-800">Performance Metrics</h4>
                  
                  <div className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-2 items-start">
                    <span className="text-[11px] text-slate-500">Embodied Carbon:</span>
                    <span className={`text-[11px] font-semibold ${INDICATOR_COLOURS.embodiedCarbon.textClass} text-right break-words`}>
                      {selectedNode.metrics.globalWarmingPotential !== undefined
                        ? `${selectedNode.metrics.globalWarmingPotential.toFixed(1)} kg CO₂e/m²`
                        : <span className="text-slate-400 italic">{selectedNode.metrics.embodiedCarbonBreakdown ? 'no data' : 'not computed'}</span>
                      }
                    </span>

                    <span className="text-[11px] text-slate-500">Daylight Autonomy:</span>
                    <span className="text-[11px] font-semibold text-slate-800 text-right break-words">
                      {(() => {
                        const state = studyState(selectedNode.daylightRun?.status);
                        if (state === 'complete') return <span className={INDICATOR_COLOURS.daylight.textClass}>{selectedNode.metrics.spatialDaylightAutonomy.toFixed(1)}%</span>;
                        const tone = state === 'running' ? 'text-blue-700' : state === 'failed' ? 'text-red-700' : 'text-slate-400';
                        return <span className={`${tone} italic`}>{state}</span>;
                      })()}
                    </span>

                    {selectedNode.metrics.heatingDemand !== undefined && (
                      <>
                        <span className="text-[11px] text-slate-500">Energy for:</span>
                        <span className="text-[11px] font-semibold text-slate-800 text-right break-words">
                          {buildingNameOf(selectedNode.buildings, simulatedBuildingIdOf(selectedNode), 'Not recorded')}
                        </span>
                        <span className="text-[11px] text-slate-500">Heating Demand:</span>
                        <span className={`text-[11px] font-semibold ${ENERGY_PART_COLOURS.heating.textClass} text-right`}>
                          {selectedNode.metrics.heatingDemand.toFixed(1)} kWh/m²/yr
                        </span>
                      </>
                    )}
                    {selectedNode.metrics.coolingDemand !== undefined && (
                      <>
                        <span className="text-[11px] text-slate-500">Cooling Demand:</span>
                        <span className={`text-[11px] font-semibold ${ENERGY_PART_COLOURS.cooling.textClass} text-right`}>
                          {selectedNode.metrics.coolingDemand.toFixed(1)} kWh/m²/yr
                        </span>
                      </>
                    )}
                    {selectedNode.metrics.totalEnergy !== undefined && (
                      <>
                        <span className="text-[11px] text-slate-500">Total Energy:</span>
                        <span className={`text-[11px] font-semibold ${ENERGY_PART_COLOURS.total.textClass} text-right`}>
                          {selectedNode.metrics.totalEnergy.toFixed(1)} kWh/m²/yr
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {selectedNode.daylightRun && (
                  <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3">
                    <h4 className="text-[12px] font-semibold text-slate-800">Daylight Run</h4>

                    {/* A spinner while the daylight study is queued or running, as the energy card has (#101). */}
                    {(selectedNode.daylightRun.status === 'queued' || selectedNode.daylightRun.status === 'running') && (
                      <div className="flex items-center gap-2 text-[11px] font-medium text-blue-700">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span className="capitalize">{selectedNode.daylightRun.stage ?? selectedNode.daylightRun.status}…</span>
                      </div>
                    )}
                    <div className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-2 items-start">
                      {selectedNode.daylightRun.status !== 'queued' && selectedNode.daylightRun.status !== 'running' && (
                        <>
                          <span className="text-[11px] text-slate-500">Status:</span>
                          <span className="text-[11px] font-semibold text-slate-800 capitalize text-right break-words">{selectedNode.daylightRun.status}</span>
                        </>
                      )}

                      {selectedNode.daylightRun.status !== 'idle' && (
                        <>
                          <span className="text-[11px] text-slate-500">Context shade:</span>
                          <span className="text-[11px] font-semibold text-slate-800 text-right">{selectedNode.contextShade === false ? 'Not included' : 'Included'}</span>
                        </>
                      )}

                      {selectedNode.daylightRun.sensorCount !== undefined && (
                        <>
                          <span className="text-[11px] text-slate-500">Sensors:</span>
                          <span className="text-[11px] font-semibold text-slate-800 text-right">{selectedNode.daylightRun.sensorCount}</span>
                        </>
                      )}

                      {selectedNode.daylightRun.meanDF !== undefined && (
                        <>
                          <span className="text-[11px] text-slate-500">Mean DF:</span>
                          <span className="text-[11px] font-semibold text-slate-800 text-right">{selectedNode.daylightRun.meanDF.toFixed(2)}%</span>
                        </>
                      )}
                    </div>

                    {selectedNode.daylightRun.error && (
                      <div className="max-h-28 overflow-y-auto break-words rounded border border-rose-200 bg-rose-50 p-2 text-[11px] text-rose-700">
                        {selectedNode.daylightRun.error}
                      </div>
                    )}
                  </div>
                )}

                {/* Energy Simulation card */}
                <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-[12px] font-semibold text-slate-800">Energy Simulation</h4>
                    {(!selectedNode.energyRun || selectedNode.energyRun.status === 'idle' || selectedNode.energyRun.status === 'failed') && (
                      <button
                        onClick={() => onRunEnergySimulation?.(selectedNode.id)}
                        disabled={!energySimAvailable || Boolean(runBlockedReason)}
                        className="flex h-7 items-center gap-1 rounded-md bg-blue-600 px-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-blue-700 disabled:bg-slate-300 disabled:text-slate-500"
                        title={runBlockedReason ?? (energySimAvailable ? 'Run an energy simulation of this option' : "The energy simulation isn't available right now")}
                      >
                        <Zap className="h-3.5 w-3.5" />
                        <span>Run</span>
                      </button>
                    )}
                  </div>

                  {!selectedNode.energyRun || selectedNode.energyRun.status === 'idle' ? (
                    <p className="text-[11px] text-slate-500">
                      {energySimAvailable
                        ? "Click Run to simulate this option's energy use."
                        : "The energy simulation isn't available right now."}
                    </p>
                  ) : selectedNode.energyRun.status === 'queued' || selectedNode.energyRun.status === 'running' ? (
                    <div className="flex items-center gap-2 text-[11px] font-medium text-blue-700">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span className="capitalize">{selectedNode.energyRun.stage ?? selectedNode.energyRun.status}…</span>
                    </div>
                  ) : selectedNode.energyRun.status === 'failed' ? (
                    <div className="rounded border border-rose-200 bg-rose-50 p-2 text-[11px] text-rose-700">
                      {selectedNode.energyRun.error ?? 'Simulation failed'}
                    </div>
                  ) : (
                    <div className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-2 items-start">
                      <span className="text-[11px] text-slate-500">Status:</span>
                      <span className="text-[11px] font-semibold text-slate-800 capitalize text-right break-words">{selectedNode.energyRun.status}</span>
                      <span className="text-[11px] text-slate-500">Building:</span>
                      <span className="text-[11px] font-semibold text-slate-800 text-right break-words">
                        {buildingNameOf(selectedNode.buildings, simulatedBuildingIdOf(selectedNode), 'Not recorded')}
                      </span>
                    </div>
                  )}
                </div>

                <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3">
                  <h4 className="text-[12px] font-semibold text-slate-800">Model</h4>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-500">Buildings:</span>
                    <span className="font-semibold text-slate-800">{selectedNode.buildings.length}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-16 px-5 text-center text-slate-500">
                <div className="mb-2 text-[14px] font-semibold text-slate-700">Select a node</div>
                <p className="text-[11px]">Click a node in the graph to view details and metrics.</p>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-slate-200 bg-slate-50/80 px-5 py-3">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            {notice ? (
              <span role="status" className="text-slate-700">{notice}</span>
            ) : (
              <span>{graph.nodes.length} {graph.nodes.length === 1 ? 'design option' : 'design options'} saved</span>
            )}
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <div className="h-3 w-4 rounded border border-emerald-500 bg-emerald-100"></div>
                <span>Current</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="h-3 w-4 rounded border border-slate-300 bg-white"></div>
                <span>Saved</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="h-3 w-4 rounded border border-blue-500 bg-white"></div>
                <span>Selected</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
