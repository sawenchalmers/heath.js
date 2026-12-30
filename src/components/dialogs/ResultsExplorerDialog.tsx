import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Sun, Activity, Filter, Zap, Leaf, LayoutDashboard } from 'lucide-react';
import { DaylightRunSummary, DaylightSensorPoint } from '../../types/daylight';
import type { EnergyResults } from '../../types/energyResults';
import type { EmbodiedCarbonElement, EmbodiedCarbonResult } from '../../services/EPSMService';
import { ENERGY_PART_COLOURS, INDICATOR_COLOURS } from '../model/indicatorColours';
import { MonthlyHeatBalanceChart } from '../MonthlyHeatBalanceChart';
import { formatDifference, type ComparedResults, type ComparisonOption } from '../../utils/optionComparison';
import { buildPlanView, deltaColour, DELTA_COLOURS, metricColour, planFitScale, sensorDeltas, type PlanEntry, type PlanView } from '../../utils/planView';
import { cellSizeOf } from '../../utils/daylightGrid';

interface ResultsExplorerDialogProps {
  isOpen: boolean;
  onClose: () => void;
  buildingName: string;
  result: DaylightRunSummary;
  energyResults?: EnergyResults;
  availableResults?: Array<{ id: string; name: string }>;
  selectedBuildingId?: string;
  onSelectBuildingResult?: (buildingId: string) => void;
  onApplyVisualization: (points: DaylightSensorPoint[], mode: MetricMode) => void;
  /** The other design options to compare against (#184), each greyed out with its reason when it can't be. */
  comparisonOptions?: ComparisonOption[];
  /** The option compared against, or null for none. */
  comparedOptionId?: string | null;
  onSelectComparedOption?: (optionId: string | null) => void;
  /** The compared option's results for this building; undefined if none is chosen or it has none. */
  compared?: ComparedResults;
  /** The name of the option whose results are open, for labels when comparing (#184). */
  currentOptionName?: string;
}

type MetricMode = 'df' | 'sda';

/** The open option's label when it has no name, i.e. without a design history; comparing always has a name. */
const OPEN_OPTION_LABEL = 'The open option';
/** An option's name for use mid-sentence, e.g. "more in Design 23 than in the open option". */
const inSentence = (name: string) => name === OPEN_OPTION_LABEL ? 'the open option' : name;
type Tab = 'overview' | 'daylight' | 'energy' | 'lca';

export const ResultsExplorerDialog: React.FC<ResultsExplorerDialogProps> = ({
  isOpen,
  onClose,
  buildingName,
  result,
  energyResults,
  availableResults = [],
  selectedBuildingId,
  onSelectBuildingResult,
  onApplyVisualization,
  comparisonOptions = [],
  comparedOptionId = null,
  onSelectComparedOption,
  compared,
  currentOptionName,
}) => {
  const [tab, setTab] = useState<Tab>('overview');
  const currentName = currentOptionName || OPEN_OPTION_LABEL;
  const [mode, setMode] = useState<MetricMode>('df');
  const [showPassingOnly, setShowPassingOnly] = useState(false);
  // The plan's Δ view instead of the two plans side by side (#184).
  const [planDeltaRequested, setPlanDeltaRequested] = useState(false);
  // The energy chart's Δ view instead of paired bars, like the plan's (#184).
  const [energyDeltaRequested, setEnergyDeltaRequested] = useState(false);
  const [selectedSensorGridIndex, setSelectedSensorGridIndex] = useState(0);

  // Each comparison starts on the side-by-side views, also after closing and reopening the dialog.
  useEffect(() => {
    setPlanDeltaRequested(false);
    setEnergyDeltaRequested(false);
  }, [comparedOptionId, isOpen]);

  // Stable ref so the effect below doesn't re-fire when the parent re-creates the callback inline
  const onApplyVisualizationRef = useRef(onApplyVisualization);
  useEffect(() => { onApplyVisualizationRef.current = onApplyVisualization; });

  const hasSda = Boolean(result.sdaPoints && result.sdaPoints.length > 0);
  // A compared option without sDA results has nothing to show in the sDA view, so it's off while comparing with it.
  const comparedLacksSda = Boolean(compared?.daylight && !compared.daylight.sdaPoints?.length);
  useEffect(() => {
    if (comparedLacksSda) setMode('df');
  }, [comparedLacksSda]);

  useEffect(() => {
    setSelectedSensorGridIndex(0);
  }, [result.completedAt]);

  const sensorGrids = useMemo(() => {
    if (result.sensorGrids?.length) {
      return result.sensorGrids;
    }

    // Results saved before multi-floor support have one implicit selected-floor range.
    return [{
      identifier: 'legacy-grid',
      full_identifier: 'legacy-grid',
      room_identifier: 'room',
      floor_number: null,
      start_sensor_index: 0,
      sensor_count: result.points.length
    }];
  }, [result.sensorGrids, result.points.length]);

  const activeSensorGrid = sensorGrids[Math.min(selectedSensorGridIndex, sensorGrids.length - 1)];

  const floorResultArrays = useMemo(
    () => floorArraysOf(result, activeSensorGrid),
    [activeSensorGrid, result]);

  const visiblePointEntries = useMemo(
    () => floorEntriesOf(floorResultArrays, mode, showPassingOnly),
    [floorResultArrays, mode, showPassingOnly]);

  const visiblePoints = useMemo(
    () => visiblePointEntries.map(({ point }) => point),
    [visiblePointEntries]
  );

  // The compared option's sensors on the same floor; null if it has no such floor (#184). A floor with several grids
  // is matched grid by grid, in order. A run that doesn't record its floors only matches another such run.
  const comparedFloorArrays = useMemo(() => {
    const other = compared?.daylight;
    if (!other) return undefined;
    const otherGrids = other.sensorGrids?.length ? other.sensorGrids : null;
    const openGrids = result.sensorGrids?.length ? result.sensorGrids : null;
    if (!otherGrids || !openGrids) {
      return !otherGrids && !openGrids ? floorArraysOf(other, { start_sensor_index: 0, sensor_count: other.points.length }) : null;
    }
    const sameFloor = (grid: { floor_number: number | null }) => grid.floor_number === activeSensorGrid.floor_number;
    const indexOnFloor = openGrids.filter(sameFloor).indexOf(activeSensorGrid);
    const grid = otherGrids.filter(sameFloor)[indexOnFloor];
    return grid ? floorArraysOf(other, grid) : null;
  }, [compared, result.sensorGrids, activeSensorGrid]);

  const comparedVisibleEntries = useMemo(
    () => comparedFloorArrays ? floorEntriesOf(comparedFloorArrays, mode, showPassingOnly) : [],
    [comparedFloorArrays, mode, showPassingOnly]);

  // All of each floor's sensors, which frame its plan, so hiding the failing ones doesn't move or rescale it.
  const allFloorEntries = useMemo(() => floorEntriesOf(floorResultArrays, mode, false), [floorResultArrays, mode]);
  const allComparedFloorEntries = useMemo(
    () => comparedFloorArrays ? floorEntriesOf(comparedFloorArrays, mode, false) : [],
    [comparedFloorArrays, mode]);

  // Δ per sensor, the compared option minus the open one, when both have their sensors in the same places (#184).
  const deltaEntries = useMemo(() => {
    if (allComparedFloorEntries.length === 0) return null;
    const deltas = sensorDeltas(allFloorEntries.map(({ point }) => point), allComparedFloorEntries.map(({ point }) => point));
    return deltas ? deltas.map(point => ({ point })) : null;
  }, [allFloorEntries, allComparedFloorEntries]);
  const deltaMaxAbs = useMemo(
    () => deltaEntries ? deltaEntries.reduce((max, { point }) => Math.max(max, Math.abs(point.value)), 0) : 0,
    [deltaEntries]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const allFloorPoints = mode === 'sda' && result.sdaPoints
      ? result.sdaPoints
      : result.points;
    onApplyVisualizationRef.current(allFloorPoints, mode);
  }, [isOpen, selectedBuildingId, mode, result]);

  // Each run's sensor cell size, so the plans' cells tile the floor along the grid (#224).
  const cellSize = useMemo(() => cellSizeOf(result.sensorGrid), [result.sensorGrid]);
  const comparedCellSize = useMemo(() => cellSizeOf(compared?.daylight?.sensorGrid), [compared?.daylight?.sensorGrid]);

  // Side by side, both plans are drawn at the smaller of their scales, so a metre is as long in both.
  const sharedPlanScale = useMemo(() => {
    if (allComparedFloorEntries.length === 0) return undefined;
    const scales = [
      planFitScale(allFloorEntries, cellSize),
      planFitScale(allComparedFloorEntries, comparedCellSize),
    ].filter((scale): scale is number => scale !== null);
    return scales.length ? Math.min(...scales) : undefined;
  }, [allFloorEntries, allComparedFloorEntries, cellSize, comparedCellSize]);

  const planView = useMemo(
    () => buildPlanView(visiblePointEntries, metricColour(mode), cellSize, { scale: sharedPlanScale, frame: allFloorEntries }),
    [visiblePointEntries, mode, cellSize, sharedPlanScale, allFloorEntries]);

  const comparedPlanView = useMemo(
    () => buildPlanView(comparedVisibleEntries, metricColour(mode), comparedCellSize, { scale: sharedPlanScale, frame: allComparedFloorEntries }),
    [comparedVisibleEntries, mode, comparedCellSize, sharedPlanScale, allComparedFloorEntries]);

  // The Δ map uses all sensors and the open option's grid, at the plans' shared scale.
  const deltaPlanView = useMemo(
    () => deltaEntries ? buildPlanView(deltaEntries, deltaColour(deltaMaxAbs), cellSize, { scale: sharedPlanScale }) : null,
    [deltaEntries, deltaMaxAbs, cellSize, sharedPlanScale]);
  // Only while there's a Δ to show, e.g. not on a floor where the sensors differ.
  const planDeltaVisible = planDeltaRequested && deltaPlanView !== null;

  const activeLegendStats = useMemo(() => {
    if (visiblePoints.length === 0) {
      return null;
    }

    const values = visiblePoints.map((point) => point.value);
    return {
      min: Math.min(...values),
      max: Math.max(...values)
    };
  }, [visiblePoints]);

  if (!isOpen) return null;

  const passingSensors = floorResultArrays.sdaPassMask?.filter(Boolean).length ?? 0;
  const passingPercentage = floorResultArrays.sdaPassMask && floorResultArrays.sdaPassMask.length > 0
    ? (passingSensors / floorResultArrays.sdaPassMask.length) * 100
    : 0;

  const hasEnergy = energyResults?.status === 'complete' || energyResults?.heatingDemand !== undefined;
  const hasGwp = energyResults?.globalWarmingPotential !== undefined;
  /** Why there is no embodied carbon, where the study and the constructions tell; the breakdown without a total means none has a GWP. */
  const noGwpReason = energyResults?.emptyMessage ? `Embodied carbon is calculated with the energy simulation. ${energyResults.emptyMessage}`
    : energyResults?.embodiedCarbonBreakdown ? "None of the constructions have a GWP value, so embodied carbon can't be calculated." : undefined;

  // The compared option's name where it has the results to compare, per kind (#184).
  const otherDaylight = compared?.daylight;
  const otherEnergy = compared?.energy;
  const energyDeltaVisible = energyDeltaRequested && Boolean(otherEnergy?.monthlyHeatBalance);
  const comparedDaylightName = otherDaylight ? compared?.name : undefined;
  const comparedEnergyName = otherEnergy ? compared?.name : undefined;
  const otherGwp = otherEnergy?.globalWarmingPotential;
  const comparedGwpName = otherGwp !== undefined ? compared?.name : undefined;
  // A chosen option that has nothing for this building, e.g. after switching buildings.
  const comparedUnavailable = comparedOptionId && !compared
    ? comparisonOptions.find(option => option.id === comparedOptionId)
    : undefined;

  const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
    { id: 'daylight', label: 'Daylight', icon: <Sun className="w-3.5 h-3.5" /> },
    { id: 'energy',   label: 'Energy',   icon: <Zap className="w-3.5 h-3.5" /> },
    { id: 'lca',      label: 'LCA / GWP', icon: <Leaf className="w-3.5 h-3.5" /> },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/30 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
      // A press on the backdrop outside the dialog closes it. On press, not click: a drag that starts inside the dialog
      // (e.g. selecting text) and ends outside must not close it.
      onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-3xl flex flex-col max-h-[90vh]">

        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 pt-4 pb-2.5 border-b border-slate-200 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold text-slate-900">Results Explorer</h2>
            <p className="text-xs text-slate-500 truncate">{buildingName}</p>
          </div>
          <div className="flex items-center gap-2">
            {comparisonOptions.length > 0 && (
              <label className="flex items-center gap-1.5 text-xs text-slate-500">
                Compare with
                <select
                  aria-label="Compare with design option"
                  value={comparedOptionId ?? ''}
                  onChange={e => onSelectComparedOption?.(e.target.value || null)}
                  className="text-xs bg-white border border-slate-200 rounded-md px-2 py-1.5 text-slate-700 max-w-[11rem]"
                >
                  <option value="">None</option>
                  {comparisonOptions.map(option => (
                    <option key={option.id} value={option.id} disabled={Boolean(option.unavailableReason)}>
                      {option.unavailableReason ? `${option.name} (${option.unavailableReason})` : option.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {availableResults.length > 0 && (
              <select
                aria-label="Result building"
                value={selectedBuildingId}
                onChange={e => onSelectBuildingResult?.(e.target.value)}
                className="text-xs bg-white border border-slate-200 rounded-md px-2 py-1.5 text-slate-700"
              >
                {availableResults.map(r => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </select>
            )}
            <button onClick={onClose} className="p-1.5 hover:bg-slate-100 rounded-md transition-colors" aria-label="Close results dialog">
              <X className="w-4 h-4 text-slate-500" />
            </button>
          </div>
        </div>

        {/* Tab bar */}
        <div className="flex gap-1 px-4 sm:px-5 pt-2.5 shrink-0">
          {TABS.map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                tab === t.id
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              {t.icon}
              {t.label}
              {t.id === 'energy' && !hasEnergy && (
                <span className="ml-1 text-[10px] text-slate-400 italic">—</span>
              )}
            </button>
          ))}
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {comparedUnavailable && (
            <p className="text-xs text-slate-600 bg-slate-50 rounded-md p-2.5 border border-slate-200">
              Nothing to compare with {comparedUnavailable.name} for this building: {comparedUnavailable.unavailableReason ?? 'no results'}.
            </p>
          )}

          {/* ── OVERVIEW ── */}
          {tab === 'overview' && (
            <div className="space-y-4">
              {/* Daylight KPIs */}
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <Sun className="w-4 h-4 text-cyan-600" />
                  <span className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Daylight</span>
                  <button
                    onClick={() => setTab('daylight')}
                    className="ml-auto text-[10px] text-blue-600 hover:text-blue-700"
                  >Details →</button>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <KpiCard label="Mean DF" value={`${result.meanDF.toFixed(2)}%`} sub="Daylight Factor" color="text-cyan-700" comparison={cardComparisonOf(currentName, comparedDaylightName, result.meanDF, otherDaylight?.meanDF, 2, '%')} />
                  <KpiCard label="sDA" value={`${result.sda.toFixed(1)}%`} sub="300 lux / 50% yr" color={result.sda >= 55 ? 'text-emerald-700' : 'text-rose-600'} comparison={cardComparisonOf(currentName, comparedDaylightName, result.sda, otherDaylight?.sda, 1, '%')} />
                  <KpiCard label="Sensors" value={String(result.points.length)} sub="grid points" comparison={cardComparisonOf(currentName, comparedDaylightName, result.points.length, otherDaylight?.points.length, 0)} />
                </div>
              </div>

              {/* Energy KPIs */}
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <Zap className="w-4 h-4 text-blue-600" />
                  <span className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Energy</span>
                  <button onClick={() => setTab('energy')} className="ml-auto text-[10px] text-blue-600 hover:text-blue-700">Details →</button>
                </div>
                {hasEnergy ? (
                  <div className="grid grid-cols-3 gap-2.5">
                    <KpiCard label="Heating" value={energyResults?.heatingDemand != null ? `${energyResults.heatingDemand.toFixed(1)}` : '—'} sub="kWh/m²/yr" color={ENERGY_PART_COLOURS.heating.textClass} comparison={cardComparisonOf(currentName, comparedEnergyName, energyResults?.heatingDemand, otherEnergy?.heatingDemand, 1)} />
                    <KpiCard label="Cooling" value={energyResults?.coolingDemand != null ? `${energyResults.coolingDemand.toFixed(1)}` : '—'} sub="kWh/m²/yr" color={ENERGY_PART_COLOURS.cooling.textClass} comparison={cardComparisonOf(currentName, comparedEnergyName, energyResults?.coolingDemand, otherEnergy?.coolingDemand, 1)} />
                    <KpiCard label="Total" value={energyResults?.totalEnergy != null ? `${energyResults.totalEnergy.toFixed(1)}` : '—'} sub="kWh/m²/yr" color={ENERGY_PART_COLOURS.total.textClass} comparison={cardComparisonOf(currentName, comparedEnergyName, energyResults?.totalEnergy, otherEnergy?.totalEnergy, 1)} />
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 bg-slate-50 rounded-md p-2.5 border border-slate-200">
                    {energyResults?.emptyMessage ?? (energyResults?.status === 'queued' || energyResults?.status === 'running'
                      ? `Energy simulation ${energyResults.status}…`
                      : energyResults?.status === 'failed'
                        ? 'Energy simulation failed'
                        : 'Not yet run — click Run in the design history')}
                  </p>
                )}
              </div>

              {/* LCA/GWP KPIs */}
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <Leaf className="w-4 h-4 text-emerald-600" />
                  <span className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Embodied Carbon (A1–A3)</span>
                  <button onClick={() => setTab('lca')} className="ml-auto text-[10px] text-blue-600 hover:text-blue-700">Details →</button>
                </div>
                {hasGwp ? (
                  <div className="grid grid-cols-2 gap-2.5">
                    <KpiCard label="GWP" value={`${energyResults!.globalWarmingPotential!.toFixed(1)}`} sub="kg CO₂e/m² floor" color={INDICATOR_COLOURS.embodiedCarbon.textClass} comparison={cardComparisonOf(currentName, comparedGwpName, energyResults?.globalWarmingPotential, otherGwp, 1)} />
                    <div className="bg-slate-50 border border-slate-200 rounded-md p-2.5">
                      <div className="text-[11px] text-slate-500">Source</div>
                      <div className="mt-0.5 text-xs text-slate-600">EPSM (default constructions)</div>
                      <div className="text-xs text-slate-600">User defined (custom constructions)</div>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 bg-slate-50 rounded-md p-2.5 border border-slate-200">
                    {noGwpReason ?? 'Select constructions in Edit Building to compute embodied carbon'}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* ── DAYLIGHT ── */}
          {tab === 'daylight' && (
            <div className="space-y-5">
              <div className="flex items-center gap-2.5">
                <button
                  onClick={() => setMode('df')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${mode === 'df' ? 'bg-cyan-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
                >
                  <Sun className="w-4 h-4 inline mr-2" />DF Heatmap
                </button>
                <button
                  onClick={() => setMode('sda')}
                  disabled={!hasSda || comparedLacksSda}
                  title={hasSda && comparedLacksSda ? `${compared!.name} has no sDA results` : undefined}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${mode === 'sda' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'} disabled:opacity-40 disabled:cursor-not-allowed`}
                >
                  <Activity className="w-4 h-4 inline mr-2" />sDA View
                </button>
                {sensorGrids.length > 1 && (
                  <label className="ml-auto flex items-center gap-2 text-xs text-slate-500">
                    Plan floor
                    <select
                      aria-label="Plan view floor"
                      value={Math.min(selectedSensorGridIndex, sensorGrids.length - 1)}
                      onChange={(event) => setSelectedSensorGridIndex(Number(event.target.value))}
                      className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-slate-700"
                    >
                      {sensorGrids.map((grid, index) => (
                        <option key={`${grid.full_identifier}-${index}`} value={index}>
                          {grid.floor_number === null ? grid.identifier : `Floor ${grid.floor_number}`}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              {mode === 'sda' && hasSda && (
                <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                  <Filter className="w-4 h-4 text-slate-400" />
                  <input type="checkbox" checked={showPassingOnly} onChange={e => setShowPassingOnly(e.target.checked)} className="rounded border-slate-300 bg-white text-emerald-600" />
                  Show passing sensors only
                </label>
              )}

              <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
                <KpiCard label="Sensor Count" value={String(visiblePoints.length)} comparison={comparedFloorArrays ? cardComparisonOf(currentName, comparedDaylightName, visiblePoints.length, comparedVisibleEntries.length, 0) : undefined} />
                <KpiCard label="Mean DF" value={`${result.meanDF.toFixed(2)}%`} color="text-cyan-700" comparison={cardComparisonOf(currentName, comparedDaylightName, result.meanDF, otherDaylight?.meanDF, 2, '%')} />
                <KpiCard label="DF Range" value={`${result.minDF?.toFixed(2) ?? '—'}–${result.maxDF?.toFixed(2) ?? '—'}`} comparison={comparedDaylightName ? { currentName, name: comparedDaylightName, value: `${otherDaylight?.minDF?.toFixed(2) ?? '—'}–${otherDaylight?.maxDF?.toFixed(2) ?? '—'}` } : undefined} />
                <KpiCard label="sDA 300/50" value={`${result.sda.toFixed(1)}%`} color={result.sda >= 55 ? 'text-emerald-700' : 'text-rose-600'} comparison={cardComparisonOf(currentName, comparedDaylightName, result.sda, otherDaylight?.sda, 1, '%')} />
              </div>

              {/* Scale bar */}
              <div className="bg-slate-50 border border-slate-200 rounded-md p-3">
                {mode === 'df' ? (
                  <>
                    <div className="text-xs text-slate-700 font-medium mb-2">DF Scale — CIBSE/BRE reference</div>
                    <div className="h-3 rounded-md border border-slate-200" style={{ background: 'linear-gradient(90deg,#1e3a8a 0%,#1d4ed8 10%,#06b6d4 20%,#22c55e 50%,#f59e0b 80%,#ef4444 100%)' }} />
                    <div className="relative mt-1 h-5">
                      {[['0%','0%'],['1%','10%'],['2%▲','20%'],['5%','50%'],['10%+','100%']].map(([lbl,pos]) => (
                        <span key={lbl} className={`absolute text-[10px] ${lbl.includes('▲') ? 'text-cyan-700 font-bold' : 'text-slate-500'} -translate-x-1/2`} style={{ left: pos }}>{lbl}</span>
                      ))}
                    </div>
                    {activeLegendStats && <div className="text-[10px] text-slate-500 mt-1">Range: {activeLegendStats.min.toFixed(2)}–{activeLegendStats.max.toFixed(2)}% · ▲ 2% = CIBSE/BRE office target</div>}
                  </>
                ) : (
                  <>
                    <div className="text-xs text-slate-700 font-medium mb-2">sDA Scale — IES LM-83 / LEED v4</div>
                    <div className="h-3 rounded-md border border-slate-200" style={{ background: 'linear-gradient(90deg,#ef4444 0%,#f97316 55%,#22c55e 75%,#15803d 100%)' }} />
                    <div className="relative mt-1 h-5">
                      <span className="absolute left-0 text-[10px] text-slate-500">0%</span>
                      <span className="absolute text-[10px] text-orange-700 font-bold -translate-x-1/2" style={{ left: '55%' }}>55%▲</span>
                      <span className="absolute text-[10px] text-emerald-700 font-bold -translate-x-1/2" style={{ left: '75%' }}>75%▲</span>
                      <span className="absolute right-0 text-[10px] text-slate-500">100%</span>
                    </div>
                    <div className="text-[10px] text-slate-500 mt-1">▲ 55% = LEED nominal · 75% = LEED enhanced</div>
                  </>
                )}
              </div>

              {/* Plan view; with a compared option, both plans side by side at one scale, or their Δ (#184) */}
              {allFloorEntries.length > 0 && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                  <div className="flex items-center justify-between gap-3 mb-3">
                    <h3 className="text-sm font-semibold text-slate-800">Plan View {planDeltaVisible ? 'Δ' : mode === 'df' ? 'DF Heatmap' : 'sDA Map'}</h3>
                    <div className="flex items-center gap-3 text-xs text-slate-500">
                      {otherDaylight && (
                        <DeltaToggle
                          checked={planDeltaVisible}
                          onChange={setPlanDeltaRequested}
                          title={deltaPlanView
                            ? `Difference: ${compared!.name} minus ${inSentence(currentName)}, per sensor`
                            : 'Difference unavailable: grids differ'}
                          disabled={!deltaPlanView}
                        />
                      )}
                      <span>
                        {activeSensorGrid.floor_number === null
                          ? activeSensorGrid.identifier
                          : `Floor ${activeSensorGrid.floor_number}`}
                      </span>
                    </div>
                  </div>
                  {otherDaylight ? (planDeltaVisible ? (
                    <DeltaFigure comparedName={compared!.name} currentName={currentName} view={deltaPlanView!} maxAbs={deltaMaxAbs} />
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <PlanFigure title={currentName} view={planView} passing={hasSda && mode === 'sda' ? `${passingSensors}/${floorResultArrays.sdaPassMask?.length} (${passingPercentage.toFixed(1)}%)` : undefined} />
                      {comparedFloorArrays ? (
                        <PlanFigure title={compared!.name} view={comparedPlanView} passing={hasSda && mode === 'sda' && comparedFloorArrays.sdaPassMask ? passingText(comparedFloorArrays.sdaPassMask) : undefined} />
                      ) : (
                        <div className="text-xs text-slate-500 self-center">
                          <p className="font-medium text-slate-700 mb-1">{compared!.name}</p>
                          <p>{`${compared!.name} has no ${activeSensorGrid.floor_number === null ? 'such floor' : `floor ${activeSensorGrid.floor_number}`}.`}</p>
                        </div>
                      )}
                    </div>
                  )) : (
                    <div className="flex flex-col lg:flex-row gap-4 items-start lg:items-center">
                      <PlanCanvas view={planView} />
                      <div className="text-[10px] text-slate-500">
                        {planView && <p>Room range: {planView.minValue.toFixed(2)}–{planView.maxValue.toFixed(2)}%</p>}
                        {hasSda && mode === 'sda' && <p className="mt-1">Passing: {passingSensors}/{floorResultArrays.sdaPassMask?.length} ({passingPercentage.toFixed(1)}%)</p>}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── ENERGY ── */}
          {tab === 'energy' && (
            <div className="space-y-4">
              {hasEnergy ? (
                <>
                  <div className="grid grid-cols-3 gap-2.5">
                    <KpiCard label="Heating Demand" value={energyResults?.heatingDemand != null ? `${energyResults.heatingDemand.toFixed(1)}` : '—'} sub="kWh/m²/yr" color={ENERGY_PART_COLOURS.heating.textClass} comparison={cardComparisonOf(currentName, comparedEnergyName, energyResults?.heatingDemand, otherEnergy?.heatingDemand, 1)} />
                    <KpiCard label="Cooling Demand" value={energyResults?.coolingDemand != null ? `${energyResults.coolingDemand.toFixed(1)}` : '—'} sub="kWh/m²/yr" color={ENERGY_PART_COLOURS.cooling.textClass} comparison={cardComparisonOf(currentName, comparedEnergyName, energyResults?.coolingDemand, otherEnergy?.coolingDemand, 1)} />
                    <KpiCard label="Total Energy" value={energyResults?.totalEnergy != null ? `${energyResults.totalEnergy.toFixed(1)}` : '—'} sub="kWh/m²/yr" color={ENERGY_PART_COLOURS.total.textClass} comparison={cardComparisonOf(currentName, comparedEnergyName, energyResults?.totalEnergy, otherEnergy?.totalEnergy, 1)} />
                  </div>

                  {/* Monthly heat balance chart */}
                  {energyResults?.monthlyHeatBalance ? (
                    <div className="bg-slate-50 border border-slate-200 rounded-md p-3">
                      <div className="flex items-center justify-between gap-3 mb-2">
                        <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Monthly Heat Balance{energyDeltaVisible ? ' Δ' : ''}</p>
                        {otherEnergy && (
                          <DeltaToggle
                            checked={energyDeltaVisible}
                            onChange={setEnergyDeltaRequested}
                            title={otherEnergy.monthlyHeatBalance
                              ? `Difference: ${compared!.name} minus ${inSentence(currentName)}, per month`
                              : 'Difference unavailable: no monthly figures'}
                            disabled={!otherEnergy.monthlyHeatBalance}
                          />
                        )}
                      </div>
                      {energyDeltaVisible && (
                        <div className="mb-1">
                          <p className="text-xs font-medium text-slate-700 truncate" title={`Difference: ${compared!.name} minus ${inSentence(currentName)}`}>
                            Δ: {compared!.name} − {currentName}
                          </p>
                          <DeltaReading comparedName={compared!.name} currentName={currentName} />
                        </div>
                      )}
                      <MonthlyHeatBalanceChart
                        data={energyResults.monthlyHeatBalance}
                        comparedData={otherEnergy?.monthlyHeatBalance}
                        comparedName={compared?.name}
                        currentName={currentName}
                        deltaMode={energyDeltaVisible}
                      />
                    </div>
                  ) : (
                    energyResults?.heatingDemand != null && energyResults?.coolingDemand != null && (
                      <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-2">
                        <div className="text-xs text-slate-500 font-medium mb-2">Heating vs Cooling split</div>
                        {(() => {
                          const total = (energyResults.heatingDemand ?? 0) + (energyResults.coolingDemand ?? 0);
                          const hPct = total > 0 ? ((energyResults.heatingDemand ?? 0) / total) * 100 : 50;
                          return (
                            <div className="flex rounded-full overflow-hidden h-4">
                              <div className={ENERGY_PART_COLOURS.heating.barClass} style={{ width: `${hPct}%` }} title={`Heating ${hPct.toFixed(0)}%`} />
                              <div className={`${ENERGY_PART_COLOURS.cooling.barClass} flex-1`} title={`Cooling ${(100 - hPct).toFixed(0)}%`} />
                            </div>
                          );
                        })()}
                        <div className="flex justify-between text-[10px] text-slate-500">
                          <span className="flex items-center gap-1"><span className={`inline-block w-2 h-2 rounded-sm ${ENERGY_PART_COLOURS.heating.barClass}`} />Heating</span>
                          <span className="flex items-center gap-1"><span className={`inline-block w-2 h-2 rounded-sm ${ENERGY_PART_COLOURS.cooling.barClass}`} />Cooling</span>
                        </div>
                      </div>
                    )
                  )}

                  <p className="text-xs text-slate-500">Results from the energy simulation. Values normalised by total floor area.</p>
                </>
              ) : (
                <div className="text-center py-10 text-slate-500">
                  <Zap className="w-8 h-8 mx-auto mb-3 text-slate-400" />
                  <p className="text-sm">
                    {energyResults?.emptyMessage ?? (energyResults?.status === 'queued' || energyResults?.status === 'running'
                      ? `Energy simulation ${energyResults.status}…`
                      : energyResults?.status === 'failed'
                        ? 'Energy simulation failed. Try running it again from the design history.'
                        : 'Open the design history and click Run on this option to run an energy simulation.')}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* ── LCA / GWP ── */}
          {tab === 'lca' && (
            <div className="space-y-4">
              {hasGwp ? (
                <>
                  <div className="grid grid-cols-2 gap-2.5">
                    <KpiCard label="Embodied Carbon" value={`${energyResults!.globalWarmingPotential!.toFixed(1)}`} sub="kg CO₂e / m² floor" color={INDICATOR_COLOURS.embodiedCarbon.textClass} comparison={cardComparisonOf(currentName, comparedGwpName, energyResults?.globalWarmingPotential, otherGwp, 1)} />
                    <KpiCard label="Scope" value="A1–A3" sub="Product &amp; transport stages" color="text-slate-600" />
                  </div>

                  {/* Element breakdown; with a compared option, its values and the differences too (#184) */}
                  {energyResults?.embodiedCarbonBreakdown && (
                    <div className="bg-slate-50 border border-slate-200 rounded-md p-3">
                      <ElementBreakdownTable breakdown={energyResults.embodiedCarbonBreakdown} compared={comparedGwpName ? { name: comparedGwpName, currentName, breakdown: otherEnergy?.embodiedCarbonBreakdown } : undefined} />
                      {(energyResults.embodiedCarbonBreakdown.elementsWithoutData?.length ?? 0) > 0 && (
                        <p className="mt-3 text-xs text-slate-500">Elements with no data have no GWP value for their construction, so the total leaves them out.</p>
                      )}
                    </div>
                  )}

                  <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-1.5 text-xs text-slate-500">
                    <p className="font-medium text-slate-700 mb-1">Methodology</p>
                    <p>Each element's area × its construction's GWP per m², divided by the total floor area. GWP values come from EPSM, or are user-defined for custom constructions.</p>
                  </div>
                </>
              ) : (
                <div className="text-center py-10 text-slate-500">
                  <Leaf className="w-8 h-8 mx-auto mb-3 text-slate-400" />
                  <p className="text-sm">{noGwpReason ?? 'Run an energy simulation to compute embodied carbon.'}</p>
                </div>
              )}
            </div>
          )}

        </div>
      </div>
    </div>
  );
};

// ── Small helpers ─────────────────────────────────────────────────────────────

/** One floor's slice of a daylight result: DF and sDA values per sensor, and which sensors pass sDA. */
const floorArraysOf = (result: DaylightRunSummary, grid: { start_sensor_index: number; sensor_count: number }) => {
  const start = grid.start_sensor_index;
  const end = start + grid.sensor_count;
  return {
    dfPoints: result.points.slice(start, end),
    sdaPoints: result.sdaPoints?.slice(start, end),
    sdaPassMask: result.sdaPassMask?.slice(start, end),
  };
};

/** The sensors a floor plan shows: DF, or sDA with its pass flags, optionally only the passing ones. */
const floorEntriesOf = (arrays: ReturnType<typeof floorArraysOf>, mode: MetricMode, passingOnly: boolean): PlanEntry[] => {
  const points = mode === 'sda' && arrays.sdaPoints ? arrays.sdaPoints : arrays.dfPoints;
  const entries = points.map((point, index) => ({ point, pass: arrays.sdaPassMask?.[index] }));
  return mode === 'sda' && passingOnly ? entries.filter(({ pass }) => pass === true) : entries;
};

/** How many sensors pass sDA, e.g. "40/64 (62.5%)". */
const passingText = (mask: readonly boolean[]) => {
  const passing = mask.filter(Boolean).length;
  return `${passing}/${mask.length} (${mask.length ? ((passing / mask.length) * 100).toFixed(1) : '0.0'}%)`;
};

/** A plan's sensor cells (#224). */
const PlanCells: React.FC<{ view: PlanView }> = ({ view }) => (
  <>
    {view.cells.map((cell, index) => (
      <polygon key={index} points={cell.points} fill={cell.color} opacity={0.95} />
    ))}
  </>
);

/**
 * The Δ map (#184): each sensor's difference, the compared option minus the open one, in %-points (percentage points), on a scale
 * from purple through grey (no difference) to orange, symmetric around 0.
 */
const DeltaFigure: React.FC<{ comparedName: string; currentName: string; view: PlanView; maxAbs: number }> = ({
  comparedName, currentName, view, maxAbs,
}) => (
  <figure className="min-w-0">
    <figcaption className="text-xs font-medium text-slate-700 mb-1.5 truncate" title={`Difference: ${comparedName} minus ${inSentence(currentName)}`}>
      Δ: {comparedName} − {currentName}
    </figcaption>
    <PlanCanvas view={view} />
    <div className="max-w-[320px] mt-1">
      <div
        className="h-2 rounded"
        style={{ background: `linear-gradient(to right, ${DELTA_COLOURS.negative}, ${DELTA_COLOURS.zero}, ${DELTA_COLOURS.positive})` }}
      />
      <div className="flex justify-between text-[10px] text-slate-500 mt-0.5">
        <span>{formatDifference(-maxAbs, 0)} %-points</span>
        <span>0</span>
        <span>{formatDifference(maxAbs, 0)} %-points</span>
      </div>
      <p className="text-[10px] text-slate-500">Range: {formatDifference(view.minValue, 0)} to {formatDifference(view.maxValue, 0)} %-points</p>
      <DeltaReading comparedName={comparedName} currentName={currentName} />
    </div>
  </figure>
);

/** How to read a Δ view's signs, in the options' names (#184). */
const DeltaReading: React.FC<{ comparedName: string; currentName: string }> = ({ comparedName, currentName }) => (
  <p className="text-[10px] text-slate-500">Above 0: more in {comparedName} than in {inSentence(currentName)}. Below 0: less.</p>
);

/** The "Show Δ" checkbox that swaps a comparison for its differences (#184), with a "Difference: …" hover text. */
const DeltaToggle: React.FC<{ checked: boolean; onChange: (checked: boolean) => void; title: string; disabled?: boolean }> = ({
  checked, onChange, title, disabled = false,
}) => (
  <label className={`flex items-center gap-1.5 text-xs ${disabled ? 'cursor-not-allowed text-slate-400' : 'cursor-pointer text-slate-600'}`} title={title}>
    <input type="checkbox" checked={checked && !disabled} disabled={disabled} onChange={e => onChange(e.target.checked)} className="rounded border-slate-300 bg-white" />
    Show Δ
  </label>
);

/** A plan's drawing, or a note in its place when none of its sensors is shown (e.g. none passes sDA). */
const PlanCanvas: React.FC<{ view: PlanView | null }> = ({ view }) => view ? (
  <svg viewBox={`0 0 ${view.viewSize} ${view.viewSize}`} className="w-full max-w-[320px] aspect-square rounded-md border border-slate-200 bg-white">
    <PlanCells view={view} />
  </svg>
) : (
  <div className="w-full max-w-[320px] aspect-square rounded-md border border-slate-200 bg-white flex items-center justify-center p-4 text-center text-xs text-slate-500">
    No sensors on this floor pass sDA.
  </div>
);

/** One floor plan with its title and value range, for the side-by-side comparison (#184). */
const PlanFigure: React.FC<{ title: string; view: PlanView | null; passing?: string }> = ({ title, view, passing }) => (
  <figure className="min-w-0">
    <figcaption className="text-xs font-medium text-slate-700 mb-1.5 truncate" title={title}>{title}</figcaption>
    <PlanCanvas view={view} />
    <div className="text-[10px] text-slate-500 mt-1">
      {view && <p>Room range: {view.minValue.toFixed(2)}–{view.maxValue.toFixed(2)}%</p>}
      {passing && <p>Passing: {passing}</p>}
    </div>
  </figure>
);

/** The compared option's value and how much it differs from the open option's, for a figure card (#184). */
interface CardComparison { currentName: string; name: string; value: string; difference?: string }

/**
 * A card's comparison line from two numbers, or undefined when the compared option lacks the value. `currentName` is
 * the open option's name and `name` the compared option's.
 */
const cardComparisonOf = (
  currentName: string, name: string | undefined, current: number | undefined, other: number | undefined, decimals: number, unit = '',
): CardComparison | undefined =>
  name !== undefined && other != null
    ? { currentName, name, value: `${other.toFixed(decimals)}${unit}`, difference: current != null ? formatDifference(other, current, decimals) : undefined }
    : undefined;

/** "Δ" for a difference between two design options; hovering it says what it's the difference of (#184). */
const DeltaSign: React.FC<{ comparedName: string; currentName: string }> = ({ comparedName, currentName }) => (
  <abbr className="cursor-help no-underline" title={`Difference: ${comparedName} minus ${inSentence(currentName)}`}>Δ</abbr>
);

const KpiCard: React.FC<{ label: string; value: string; sub?: string; color?: string; comparison?: CardComparison }> = ({
  label, value, sub, color = 'text-slate-900', comparison
}) => (
  <div className="bg-slate-50 border border-slate-200 rounded-md p-2.5">
    <div className="text-[11px] text-slate-500">{label}</div>
    <div className={`text-base font-semibold ${color}`}>{value}</div>
    {sub && <div className="text-[10px] text-slate-500">{sub}</div>}
    {comparison && (
      <div className="mt-1.5 pt-1.5 border-t border-slate-200 text-[10px] text-slate-600">
        <div className="flex min-w-0 gap-1" title={`${comparison.name}: ${comparison.value}`}>
          <span className="truncate">{comparison.name}:</span>
          <span className="shrink-0 whitespace-nowrap">
            {comparison.value}
            {comparison.difference && (
              <> (<DeltaSign comparedName={comparison.name} currentName={comparison.currentName} /> {comparison.difference})</>
            )}
          </span>
        </div>
      </div>
    )}
  </div>
);

const ELEMENTS: { element: EmbodiedCarbonElement; label: string }[] = [
  { element: 'wall', label: 'Walls' },
  { element: 'floor', label: 'Floor slabs' },
  { element: 'roof', label: 'Roof' },
  { element: 'window', label: 'Windows' },
];

/** One element's embodied carbon in kg CO₂e, or undefined when its construction has no GWP value (#110). */
const elementGwp = (breakdown: EmbodiedCarbonResult | undefined, element: EmbodiedCarbonElement): number | undefined =>
  !breakdown || breakdown.elementsWithoutData?.includes(element) ? undefined : breakdown[`${element}_gwp_kgco2e`];

/** A breakdown cell: the value, or "no data". */
const GwpCell: React.FC<{ value: number | undefined; bold?: boolean }> = ({ value, bold }) =>
  value === undefined
    ? <span className="text-right italic text-slate-400">no data</span>
    : <span className={`text-right ${bold ? `font-bold ${INDICATOR_COLOURS.embodiedCarbon.textClass}` : 'text-slate-700'}`}>{value.toFixed(0)}</span>;

/** The breakdown card's heading; when comparing, it shares its row with the column names (#184). */
const ELEMENT_BREAKDOWN_HEADING = (
  <span className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
    Element Breakdown <span className="normal-case tracking-normal font-normal">[kg CO₂e]</span>
  </span>
);

/** The embodied carbon per element and in total; with a compared option, its values and the differences too (#184). */
const ElementBreakdownTable: React.FC<{
  breakdown: EmbodiedCarbonResult;
  compared?: { name: string; currentName: string; breakdown?: EmbodiedCarbonResult };
}> = ({ breakdown, compared }) => {
  const rows = [
    ...ELEMENTS.map(({ element, label }) => ({ label, current: elementGwp(breakdown, element), other: elementGwp(compared?.breakdown, element), total: false })),
    { label: 'Total', current: breakdown.total_gwp_kgco2e, other: compared?.breakdown?.total_gwp_kgco2e, total: true },
  ];
  return (
    <>
    {!compared && <p className="mb-3">{ELEMENT_BREAKDOWN_HEADING}</p>}
    {/* Value columns share the spare width, never narrower than their contents; no column gap, so the Total line is unbroken. */}
    <div className={`grid ${compared ? 'grid-cols-[minmax(max-content,2fr),repeat(3,minmax(max-content,1fr))]' : 'grid-cols-2'} gap-y-2 text-xs`}>
      {compared && (
        <>
          <span className="mb-1 whitespace-nowrap">{ELEMENT_BREAKDOWN_HEADING}</span>
          <span className="self-end mb-1 pl-4 max-w-[8rem] justify-self-end text-right text-slate-500 truncate" title={compared.currentName}>{compared.currentName}</span>
          <span className="self-end mb-1 pl-4 max-w-[8rem] justify-self-end text-right text-slate-500 truncate" title={compared.name}>{compared.name}</span>
          <span className="self-end mb-1 pl-4 text-right text-slate-500"><DeltaSign comparedName={compared.name} currentName={compared.currentName} /></span>
        </>
      )}
      {rows.map(row => (
        <React.Fragment key={row.label}>
          <span className={row.total ? 'border-t border-slate-200 pt-2 font-medium text-slate-700' : 'text-slate-500'}>{row.label}</span>
          <span className={row.total ? 'border-t border-slate-200 pt-2 pl-4 text-right' : 'pl-4 text-right'}><GwpCell value={row.current} bold={row.total} /></span>
          {compared && <span className={row.total ? 'border-t border-slate-200 pt-2 pl-4 text-right' : 'pl-4 text-right'}><GwpCell value={row.other} bold={row.total} /></span>}
          {compared && (
            <span className={`pl-4 text-right text-slate-700 ${row.total ? 'border-t border-slate-200 pt-2 font-bold' : ''}`}>
              {row.current !== undefined && row.other !== undefined ? formatDifference(row.other, row.current, 0) : '—'}
            </span>
          )}
        </React.Fragment>
      ))}
    </div>
    </>
  );
};
