import React, { useMemo, useRef, useState, useEffect } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { useThreeJS } from '../hooks/useThreeJS';
import { useWorkspaceEditor } from '../hooks/useWorkspaceEditor';
import { WorkspaceControls } from './model/WorkspaceControls';
import { useBuildingManager } from '../hooks/useBuildingManager';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { useBuildingEditSession } from '../hooks/useBuildingEditSession';
import { LeftToolbar } from './LeftToolbar';
import { BottomToolbar } from './BottomToolbar';
import { BuildingEditPanel } from './BuildingEditPanel';
import { SunController } from './SunController';
import { DesignGraphDialog } from './DesignGraphDialog';
import { SaveConfigurationDialog } from './dialogs/SaveConfigurationDialog';
import { ImportConfigDialog } from './dialogs/ImportConfigDialog';
import { ResultsExplorerDialog } from './dialogs/ResultsExplorerDialog';
import { Tabs, TabContent } from './ui/Tabs';
import { AppVersionBadge } from './ui/AppVersionBadge';
import { WeatherAndLocationTab } from './WeatherAndLocationTab';
import { BuildingConfig, BuildingData, BuildingModel, DEFAULT_BUILDING_COLOR } from '../types/building';
import type { CameraType, CameraView } from '../core/ThreeJSCore';
import { DEFAULT_CAMERA_POSITION } from '../core/CameraManager';
import type { SunPosition } from '../utils/sunPosition';
import { BuildingService } from '../services/BuildingService';
import { addSampleBuilding } from '../utils/addSampleBuilding';
import { designExplorationService, nextDesignName } from '../services/DesignExplorationService';
import { comparedResultsOf, comparisonOptions } from '../utils/optionComparison';
import { daylightApiService } from '../services/DaylightApiService';
import { readContextShadeMeshes } from '../services/ContextShade';
import { daylightVisualizationService, floorOutlinesById, getOverlayDatasetsForResults } from '../services/DaylightVisualizationService';
import { DEFAULT_CONSTRUCTIONS, getEPSMConstructionOptions, getCachedEPSMOptions, computePortfolioEmbodiedCarbon, embodiedCarbonOfBuilding } from '../services/EPSMService';
import { DaylightRunSummary } from '../types/daylight';
import { readSession } from '../services/SessionFormat';
import { constructionListChange, useCustomConstructions } from '../hooks/useCustomConstructions';
import { importConstructions, isSameConstruction, replaceCustomConstruction, usesConstruction, withConstruction, withoutConstruction } from '../services/CustomConstructions';
import { createHistorySwap, importedBuildings as buildingsFromFile, modelDiffers, openSession, writeSession } from '../services/SessionSnapshot';
import { optionHasRun } from '../services/designDrafts';
import { downloadJson, snapshotFileName } from '../utils/downloadJson';
import { APP_VERSION } from '../utils/appVersion';
import { createEnergyInputFingerprint, retainValidDaylightResults } from '../services/SimulationFingerprint';
import { energyResultsForBuilding, formatRunTime, lastSimulated, resultsChangedSinceRun, runBeforeSnapshot, simulatedBuildingIdOf, studiedBuilding } from '../utils/resultsForBuilding';
// Loaded only on the dev server, so the presets stay out of the live app's bundle.
const DevPresetMenu = import.meta.env.DEV
  ? React.lazy(() => import('../dev/DevPresetMenu').then(module => ({ default: module.DevPresetMenu })))
  : null;
import { energyRunAfterRerunError } from '../services/EnergyRunUpdates';
import { DEFAULT_FACADE_PARAMETERS } from '../services/FacadeGeometry';
import { PROGRESS_CARD_LINGER_MS, PROGRESS_CARD_FADE_MS, SimulationProgressCard, type SimulationTaskState } from './model/SimulationProgressCard';
import { isSimulationInProgress } from '../utils/simulationProgress';
import { RunTracker, type Run } from '../utils/runTracker';
import { DaylightLegend } from './model/DaylightLegend';
import { DesignGraphOverviewCard } from './model/DesignGraphOverviewCard';
import { EngineUnavailableNotice, SIMULATIONS_UNAVAILABLE_MESSAGE } from './model/EngineUnavailableNotice';
import { DraftNotice } from './model/DraftNotice';
import { LoadingProjectNotice, ProjectNotice } from './model/ProjectNotices';
import { createProjectClient, type SavedProject } from '../services/projectClient';
import { createSavedProject, type ProjectSaveState } from '../services/savedProject';
import type { EnergyRunMetadata } from '../types/designExploration';
import { simulationCoordinator } from '../services/SimulationCoordinator';

type DaylightLegendState = {
  mode: 'df' | 'sda';
  isVisible: boolean;
};


/**
 * A run record to put back after a rerun: one of a study that was on its way (queued or running) becomes idle, since it
 * isn't any more, keeping the rest (e.g. which building it was for), as settleUnfinishedRuns does.
 */
const settledRecord = <T extends { status: string; stage?: string }>(record: T | undefined): T | undefined =>
  record && (record.status === 'queued' || record.status === 'running') ? { ...record, status: 'idle', stage: undefined } : record;

/** An energy record that replaces the one on the option completely (updateNode merges, which would keep the queued run's fields). */
const wholeEnergyRecord = (record: Partial<EnergyRunMetadata> & { status: EnergyRunMetadata['status'] }): EnergyRunMetadata => ({
  buildingId: undefined, inputFingerprint: undefined, stage: undefined, error: undefined, monthlyHeatBalance: undefined, ...record,
});

export const SimpleBuildingCreator: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [activeTab, setActiveTab] = useState<'weather' | 'model'>('model');
  const [hasInteracted, setHasInteracted] = useState(false);
  /** The empty scene should get its starting building: when the app opens without a saved project, and after New project. */
  const [startingBuildingWanted, setStartingBuildingWanted] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [showSunController, setShowSunController] = useState(false);
  const [showSaveConfigDialog, setShowSaveConfigDialog] = useState(false);
  const [showDesignGraphDialog, setShowDesignGraphDialog] = useState(false);
  const [showImportConfigDialog, setShowImportConfigDialog] = useState(false);
  const [showOpenSnapshotDialog, setShowOpenSnapshotDialog] = useState(false);
  const [snapshotProblem, setSnapshotProblem] = useState<string | null>(null);
  const [showResultsExplorer, setShowResultsExplorer] = useState(false);
  const [activeResultsBuildingId, setActiveResultsBuildingId] = useState<string | null>(null);
  /** The design option the Results Explorer compares against (#184); kept while the dialog is open. */
  const [comparedOptionId, setComparedOptionId] = useState<string | null>(null);
  useEffect(() => { if (!showResultsExplorer) setComparedOptionId(null); }, [showResultsExplorer]);
  const [showDevPresets, setShowDevPresets] = useState(false);
  const [devPresetError, setDevPresetError] = useState<string | null>(null);
  const [isSaveAndRunInProgress, setIsSaveAndRunInProgress] = useState(false);
  /** Set when "Run studies" found no engine; a new value remounts the notice, restarting its timer. Null hides it. */
  const [engineUnavailableNoticeKey, setEngineUnavailableNoticeKey] = useState<number | null>(null);
  /** What happened to a draft (#125), and whether undo brings it back; a new key shows it again. */
  const [draftNotice, setDraftNotice] = useState<{ key: number; message: string } | null>(null);
  /** A save, a save that failed, or a saved project that couldn't be opened; a new key shows it again. */
  const [projectNotice, setProjectNotice] = useState<{ key: number; tone: 'saved' | 'problem'; message: string } | null>(null);
  const [simulationProgress, setSimulationProgress] = useState<{ daylight: SimulationTaskState; energy: SimulationTaskState; projectSave?: ProjectSaveState } | null>(null);
  /** The progress card's state as last rendered, so a save that finishes knows whether the card is still there. */
  const simulationProgressRef = useRef(simulationProgress);
  simulationProgressRef.current = simulationProgress;
  /** Close the progress card, at once for a save answering before the next render (it then goes to a notice). */
  const closeProgressCard = () => {
    simulationProgressRef.current = null;
    setSimulationProgress(null);
  };
  const [daylightResultsByBuildingId, setDaylightResultsByBuildingId] = useState<Record<string, DaylightRunSummary>>({});
  const analysisCacheRef = useRef(new Map<string, { id: string; result: DaylightRunSummary }>());
  const [daylightLegend, setDaylightLegend] = useState<DaylightLegendState | null>(null);
  // Save and run's runs, each with its own controllers and cancelled mark (see RunTracker).
  const runTracker = useRef(new RunTracker()).current;
  // The energy study last started, by Save and run or by the design graph's rerun: either one aborts the other.
  const energyAbortControllerRef = useRef<AbortController | null>(null);
  const selectedBuildingRef = useRef<BuildingData | null>(null);
  const suspendedAnalysisModeRef = useRef<'df' | 'sda' | null>(null);

  /** What the last run was started with, for Retry. */
  const lastRunRef = useRef({ name: 'Design study', includeContextShade: true });

  const updateDaylightLegend = React.useCallback((points: { value: number }[], mode: 'df' | 'sda', isVisible = true) => {
    setDaylightLegend(points.length > 0 ? { mode, isVisible } : null);
  }, []);

  // The progress card closes by itself once its studies are done and the project is saved (a failure keeps it open):
  // it stays 3 seconds, then fades out quickly.
  const [progressFading, setProgressFading] = useState(false);
  useEffect(() => {
    setProgressFading(false);
    if (!simulationProgress) return;
    const settled = [simulationProgress.daylight.status, simulationProgress.energy.status]
      .every(status => status === 'complete' || status === 'skipped')
      && (!simulationProgress.projectSave || simulationProgress.projectSave === 'saved');
    if (!settled) return;
    const fade = window.setTimeout(() => setProgressFading(true), PROGRESS_CARD_LINGER_MS);
    const close = window.setTimeout(closeProgressCard, PROGRESS_CARD_LINGER_MS + PROGRESS_CARD_FADE_MS);
    return () => { window.clearTimeout(fade); window.clearTimeout(close); };
  }, [simulationProgress]);

  const [buildingConfig] = useState<BuildingConfig>({
    floors: 3,
    floorHeight: 3.5,
    color: DEFAULT_BUILDING_COLOR,
    window_to_wall_ratio: DEFAULT_FACADE_PARAMETERS.wwr,
    wall_construction: 'Default Wall',
    floor_construction: 'Default Floor',
    roof_construction: 'Default Roof',
    window_construction: 'Default Window',
  });
  const [currentCameraType, setCurrentCameraType] = useState<CameraType>('perspective');
  // Initialize Three.js scene
  const { 
    scene, 
    camera, 
    getCamera, setPlanMode, setSpacePan,
    windowService,
    isInitialized, 
    isInitializing,
    initializationError,
    showFPS,
    toggleGrid, 
    toggleFPSCounter,
    retryInitialization,
    setCameraView,
    fitCameraToObjects,
    fitShadowsToObjects,
    updateSunPosition,
    setSceneAppearanceMode,
    setCameraControlsEnabled,
    getViewState,
    moveCameraTo,
    getContextModel,
  } = useThreeJS(containerRef, showGrid);
  /** Whether the context buildings are hidden in the 3D view (#180); saved with the project and in snapshots. */
  const [contextHidden, setContextHidden] = useState(false);
  useEffect(() => {
    const contextModel = getContextModel();
    if (contextModel) contextModel.visible = !contextHidden;
  }, [contextHidden, isInitialized, getContextModel]);
  /** Read from the model, so a run started earlier saves what's shown when it ends. */
  const isContextHidden = () => getContextModel()?.visible === false;
    // Initialize building management
  const { 
    buildings, 
    selectedBuilding, 
    selectBuilding, 
    updateBuilding, 
    previewBuilding,
    restoreBuildingPreview,
    setBuildingVisible,
    exportBuildings, 
    getBuildings,
    getBuilding,
    captureSnapshot,
    replaceWorkspace,
    workspaceRevision,
    buildingStats, 
    deleteBuilding, 
    addBuilding, createBuilding,
    hideBuildingTooltip
  } = useBuildingManager(scene, camera as THREE.PerspectiveCamera | null, windowService);
  selectedBuildingRef.current = selectedBuilding;
  /** The building the run dialog says the studies will simulate, by the same rule as the run (#126). */
  const buildingForRunDialog = showSaveConfigDialog ? studiedBuilding(getBuildings(), selectedBuilding?.id) : undefined;

  const buildingEdit = useBuildingEditSession({
    workspaceRevision,
    getBuilding,
    previewBuilding,
    updateBuilding,
    restoreBuildingPreview,
  });

  /** The current design option, kept up to date with the design history. */
  const [currentOption, setCurrentOption] = useState(() => designExplorationService.getCurrentNode());
  useEffect(() => {
    const updateCurrentOption = () => setCurrentOption(designExplorationService.getCurrentNode());
    designExplorationService.addListener(updateCurrentOption);
    return () => designExplorationService.removeListener(updateCurrentOption);
  }, []);

  /** The daylight results that still match the current buildings, as the building panel and the Results Explorer show them. */
  const matchingDaylightResults = React.useMemo(
    () => retainValidDaylightResults(daylightResultsByBuildingId, buildings, currentOption?.contextShade),
    [daylightResultsByBuildingId, buildings, currentOption?.contextShade]);

  /** Draw the results' daylight overlay, each floor inside its building's floor outline; clear it and give null when there's nothing to draw. */
  const drawDaylightOverlay = React.useCallback((
    target: THREE.Scene,
    results: Record<string, DaylightRunSummary>,
    mode: 'df' | 'sda'
  ) => {
    // Only results that still match their buildings, e.g. not after an edit during the run.
    const buildings = getBuildings();
    const datasets = getOverlayDatasetsForResults(retainValidDaylightResults(results, buildings, designExplorationService.getCurrentNode()?.contextShade), mode, floorOutlinesById(buildings));
    if (datasets.length === 0) {
      daylightVisualizationService.clear(target);
      return null;
    }
    daylightVisualizationService.renderDatasets(target, datasets, mode);
    return datasets.flatMap((dataset) => dataset.points);
  }, [getBuildings]);

  const showDaylightAnalysis = React.useCallback((
    results: Record<string, DaylightRunSummary>,
    mode: 'df' | 'sda'
  ): boolean => {
    if (!scene) return false;
    const points = drawDaylightOverlay(scene, results, mode);
    if (!points) {
      setSceneAppearanceMode({ kind: 'normal' });
      updateDaylightLegend([], mode);
      return false;
    }
    setSceneAppearanceMode({ kind: 'daylight-analysis' });
    updateDaylightLegend(points, mode, true);
    return true;
  }, [scene, setSceneAppearanceMode, updateDaylightLegend, drawDaylightOverlay]);

  const refreshHiddenDaylightAnalysis = React.useCallback((
    results: Record<string, DaylightRunSummary>,
    mode: 'df' | 'sda'
  ) => {
    if (!scene) return;
    const points = drawDaylightOverlay(scene, results, mode);
    if (points) {
      daylightVisualizationService.setVisible(scene, false);
      updateDaylightLegend(points, mode, false);
    } else {
      setDaylightLegend(null);
    }
    setSceneAppearanceMode({ kind: 'normal' });
  }, [scene, setSceneAppearanceMode, updateDaylightLegend, drawDaylightOverlay]);

  /** The saved project's lookup when the app opens (#56, #156). */
  const [projectLookup, setProjectLookup] = useState<'pending' | 'done' | 'failed'>('pending');
  /** While the saved project is looked up, the notice column says so and the scene stays empty: nothing can be drawn. */
  const projectLoading = isInitialized && projectLookup === 'pending';
  const editor = useWorkspaceEditor({
    containerRef, enabled: activeTab === 'model' && isInitialized && !projectLoading,
    getCamera, setPlanMode: plan => { setPlanMode(plan); setCurrentCameraType(plan ? 'orthographic' : 'perspective'); },
    setSpacePan, setCameraControlsEnabled, edit: buildingEdit,
    getBuildings, getBuilding, setBuildingVisible, selectBuilding, createBuilding, updateBuilding, deleteBuilding,
    captureSnapshot, replaceWorkspace, config: buildingConfig, grid: snapToGrid,
    onSelect: building => {
      setHasInteracted(true);
      hideBuildingTooltip();
      setSceneAppearanceMode(building ? { kind: 'editing', buildingId: building.id } : { kind: 'normal' });
      if (scene) daylightVisualizationService.setVisible(scene, false);
      setDaylightLegend(previous => previous ? { ...previous, isVisible: false } : null);
    },
    onChange: selectedId => {
      fitShadowsToObjects(getBuildings().map(b => b.mesh));
      Object.entries(daylightResultsByBuildingId).forEach(([id, result]) => {
        analysisCacheRef.current.set(`${id}:${result.inputFingerprint}`, { id, result });
      });
      const retained = Object.assign({}, ...Array.from(analysisCacheRef.current.values()).map(({ id, result }) =>
        retainValidDaylightResults({ [id]: result }, getBuildings(), designExplorationService.getCurrentNode()?.contextShade))) as Record<string, DaylightRunSummary>;
      setDaylightResultsByBuildingId(retained);
      if (activeResultsBuildingId && !retained[activeResultsBuildingId]) {
        setActiveResultsBuildingId(null); setShowResultsExplorer(false);
      }
      if (daylightLegend) refreshHiddenDaylightAnalysis(retained, daylightLegend.mode);
      else if (scene) daylightVisualizationService.clear(scene);
      setSceneAppearanceMode(selectedId ? { kind: 'editing', buildingId: selectedId } : { kind: 'normal' });
    },
  });
  const drawingState = { isDrawing: editor.state.tool === 'polygon' || editor.state.tool === 'rectangle', points: editor.state.points };
  const startDrawing = () => editor.activate('polygon');
  const stopDrawing = () => editor.activate('select');
  const clearAllDrawingElements = stopDrawing;
  const handleStartDrawing = startDrawing;

  const handleToggleGrid = () => {
    setShowGrid(!showGrid);
    toggleGrid();
  };

  const handleSaveConfiguration = () => {
    if (isSaveAndRunInProgress || runBlockedReason) {
      return;
    }

    // The run dialog would open behind the design history (#41).
    setShowDesignGraphDialog(false);
    setShowSaveConfigDialog(true);
  };

  const handleImportConfiguration = () => {
    setShowImportConfigDialog(true);
  };

  const customConstructions = useCustomConstructions();
  /** The current option while the scene differs from it (its draft is where you are), otherwise undefined. */
  const liveDraftOf = React.useMemo(
    () => (currentOption && optionHasRun(currentOption) && modelDiffers(buildings, currentOption.buildings) ? currentOption.id : undefined),
    [buildings, currentOption],
  );
  // One draft per option (#125): the change that starts a new draft on an option that already has one replaces the
  // earlier draft. A notice says so, with Undo: undoing the change brings the earlier draft back (and redo replaces it
  // again), as long as you stay on this option; switching options clears the undo history.
  useEffect(() => {
    if (!liveDraftOf) return;
    const earlierDraft = designExplorationService.takeDraft(liveDraftOf);
    if (!earlierDraft) return;
    const optionId = liveDraftOf;
    const undoable = editor.attachToLastStep({
      undo: () => designExplorationService.restoreDraft(earlierDraft),
      apply: () => { designExplorationService.discardDraft(optionId); },
    });
    // Undo is the app's own (Ctrl+Z, or the toolbar's Undo): right after this change, it takes back exactly this step.
    setDraftNotice({ key: Date.now(), message: `This change replaced the earlier draft of “${designExplorationService.getCurrentNode()?.name ?? ''}”.${undoable ? ' Ctrl+Z to undo.' : ''}` });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when a new draft starts, not when the editor changes
  }, [liveDraftOf]);

  // An option that hasn't run is edited directly: the scene's changes go into the option itself, so no draft appears.
  useEffect(() => {
    if (currentOption && !optionHasRun(currentOption) && modelDiffers(buildings, currentOption.buildings)) {
      designExplorationService.updateNodeSnapshot(currentOption.id, { buildings });
    }
  }, [buildings, currentOption]);

  // Snapshots, heath.js's own files.
  /**
   * Open a snapshot (its parsed JSON) as one undo step: its design history and buildings replace what's open, and its
   * view too unless `restoreView` is false.
   */
  const handleOpenSnapshot = (data: unknown, label = 'Open snapshot', { restoreView = true } = {}) => {
    const opened = openSession(readSession(data), buildingConfig);
    // Undo and redo swap the history with the one open at that moment, so work done in between isn't lost.
    const swapHistory = createHistorySwap(designExplorationService, opened.graph);
    let otherContextHidden = opened.contextHidden;
    /** Swap whether the context buildings are hidden with the other history's setting, like the history itself. */
    const swapContextHidden = () => {
      const hiddenNow = isContextHidden();
      setContextHidden(otherContextHidden);
      otherContextHidden = hiddenNow;
    };
    const stopRunsAndSwapHistory = () => {
      runTracker.cancelCurrentRun();
      energyAbortControllerRef.current?.abort();
      // The run just cancelled has nothing left to retry in the history that comes back.
      closeProgressCard();
      swapHistory();
      swapContextHidden();
    };
    editor.replaceAll(opened.sceneBuildings, label, { undo: stopRunsAndSwapHistory, apply: stopRunsAndSwapHistory });
    // The run just cancelled has nothing left to retry in the opened history.
    closeProgressCard();
    clearShownResults();
    // Plan view comes back at its saved place too; otherwise the camera fits the buildings.
    if (restoreView && opened.view) {
      editor.view(opened.view.type === 'orthographic');
      moveCameraTo(opened.view.position, opened.view.target);
    } else {
      const meshes = getBuildings().map(building => building.mesh);
      if (meshes.length > 0) fitCameraToObjects(meshes, { duration: 650 });
    }
  };

  /** Hide every result shown in the view and the dialogs, when the buildings and the history are replaced. */
  const clearShownResults = () => {
    setSceneAppearanceMode({ kind: 'normal' });
    if (scene) daylightVisualizationService.clear(scene);
    setDaylightLegend(null); setDaylightResultsByBuildingId({});
    setShowResultsExplorer(false); setActiveResultsBuildingId(null);
    suspendedAnalysisModeRef.current = null;
  };

  /**
   * Download everything that's open as a snapshot (.heath.json), without results. it's checked with the same
   * reader that opens it, and if heath.js couldn't open it again, it says so, and still downloads it.
   */
  const handleDownloadSnapshot = () => {
    const session = writeSession({ graph: designExplorationService.getGraph(), sceneBuildings: captureSnapshot(), view: getViewState(), contextHidden: isContextHidden(), appVersion: APP_VERSION });
    try {
      readSession(session);
      setSnapshotProblem(null);
    } catch (problem) {
      setSnapshotProblem(`This snapshot was downloaded, but heath.js couldn't open it again: ${problem instanceof Error ? problem.message : String(problem)} Fix that and download again.`);
    }
    downloadJson(session, snapshotFileName(designExplorationService.getCurrentNode()?.name));
  };

  // The saved project (#56): one per user, on heath-backend, continued when the app opens (#156). When a save may
  // go out is savedProject.ts's; here it's only shown.
  const projectClient = useMemo(() => createProjectClient(), []);
  /** Show how a save is going: in the progress card's bottom line while the card is open (a run), otherwise as a notice. */
  const showProjectSave = (projectSave: ProjectSaveState) => {
    if (simulationProgressRef.current) {
      setSimulationProgress(previous => previous ? { ...previous, projectSave } : previous);
    } else if (projectSave === 'saved' || projectSave === 'failed') {
      setProjectNotice(projectSave === 'failed'
        ? { key: Date.now(), tone: 'problem', message: "Your project wasn't saved. Download a snapshot to save your progress." }
        : { key: Date.now(), tone: 'saved', message: 'Project saved.' });
    }
  };
  // Made once: showProjectSave reads only a ref and state setters, so the first one keeps working.
  const savedProject = useMemo(() => createSavedProject(projectClient, readSession, { onSave: showProjectSave }), [projectClient]);

  /** Save what's open as the user's project, as a snapshot would hold it (without results). */
  const saveProject = () => savedProject.save(
    writeSession({ graph: designExplorationService.getGraph(), sceneBuildings: captureSnapshot(), view: getViewState(), contextHidden: isContextHidden(), appVersion: APP_VERSION }));

  // When the app is ready, look up the saved project and continue it; the starting building waits for the lookup. Until
  // the lookup has worked, runs wait: their saves could otherwise come before a project the user hasn't seen. The
  // backend is next to the app, so it rarely fails.
  const projectLookupStartedRef = useRef(false);
  useEffect(() => {
    if (!isInitialized || projectLookupStartedRef.current) return;
    projectLookupStartedRef.current = true;
    savedProject.lookUp().then(saved => {
      if (saved) continueProject(saved);
      setProjectLookup('done');
    }, error => {
      console.warn('The saved project could not be looked up:', error);
      setProjectLookup('failed');
      setProjectNotice({ key: Date.now(), tone: 'problem', message: "Your project can't be loaded or saved right now. Reload the page to try again." });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once, when the app is ready
  }, [isInitialized, savedProject]);

  /** Why runs can't start yet: the lookup isn't done, or it failed. */
  const runBlockedReason = projectLookup === 'pending' ? 'Looking for your saved project'
    : projectLookup === 'failed' ? "Your project can't be loaded or saved right now: reload the page" : undefined;

  /**
   * Open the saved project when the app opens, like a snapshot but without an undo step back to an empty scene, and
   * framed from the default view: the saved view is from the last save, not from when the user left.
   */
  const continueProject = (saved: SavedProject) => {
    try {
      handleOpenSnapshot(saved.session, 'Continue project', { restoreView: false });
      editor.reset();
      setStartingBuildingWanted(false);
      const when = new Date(saved.savedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
      setProjectNotice({ key: Date.now(), tone: 'saved', message: `Continued your project, last saved ${when}.` });
    } catch (problem) {
      setProjectNotice({ key: Date.now(), tone: 'problem', message: `Your saved project couldn't be opened: ${problem instanceof Error ? problem.message : String(problem)} Your next save replaces it.` });
    }
  };

  /** Set by New project, so the starting building it brings back is saved as the new project once it's there. */
  const saveStartingBuildingRef = useRef(false);
  /** "New project": save what's open, then start over with the starting building and a new design history, not undoable. */
  const handleNewProject = () => {
    saveProject();
    runTracker.cancelCurrentRun();
    energyAbortControllerRef.current?.abort();
    closeProgressCard();
    designExplorationService.startNewHistory();
    setContextHidden(false);
    editor.replaceAll([], 'New project');
    editor.reset();
    clearShownResults();
    // New buildings can get an earlier building's id, so its cached results mustn't come back. (Not on Open snapshot,
    // whose undo brings the earlier buildings back with their results.)
    analysisCacheRef.current.clear();
    // The default view: 3D, from the starting direction; the starting building's fit then frames it.
    editor.view(false);
    moveCameraTo([DEFAULT_CAMERA_POSITION.x, DEFAULT_CAMERA_POSITION.y, DEFAULT_CAMERA_POSITION.z], [0, 0, 0]);
    saveStartingBuildingRef.current = true;
    setStartingBuildingWanted(true);
  };
  useEffect(() => {
    if (!saveStartingBuildingRef.current || buildings.length === 0) return;
    saveStartingBuildingRef.current = false;
    saveProject();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the starting building has come back
  }, [buildings]);

  // Always one undo step, named by `label`; every building passes the snapshot's own checks first, so it can be
  // saved in a snapshot and opened again.
  /** Replace the buildings with a geometry file's or a dev preset's, as one undo step; throws with the reason if one is invalid. */
  const handleImportConfigConfirm = (config: unknown, { label = 'Load preset' }: { label?: string } = {}) => {
      const { buildings: models, lists } = importConstructions(customConstructions, buildingsFromFile(config, buildingConfig));
      editor.replaceAll(models, label, constructionListChange(lists));
      setSceneAppearanceMode({ kind: 'normal' });
      if (scene) daylightVisualizationService.clear(scene);
      setDaylightLegend(null); setDaylightResultsByBuildingId({});
      setShowResultsExplorer(false); setActiveResultsBuildingId(null);
      suspendedAnalysisModeRef.current = null;
      const importedBuildings = getBuildings();
      const importedMeshes = importedBuildings.map(building => building.mesh);
      if (importedMeshes.length > 0) {
        fitShadowsToObjects(importedMeshes);
        fitCameraToObjects(importedMeshes, { duration: 650 });
      }
      console.log(`Successfully imported ${models.length} building(s)`);
      
  };

  const runDaylightSimulation = React.useCallback(async (
    targetBuilding: BuildingModel,
    configurationName: string,
    run: Run,
    buildingsForSnapshot?: BuildingModel[],
    options?: {
      recordInGraph?: boolean; useGhosting?: boolean;
      /** The option to run again in place, when the scene has no changes on it (#125); otherwise a new option. */
      rerunNodeId?: string;
      /** Whether the context buildings shade the study (#180); they do if left out. */
      includeContextShade?: boolean;
    }
  ) => {
    const snapshotBuildings = buildingsForSnapshot && buildingsForSnapshot.length > 0
      ? buildingsForSnapshot
      : buildings;

    if (!scene || !targetBuilding || snapshotBuildings.length === 0) {
      throw new Error('At least one building is required to run daylight analysis.');
    }

    const now = new Date().toISOString();
    const includeContextShade = options?.includeContextShade ?? true;
    const shouldRecordInGraph = options?.recordInGraph !== false;
    const useGhosting = options?.useGhosting !== false;

    const graph = designExplorationService.getGraph();

    const initialMetrics = {
      spatialDaylightAutonomy: 0,
      globalWarmingPotential: (() => {
        try {
          const epsmOpts = getCachedEPSMOptions();
          return epsmOpts ? computePortfolioEmbodiedCarbon(epsmOpts, snapshotBuildings) : undefined;
        } catch {
          return undefined;
        }
      })()
    };

    let pendingNodeId: string | null = null;
    const rerunNode = options?.rerunNodeId ? graph.nodes.find(node => node.id === options.rerunNodeId) : undefined;
    // A rerun that doesn't complete puts the option's earlier daylight record back (its results stay until replaced).
    const earlierDaylightRun = shouldRecordInGraph && rerunNode ? settledRecord(rerunNode.daylightRun) : undefined;
    if (shouldRecordInGraph && rerunNode) {
      // The option runs again in place. Its earlier results and energy figures stay until the new ones arrive, so a
      // cancelled or failed rerun doesn't lose them.
      designExplorationService.updateNodeSnapshot(rerunNode.id, {
        // The name given in the run dialog (the option's own unless changed there), and the buildings as run: the same,
        // or for an option that hadn't run, the changes made on it.
        name: configurationName,
        buildings: snapshotBuildings,
        contextShade: includeContextShade,
        daylightRun: { status: 'queued', updatedAt: now },
      });
      pendingNodeId = rerunNode.id;
    } else if (shouldRecordInGraph) {
      const sameContextShade = (designExplorationService.getCurrentNode()?.contextShade ?? true) === includeContextShade;
      const pendingNode = designExplorationService.saveConfiguration(
        snapshotBuildings,
        configurationName,
        initialMetrics,
        {
          status: 'queued',
          updatedAt: now
        },
        // Results with the other shade setting aren't this option's.
        sameContextShade ? daylightResultsByBuildingId : undefined,
        includeContextShade
      );
      pendingNodeId = pendingNode.id;
    }

    // Only while the history this run's node belongs to is still open; opening a snapshot replaces it.
    const graphGeneration = designExplorationService.graphGeneration;
    /** Update this run's design node, unless the history was replaced (e.g. a snapshot was opened) in the meantime. */
    const writeRunNode = (updates: Parameters<typeof designExplorationService.updateNode>[1]) => {
      if (pendingNodeId && designExplorationService.graphGeneration === graphGeneration) designExplorationService.updateNode(pendingNodeId, updates);
    };

    setSimulationProgress(previous => ({
      daylight: { status: 'queued', message: 'Sending daylight studies…' },
      energy: previous?.energy ?? { status: 'preparing', message: 'Validating constructions…' },
    }));

    // Ghosting is used for user-triggered runs, but can be disabled for baseline startup runs.
    setSceneAppearanceMode(useGhosting
      ? { kind: 'editing', buildingId: '__daylight_overlay__' }
      : { kind: 'normal' });
    daylightVisualizationService.clear(scene);

    // How long the daylight studies take, shown in the progress panel once complete (#219).
    const daylightStartedAt = performance.now();
    try {
      // Dev aid (#28): skip daylight so energy can run on its own. Off by default; start with VITE_SKIP_DAYLIGHT=true to enable.
      if (import.meta.env.DEV && import.meta.env.VITE_SKIP_DAYLIGHT === 'true') {
        throw new Error('Daylight skipped (VITE_SKIP_DAYLIGHT is set).');
      }
      const contextModel = getContextModel();
      if (includeContextShade && !contextModel) {
        throw new Error('The surrounding buildings couldn\'t be loaded (see the browser console), so the study would miss their shade.');
      }
      const resultsById = await simulationCoordinator.runDaylightStudySet({
        buildings: snapshotBuildings,
        signal: run.daylight.signal,
        context: includeContextShade && contextModel ? readContextShadeMeshes(contextModel) : null,
        onStatus: (_building, { status, error }) => {
          setSimulationProgress(previous => previous ? {
            ...previous,
            daylight: {
              status: status === 'failed' ? 'failed' : status === 'complete' ? 'complete' : status === 'queued' ? 'queued' : 'running',
              message: error || 'Running daylight… this can take a few minutes.',
            },
          } : previous);

          writeRunNode({ daylightRun: { status, error, updatedAt: new Date().toISOString() } });
        },
      });
      const stampedResults = snapshotBuildings.map(building => resultsById[building.id]);
      const result = resultsById[targetBuilding.id];

      setDaylightResultsByBuildingId((prev) => ({ ...prev, ...resultsById }));
      showDaylightAnalysis({ ...daylightResultsByBuildingId, ...resultsById }, 'df');

      {
        writeRunNode({
          metrics: {
            spatialDaylightAutonomy:
              stampedResults.reduce((total, current) => total + current.sda, 0) / stampedResults.length
          },
          daylightRun: {
            status: 'complete',
            sensorCount: stampedResults.reduce((total, current) => total + current.sensorCount, 0),
            meanDF: stampedResults.reduce((total, current) => total + current.meanDF, 0) / stampedResults.length,
            updatedAt: result.completedAt || new Date().toISOString(),
            // This run's own settings, for snapshots.
            settings: {
              ...(result.quality ? { quality: result.quality } : {}),
              ...(result.sensorGrid ? { sensorGrid: { ...result.sensorGrid } } : {}),
              ...(result.daLux !== undefined ? { daLux: result.daLux } : {}),
              ...(result.sdaTargetPct !== undefined ? { sdaTargetPct: result.sdaTargetPct } : {}),
            },
          },
          daylightResultsByBuildingId: resultsById
        });
      }

      setSimulationProgress(previous => previous ? { ...previous, daylight: { status: 'complete', message: 'Daylight results are ready.', durationMs: performance.now() - daylightStartedAt } } : previous);

      return result;
    } catch (error) {
      // One building's study failed (or the run was cancelled): stop the other buildings'
      // studies too, since the run as a whole has failed and their results would be discarded.
      run.daylight.abort();
      const message = error instanceof Error ? error.message : 'Unknown daylight simulation error';
      setSimulationProgress(previous => previous ? { ...previous, daylight: { status: 'failed', message } } : previous);

      // A rerun that didn't complete leaves the option as it was (the progress card shows the failure); a new option shows it.
      writeRunNode({ daylightRun: rerunNode ? (earlierDaylightRun ?? { status: 'idle' }) : { status: 'failed', error: message, updatedAt: new Date().toISOString() } });

      daylightVisualizationService.clear(scene);
      setSceneAppearanceMode({ kind: 'normal' });
      setDaylightLegend(null);

      throw error;
    }
  }, [scene, buildings, daylightResultsByBuildingId, setSceneAppearanceMode, showDaylightAnalysis, getContextModel]);

  const handleSaveConfigurationConfirm = async (name: string, includeContextShade: boolean) => {
    // The building the run dialog named; read now, as a click during the engine check below could change the selection.
    const selectedIdWhenConfirmed = selectedBuildingRef.current?.id;
    // A new run (a run still going is aborted). Run studies is unavailable from here until this run ends.
    const run = runTracker.startRun();
    setIsSaveAndRunInProgress(true);
    /** This run is over: re-enable Run studies, unless a newer run has taken over in the meantime. */
    const endRun = () => {
      if (runTracker.finishRun(run)) setIsSaveAndRunInProgress(false);
    };

    // Check the engine before the run's node is created, so no failed node is left behind. Confirming the
    // name and Retry both start here. An earlier run's progress card is closed so the notice is visible.
    if (await daylightApiService.checkEngineStatus() === 'unavailable') {
      closeProgressCard();
      setEngineUnavailableNoticeKey(Date.now());
      endRun();
      return;
    }
    if (run.cancelled || !runTracker.isCurrentRun(run)) {
      endRun();
      return;
    }
    setEngineUnavailableNoticeKey(null);

    const runSnapshot = captureSnapshot();
    // No changes on the current option: its studies run again in place (#125); with changes, or the other setting for the
    // context's shade (#180), the run makes a new option.
    const optionToRerun = designExplorationService.getCurrentNode();
    const rerunNodeId = optionToRerun && (!optionHasRun(optionToRerun)
      || (!modelDiffers(runSnapshot, optionToRerun.buildings) && (optionToRerun.contextShade ?? true) === includeContextShade))
      ? optionToRerun.id : undefined;
    const targetBuilding = studiedBuilding(runSnapshot, selectedIdWhenConfirmed);
    if (!targetBuilding) {
      endRun();
      throw new Error('At least one building is required to run daylight analysis.');
    }

    lastRunRef.current = { name, includeContextShade };
    setSimulationProgress({
      daylight: { status: 'preparing', message: 'Preparing geometry…' },
      energy: { status: 'preparing', message: 'Validating EPSM constructions…' },
    });

    const epsmOpts = await getEPSMConstructionOptions().catch(() => null);
    // Cancelled (or replaced by a newer run) while preparing: nothing has been sent or saved yet, so just stop.
    if (run.cancelled || !runTracker.isCurrentRun(run)) {
      endRun();
      return;
    }

    energyAbortControllerRef.current?.abort();
    const energyAbortController = run.energy;
    energyAbortControllerRef.current = energyAbortController;

    const daylightPromise = runDaylightSimulation(targetBuilding, name, run, runSnapshot, { rerunNodeId, includeContextShade });
    // The run's node says its energy study is on its way, and for which building; otherwise the design history offers Run on
    // the node, which would abort this study. runDaylightSimulation creates the node before its first await.
    const runNodeId = designExplorationService.getCurrentNode()?.id;
    // A rerun that doesn't complete puts the option's earlier energy record back.
    const earlierEnergyRun = rerunNodeId ? settledRecord(designExplorationService.getCurrentNode()?.energyRun) : undefined;
    const runGeneration = designExplorationService.graphGeneration;
    const runNodeIsOpen = () => Boolean(runNodeId) && designExplorationService.graphGeneration === runGeneration;
    const energyStage = `Simulating ${targetBuilding.name || 'the building'}`;
    if (runNodeId) designExplorationService.updateNode(runNodeId, { energyRun: { status: 'queued', buildingId: targetBuilding.id, stage: energyStage } });
    // Saved as the run starts, so the design is kept even if the tab closes before the run ends (#56).
    saveProject();
    const energyPromise = (async () => {
      setSimulationProgress(previous => previous ? { ...previous, energy: { status: 'queued', message: 'Sending energy study…' } } : previous);
      // How long the energy study takes, shown in the progress panel once complete (#219).
      const energyStartedAt = performance.now();
      return simulationCoordinator.runEnergyStudy({
        building: targetBuilding,
        buildings: runSnapshot,
        epsm: epsmOpts,
        signal: energyAbortController.signal,
        callbacks: {
          onStatusUpdate: () => setSimulationProgress(previous => previous ? { ...previous, energy: { status: 'running', message: 'Running energy… this can take a minute.' } } : previous),
          onComplete: () => setSimulationProgress(previous => previous ? { ...previous, energy: { status: 'complete', message: 'Energy results are ready.', durationMs: performance.now() - energyStartedAt } } : previous),
          onError: error => setSimulationProgress(previous => previous ? { ...previous, energy: { status: 'failed', message: error.message } } : previous),
        },
      });
    })().catch(error => {
      const message = error instanceof Error ? error.message : 'Energy simulation failed.';
      setSimulationProgress(previous => previous ? { ...previous, energy: { status: 'failed', message } } : previous);
      throw error;
    });

    const [, energySettled] = await Promise.allSettled([daylightPromise, energyPromise]);
    endRun();
    // Aborted by whatever took over (reinstating another configuration, or an energy rerun in the design graph):
    // the current node is no longer this run's, so leave it alone, whether energy failed or had already finished (#28).
    if (energyAbortController.signal.aborted) {
      // A cancelled run leaves no study "on its way" behind, unless an energy rerun has taken the node over.
      const runNode = designExplorationService.getGraph().nodes.find(node => node.id === runNodeId);
      if (runNodeId && runNodeIsOpen() && runNode?.energyRun?.status === 'queued' && runNode.energyRun.stage === energyStage) {
        designExplorationService.updateNode(runNodeId, { energyRun: wholeEnergyRecord(earlierEnergyRun ?? { status: 'idle' }) });
      }
      saveProject();
      return;
    }
    const node = runNodeIsOpen() ? designExplorationService.getGraph().nodes.find(n => n.id === runNodeId) : undefined;
    if (node && energySettled.status === 'fulfilled') {
      const { result: energyResult, constructions } = energySettled.value;
      const { gwp, breakdown } = epsmOpts ? embodiedCarbonOfBuilding(epsmOpts, targetBuilding, constructions) : { gwp: undefined, breakdown: null };
      designExplorationService.updateNode(node.id, {
        energyRun: {
          status: 'complete', buildingId: targetBuilding.id, stage: undefined, inputFingerprint: createEnergyInputFingerprint(targetBuilding, runSnapshot),
          monthlyHeatBalance: energyResult.monthly_heat_balance ?? undefined,
        },
        metrics: {
          heatingDemand: energyResult.heating_demand_kwh_m2,
          coolingDemand: energyResult.cooling_demand_kwh_m2,
          totalEnergy: energyResult.total_energy_kwh_m2,
          // Without any GWP, this replaces the scene's value the option started with.
          ...(breakdown ? { globalWarmingPotential: gwp, embodiedCarbonBreakdown: breakdown } : {}),
        },
      });
    } else if (node && energySettled.status === 'rejected') {
      designExplorationService.updateNode(node.id, {
        // A rerun that failed leaves the option's earlier record (the progress card shows the failure).
        energyRun: rerunNodeId
          ? wholeEnergyRecord(earlierEnergyRun ?? { status: 'idle' })
          : { status: 'failed', buildingId: targetBuilding.id, stage: undefined, error: energySettled.reason instanceof Error ? energySettled.reason.message : 'Energy simulation failed.' },
      });
    }
    // Saved again as the run ends, with how its studies went (#56).
    saveProject();
  };

  /** The progress card's ✕: while a study is on its way it cancels the run (both requests); afterwards it only closes the card. */
  const handleDismissProgress = () => {
    // A run in progress also covers a Retry still checking the engine, while the card shows the earlier run.
    const runInProgress = isSaveAndRunInProgress
      || (simulationProgress !== null && isSimulationInProgress(simulationProgress.daylight, simulationProgress.energy));
    if (runInProgress) {
      // The daylight study fails with "Daylight run cancelled" (also on its design node); the energy study is dropped.
      runTracker.cancelCurrentRun();
    }
    closeProgressCard();
  };

  const handleOpenDesignGraph = () => {
    setShowDesignGraphDialog(true);
  };

  /**
   * Make `optionId` the current option, showing the option itself or its draft (if it has none, the option). The
   * changes on the previous option are kept as its draft.
   */
  const switchCurrentOption = (optionId: string, show: 'option' | 'draft' = 'option') => {
    runTracker.cancelCurrentRun();
    energyAbortControllerRef.current?.abort();

    // The draft is taken out first, so opening the draft of the option you're on swaps it with your changes.
    const draft = show === 'draft' ? designExplorationService.takeDraft(optionId) : null;
    // The run just cancelled has nothing left to retry here: its card would offer Retry on this option.
    closeProgressCard();
    const previousOptionName = designExplorationService.getCurrentNode()?.name;
    const draftOutcome = designExplorationService.leaveBranch(captureSnapshot());
    // Say what happened to the changes, so a replaced draft never disappears silently.
    if (draftOutcome.kept && previousOptionName) {
      setDraftNotice({ key: Date.now(), message: draftOutcome.replaced
        ? `Your changes to “${previousOptionName}” replaced its earlier draft.`
        : `Your changes to “${previousOptionName}” are kept as a draft.` });
    }
    const node = designExplorationService.reinstateConfiguration(optionId);

    editor.reset();
    analysisCacheRef.current.clear();
    // Reset transient UI/editing state so reinstatement is deterministic.
    stopDrawing();
    clearAllDrawingElements();
    buildingEdit.discard();
    hideBuildingTooltip();

    setSceneAppearanceMode({ kind: 'normal' });
    if (scene) daylightVisualizationService.clear(scene);
    suspendedAnalysisModeRef.current = null;
    selectBuilding(null);
    setShowResultsExplorer(false);
    setActiveResultsBuildingId(null);
    setDaylightLegend(null);
    if (node && scene) {
      const restoredBuildings = replaceWorkspace(draft?.buildings ?? node.buildings);
      const restoredMeshes = restoredBuildings.map(building => building.mesh);
      if (restoredMeshes.length > 0) {
        fitShadowsToObjects(restoredMeshes);
        fitCameraToObjects(restoredMeshes, { duration: 650 });
      }

      const reinstatedResults = node.daylightResultsByBuildingId || {};
      setDaylightResultsByBuildingId(reinstatedResults);

      suspendedAnalysisModeRef.current = null;
      refreshHiddenDaylightAnalysis(reinstatedResults, 'df');
      setSceneAppearanceMode({ kind: 'normal' });

      console.log('Configuration reinstated:', node.name, `(${node.buildings.length} buildings)`);
    }
    setShowDesignGraphDialog(false);
  };

  /** Reinstate an option: the option itself, with the option you leave keeping its changes as a draft. */
  const handleReinstateConfiguration = (optionId: string) => switchCurrentOption(optionId);

  /** Open an option's draft: its changes become the scene again, and the option you leave keeps its changes as a draft. */
  const handleOpenDraft = (optionId: string) => switchCurrentOption(optionId, 'draft');

  /**
   * Discard an option's draft. A kept draft is just removed; the draft you're on is replaced by the option itself in
   * the scene (and a kept draft of the same option goes too, so it doesn't reappear).
   */
  const handleDiscardDraft = (optionId: string) => {
    if (optionId === liveDraftOf) {
      // The draft you're on: the scene goes back to the option's own buildings, as one undo step. You stay on the
      // option, so the undo history stays, and undo brings the draft back.
      const option = designExplorationService.getCurrentNode();
      if (option) {
        editor.replaceAll(option.buildings, 'Discard draft');
        setDraftNotice({ key: Date.now(), message: `Draft of “${option.name}” discarded. Ctrl+Z to undo.` });
      }
      return;
    }
    // A kept draft: discarded as an undo step of its own, so undo brings it back.
    const discarded = designExplorationService.takeDraft(optionId);
    if (discarded) {
      editor.recordStep('Discard draft', {
        undo: () => designExplorationService.restoreDraft(discarded),
        apply: () => { designExplorationService.discardDraft(optionId); },
      });
      const optionName = designExplorationService.getGraph().nodes.find(node => node.id === optionId)?.name ?? '';
      setDraftNotice({ key: Date.now(), message: `Draft of “${optionName}” discarded. Ctrl+Z to undo.` });
    }
  };

  /** The compared option's results for a building, unless it's the current option or no longer exists (#184). */
  const comparedResultsFor = (optionId: string | null, buildingId: string) => {
    const graph = designExplorationService.getGraph();
    const node = optionId && optionId !== graph.currentNodeId ? graph.nodes.find(each => each.id === optionId) : undefined;
    return node ? comparedResultsOf(node, buildingId) : undefined;
  };

  const handleSelectBuildingResult = (buildingId: string) => {
    const result = matchingDaylightResults[buildingId];
    if (!result || !scene) {
      return;
    }

    showDaylightAnalysis(daylightResultsByBuildingId, 'df');
    setActiveResultsBuildingId(buildingId);
  };

  const handleToggleDaylightVisibility = () => {
    if (!scene || !daylightLegend) return;
    if (daylightLegend.isVisible) {
      daylightVisualizationService.setVisible(scene, false);
      setSceneAppearanceMode({ kind: 'normal' });
      setDaylightLegend({ ...daylightLegend, isVisible: false });
      return;
    }
    showDaylightAnalysis(daylightResultsByBuildingId, daylightLegend.mode);
  };

  const handleSwitchCameraType = (type: CameraType) => editor.view(type === 'orthographic');

  const handleSetCameraView = (view: CameraView) => {
    if (view === 'top' || view === 'perspective') editor.view(view === 'top');
    else { editor.cancel(); setCameraView(view, { duration: 280 }); setCurrentCameraType('orthographic'); }
  };

  const handleFitView = React.useCallback(() => {
    const meshes = getBuildings().map(building => building.mesh);
    if (meshes.length > 0) {
      fitShadowsToObjects(meshes);
      fitCameraToObjects(meshes, { duration: 600 });
    }
  }, [fitCameraToObjects, fitShadowsToObjects, getBuildings]);

  // Handle sun position updates from SunController
  const handleSunPositionChange = React.useCallback((sunPosition: SunPosition) => {
    if (updateSunPosition) {
      updateSunPosition(sunPosition);
    }
  }, [updateSunPosition]);

  // Keyboard shortcuts
  useKeyboardShortcuts({
    onDrawBuilding: () => {
      if (activeTab !== 'model') return;
      if (!hasInteracted) setHasInteracted(true);
      selectBuilding(null);
      startDrawing();
    },
    onToggleGrid: () => {
      if (activeTab !== 'model') return;
      setShowGrid(!showGrid);
      toggleGrid();
    },
    onToggleSnap: () => {
      if (activeTab !== 'model') return;
      setSnapToGrid(!snapToGrid);
    },
    onToggleFPS: () => {
      if (activeTab !== 'model') return;
      toggleFPSCounter();
    },
    onShowConfig: () => {
      return;
    },
    onExport: () => {
      if (activeTab !== 'model') return;
      exportBuildings();
    },
    onClearAll: () => {}, // Geometry shortcuts belong to the interaction coordinator.
    onEscape: () => {},
    onUndoLastPoint: () => {},
    onSaveConfiguration: () => {
      if (activeTab !== 'model') return;
      handleSaveConfiguration();
    },
    onImportConfiguration: () => {
      if (activeTab !== 'model' || projectLoading) return;
      handleImportConfiguration();
    },
    onToggleSunController: () => {
      if (activeTab !== 'model') return;
      setShowSunController(!showSunController);
    },
    isDrawing: drawingState.isDrawing,
    // The scene waits for the saved project, so nothing is drawn that it would replace.
    isInitialized: isInitialized && !projectLoading
  });

  useEffect(() => {
    return () => {
      runTracker.cancelCurrentRun();
      if (scene) {
        daylightVisualizationService.clear(scene);
      }
      setSceneAppearanceMode({ kind: 'normal' });
    };
  }, [scene, setSceneAppearanceMode, runTracker]); // runTracker never changes (a ref's value)

  // The starting building, once the project lookup is done: when the app opens without a saved project, and after New project.
  useEffect(() => {
    if (isInitialized && scene && buildings.length === 0 && startingBuildingWanted && projectLookup !== 'pending') {
      console.log('Initializing app with the welcome building...');
      
      try {
        // Create building service for sample building
        const buildingService = new BuildingService(scene);
        
        // The welcome building: 12 m x 8 m, four storeys, at the centre; no description, which would go stale (#82).
        const sampleBuilding = addSampleBuilding(buildingService, windowService, {
          centerX: 0,
          centerZ: 0,
          width: 12,
          depth: 8,
          floors: 4,
          floorHeight: 3.5,
          color: DEFAULT_BUILDING_COLOR,
          name: 'Welcome Building',
          windowToWallRatio: 0.4
        });

        if (sampleBuilding) {
          // Add the building to the building manager
          const managedBuilding = addBuilding(
            sampleBuilding.mesh,
            sampleBuilding.points,
            {
              floors: sampleBuilding.floors,
              floorHeight: sampleBuilding.floorHeight,
              color: sampleBuilding.color ?? DEFAULT_BUILDING_COLOR,
              name: sampleBuilding.name,
              description: sampleBuilding.description,
              window_to_wall_ratio: sampleBuilding.window_to_wall_ratio,
              window_overhang: sampleBuilding.window_overhang,
              window_overhang_depth: sampleBuilding.window_overhang_depth,
              wall_construction: sampleBuilding.wall_construction,
              floor_construction: sampleBuilding.floor_construction,
              roof_construction: sampleBuilding.roof_construction,
              window_construction: sampleBuilding.window_construction,
              structural_system: sampleBuilding.structural_system,
              building_program: sampleBuilding.building_program,
              hvac_system: sampleBuilding.hvac_system,
              natural_ventilation: sampleBuilding.natural_ventilation
            }
          );

          if (managedBuilding) {
            console.log('✅ Sample room building added successfully:', managedBuilding.id);
            
            setStartingBuildingWanted(false);

            designExplorationService.updateNodeSnapshot('baseline', {
              buildings: [managedBuilding],
              daylightRun: { status: 'idle' },
              energyRun: { status: 'idle' },
              daylightResultsByBuildingId: {},
            });
            fitShadowsToObjects([managedBuilding.mesh]);
            fitCameraToObjects([managedBuilding.mesh], { duration: 650 });
          } else {
            console.error('❌ Failed to add sample building to building manager');
          }
        } else {
          console.error('❌ Failed to create sample building');
        }
      } catch (error) {
        console.error('❌ Error creating sample building:', error);
      }
    }
  }, [isInitialized, scene, buildings.length, windowService, addBuilding, startingBuildingWanted, projectLookup, fitCameraToObjects, fitShadowsToObjects]);

  // Define tabs
  const tabs = [
    { 
      id: 'weather', 
      label: 'Weather & Location',
      icon: '🌤️'
    },
    { 
      id: 'model', 
      label: 'Model',
      icon: '🏗️'
    }
  ];

  const handleTabChange = (tabId: string) => {
    setActiveTab(tabId as 'weather' | 'model');
    
    // When switching to model tab, ensure the Three.js canvas is properly sized and visible
    if (tabId === 'model' && containerRef.current) {
      // Force a resize event to ensure the renderer matches the container size
      setTimeout(() => {
        window.dispatchEvent(new Event('resize'));
        // Also ensure the canvas is properly visible
        const canvas = containerRef.current?.querySelector('canvas');
        if (canvas) {
          canvas.style.display = 'block';
        }
        
        // Debug: Check if buildings are still in the scene
        if (scene && buildings.length > 0) {
          console.log('Tab switch to model - Buildings status:', {
            buildingsCount: buildings.length,
            sceneChildren: scene.children.length,
            buildingIds: buildings.map(b => b.id)
          });
          
          // Ensure buildings are still visible in the scene
          buildings.forEach(building => {
            if (building.mesh.parent !== scene) {
              console.warn('Building mesh not in scene, re-adding:', building.id);
              scene.add(building.mesh);
              if (building.footprintOutline) scene.add(building.footprintOutline);
              if (building.floorLines) scene.add(building.floorLines);
            }
          });
        }
      }, 100);
    }
  };

  return (
    <div data-editing={Boolean(buildingEdit.draft)} data-drawing={drawingState.isDrawing} className="model-workspace relative flex h-screen w-full flex-col bg-[#F4F6F8] text-slate-800">
      {/* Tab Navigation */}
      <Tabs 
        tabs={tabs} 
        activeTab={activeTab} 
        onTabChange={handleTabChange}
        trailing={<AppVersionBadge />}
      />
      
      <TabContent className="relative">
        {/* Three.js Container - Always mounted but conditionally visible */}
        <div 
          ref={containerRef} 
          className={`w-full h-full ${activeTab === 'model' ? 'visible' : 'invisible'}`}
          style={{
            position: activeTab === 'model' ? 'relative' : 'absolute',
            zIndex: activeTab === 'model' ? 1 : -1,
            pointerEvents: activeTab === 'model' ? 'auto' : 'none'
          }}
        />
        
        {/* Weather Tab Content */}
        {activeTab === 'weather' && (
          <div className="absolute inset-0 z-10 overflow-y-auto">
            <WeatherAndLocationTab />
          </div>
        )}
        
        {/* Model Tab UI Elements - Only shown when model tab is active */}
        {activeTab === 'model' && (
          <>
            {/* Left Toolbar */}
            <LeftToolbar
              isDrawing={drawingState.isDrawing}
              isInitialized={isInitialized && !projectLoading}
              hasBuildings={buildings.length > 0}
              hasSelection={Boolean(buildingEdit.draft)}
              onStartDrawing={handleStartDrawing}
              onExport={exportBuildings}
              onNewProject={handleNewProject}
              newProjectDisabled={projectLookup !== 'done'}
              onOpenSnapshot={() => setShowOpenSnapshotDialog(true)}
              onDownloadSnapshot={handleDownloadSnapshot}
              onClearAll={editor.remove}
              onSaveConfiguration={handleSaveConfiguration}
              isRunning={isSaveAndRunInProgress}
              runBlockedReason={runBlockedReason}
              onImportConfiguration={handleImportConfiguration}
              onToggleSunController={() => setShowSunController(!showSunController)}
              contextHidden={contextHidden}
              onToggleContext={() => setContextHidden(!contextHidden)}
              onOpenDevPresets={import.meta.env.DEV ? () => setShowDevPresets(open => !open) : undefined}
            />
            {DevPresetMenu && showDevPresets && (
              <React.Suspense fallback={null}>
                <DevPresetMenu error={devPresetError} onClose={() => { setShowDevPresets(false); setDevPresetError(null); }} onPickSnapshot={preset => {
                  try {
                    handleOpenSnapshot(preset.snapshot);
                    setShowDevPresets(false); setDevPresetError(null);
                  } catch (error) {
                    setDevPresetError(`Couldn't open "${preset.name}": ${error instanceof Error ? error.message : String(error)}`);
                  }
                }} onPick={preset => {
                  try {
                    handleImportConfigConfirm(preset);
                    setShowDevPresets(false); setDevPresetError(null);
                  } catch (error) {
                    setDevPresetError(`Couldn't load "${preset.name}": ${error instanceof Error ? error.message : String(error)}`);
                  }
                }} />
              </React.Suspense>
            )}

            {/* Bottom Toolbar */}
            <BottomToolbar
              showGrid={showGrid}
              snapToGrid={snapToGrid}
              showFPS={showFPS}
              buildingStats={buildingStats}
              currentCameraType={currentCameraType}
              onToggleGrid={handleToggleGrid}
              onToggleSnap={() => setSnapToGrid(!snapToGrid)}
              onToggleFPS={toggleFPSCounter}
              onSwitchCameraType={handleSwitchCameraType}
              onSetCameraView={handleSetCameraView}
              onFitView={handleFitView}
              onOpenDesignGraph={handleOpenDesignGraph}
            />

            <WorkspaceControls editor={editor} draft={buildingEdit.draft} grid={snapToGrid} onToggleGridSnap={() => setSnapToGrid(!snapToGrid)} />

            {/* Sun Controller */}
            <SunController
              isOpen={showSunController}
              onToggle={() => setShowSunController(!showSunController)}
              onSunPositionChange={handleSunPositionChange}
            />

            {/* Building Edit Panel */}
            {buildingEdit.draft && buildingEdit.baseDraft && (
              <BuildingEditPanel
                key={buildingEdit.buildingId}
                draft={buildingEdit.draft}
                baseDraft={buildingEdit.baseDraft}
                editor={editor}
                hasResults={Boolean(buildingEdit.buildingId && matchingDaylightResults[buildingEdit.buildingId])}
                resultsChangedSince={resultsChangedSinceRun(designExplorationService.getCurrentNode(), buildingEdit.buildingId, matchingDaylightResults)}
                draftOf={liveDraftOf && currentOption ? currentOption.name : undefined}
                ranBeforeSnapshotAt={(() => { const earlier = runBeforeSnapshot(designExplorationService.getCurrentNode()); return earlier ? formatRunTime(earlier.ranAt) : undefined; })()}
                onViewResults={() => {
                  editor.commitProperty();
                  const id = buildingEdit.buildingId;
                  const validResults = retainValidDaylightResults(daylightResultsByBuildingId, getBuildings(), designExplorationService.getCurrentNode()?.contextShade);
                  if (!id || !validResults[id]) return;
                  showDaylightAnalysis(validResults, 'df');
                  setActiveResultsBuildingId(id);
                  setShowResultsExplorer(true);
                }}
                customConstructions={customConstructions}
                onAddCustomConstruction={(element, construction) => {
                  editor.changeBuildings(
                    models => models.map(model => model.id === buildingEdit.buildingId ? { ...model, [`${element}_construction`]: construction } : model),
                    'New construction', constructionListChange(withConstruction(customConstructions, element, construction)));
                  saveProject();
                }}
                onEditCustomConstruction={(element, current, edited) => {
                  if (isSameConstruction(current, edited)) return;
                  editor.changeBuildings(models => replaceCustomConstruction(models, element, current, edited),
                    'Edit construction', constructionListChange(withConstruction(customConstructions, element, edited, current)));
                  saveProject();
                }}
                onDeleteCustomConstruction={(element, construction) => {
                  editor.changeBuildings(models => replaceCustomConstruction(models, element, construction, DEFAULT_CONSTRUCTIONS[element]),
                    'Delete construction', constructionListChange(withoutConstruction(customConstructions, element, construction)));
                  saveProject();
                }}
                countBuildingsUsing={(element, construction) => buildings.filter(building => usesConstruction(building, element, construction)).length}
                onChange={draft => {
                  const active = document.activeElement;
                  const buffered = active instanceof HTMLTextAreaElement || (active instanceof HTMLInputElement && ['text', 'range', 'number'].includes(active.type));
                  editor.changeProperty(draft, !buffered);
                }}
                onReset={buildingEdit.reset}
                onCommit={editor.commitProperty}
                onCancel={() => editor.select(null)}
              />
            )}

            {daylightLegend && <DaylightLegend {...daylightLegend} onToggle={handleToggleDaylightVisibility} />}

            {/* Hidden while the editing status strip shows (drawing, or reshaping, moving or rotating a building), which sits in its place. */}
            {!drawingState.isDrawing && !(buildingEdit.draft && editor.state.tool !== 'select') && <DesignGraphOverviewCard onOpenGraph={handleOpenDesignGraph} liveDraftOf={liveDraftOf} />}

            {/* The notice column, top right of the view (left of the building panel while it's open): the run's progress,
                the engine notice and draft notices stack here instead of covering each other. Below dialogs; the design
                history shows the latest draft notice in its own footer. */}
            {(simulationProgress || engineUnavailableNoticeKey !== null || draftNotice || projectLoading || projectNotice) && (
              <div className="model-notice-column absolute z-40 flex w-[296px] flex-col gap-2">
                {projectLoading && <LoadingProjectNotice />}
                {simulationProgress && <SimulationProgressCard daylight={simulationProgress.daylight} energy={simulationProgress.energy} projectSave={simulationProgress.projectSave} fading={progressFading} onDismiss={handleDismissProgress} onRetry={runBlockedReason ? undefined : () => void handleSaveConfigurationConfirm(lastRunRef.current.name, lastRunRef.current.includeContextShade)} />}
                {engineUnavailableNoticeKey !== null && !simulationProgress && <EngineUnavailableNotice key={engineUnavailableNoticeKey} onDismiss={() => setEngineUnavailableNoticeKey(null)} />}
                {draftNotice && <DraftNotice key={draftNotice.key} message={draftNotice.message} onDismiss={() => setDraftNotice(null)} />}
                {projectNotice && <ProjectNotice key={projectNotice.key} tone={projectNotice.tone} message={projectNotice.message} onDismiss={() => setProjectNotice(null)} />}
              </div>
            )}

          </>
        )}
      </TabContent>
      
      {/* Global Overlays and Dialogs */}
      {/* Loading Overlay */}
      {isInitializing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-100/70 backdrop-blur-sm">
          <div className="rounded-lg border border-slate-200 bg-white px-6 py-5 text-center shadow-xl">
            <Loader2 className="mx-auto mb-3 h-7 w-7 animate-spin text-blue-600" />
            <h3 className="text-[13px] font-semibold text-slate-900">Initializing 3D scene</h3>
            <p className="mt-1 text-[11px] text-slate-500">Setting up the WebGL renderer…</p>
          </div>
        </div>
      )}

      {/* Error Overlay */}
      {initializationError && !isInitializing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-100/70 backdrop-blur-sm">
          <div className="max-w-sm rounded-lg border border-rose-200 bg-white p-6 text-center shadow-xl">
            <AlertTriangle className="mx-auto mb-3 h-7 w-7 text-rose-600" />
            <h3 className="text-[13px] font-semibold text-slate-900">Scene initialization failed</h3>
            <p className="mb-5 mt-2 text-[11px] leading-5 text-slate-600">{initializationError}</p>
            <button
              onClick={retryInitialization}
              className="h-8 w-full rounded-md bg-rose-600 px-4 text-[11px] font-semibold text-white hover:bg-rose-700"
            >
              Retry Initialization
            </button>
          </div>
        </div>
      )}

      {/* Save Configuration Dialog */}
      <SaveConfigurationDialog
        isOpen={showSaveConfigDialog}
        onClose={() => setShowSaveConfigDialog(false)}
        onSave={handleSaveConfigurationConfirm}
        rerunOf={!liveDraftOf && currentOption ? { name: currentOption.name, ran: lastSimulated(currentOption),
          ranWithContextShade: optionHasRun(currentOption) ? currentOption.contextShade ?? true : undefined } : undefined}
        studiedBuildingName={buildingForRunDialog && (buildingForRunDialog.name || 'Untitled building')}
        contextShade={currentOption?.contextShade}
        contextHidden={contextHidden}
        defaultName={showSaveConfigDialog ? nextDesignName(designExplorationService.getGraph().nodes.map(node => node.name)) : ''}
      />

      {/* Import Configuration Dialog */}
      <ImportConfigDialog
        isOpen={showImportConfigDialog}
        onClose={() => setShowImportConfigDialog(false)}
        onImport={config => handleImportConfigConfirm(config, { label: 'Import geometry' })}
      />
      {snapshotProblem && (
        <div role="alert" className="fixed bottom-16 left-1/2 z-50 flex max-w-lg -translate-x-1/2 items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-[12px] text-rose-800 shadow-lg">
          <span>{snapshotProblem}</span>
          <button type="button" aria-label="Close" onClick={() => setSnapshotProblem(null)} className="rounded px-1 text-rose-700 hover:bg-rose-100">✕</button>
        </div>
      )}
      <ImportConfigDialog
        isOpen={showOpenSnapshotDialog}
        onClose={() => setShowOpenSnapshotDialog(false)}
        onImport={handleOpenSnapshot}
        title="Open snapshot"
        formats={['A heath.js snapshot (.heath.json), made with Download snapshot']}
      />

      {/* Design history */}
      <DesignGraphDialog
        isOpen={showDesignGraphDialog}
        onClose={() => setShowDesignGraphDialog(false)}
        onReinstateConfiguration={handleReinstateConfiguration}
        onOpenDraft={handleOpenDraft}
        onDiscardDraft={handleDiscardDraft}
        liveDraftOf={liveDraftOf}
        // The newest of the draft and project notices (their keys are when they were shown): the dialog covers the column.
        notice={(projectNotice && (!draftNotice || projectNotice.key > draftNotice.key) ? projectNotice : draftNotice)?.message}
        energySimAvailable={true}
        runBlockedReason={runBlockedReason}
        onRunEnergySimulation={async (nodeId) => {
          const node = designExplorationService.getGraph().nodes.find(n => n.id === nodeId);
          if (!node || node.buildings.length === 0) return;
          const rerunGeneration = designExplorationService.graphGeneration;
          /** Update the rerun's node, unless its history was replaced in the meantime. */
          const writeRerunNode = (updates: Parameters<typeof designExplorationService.updateNode>[1]) => {
            if (designExplorationService.graphGeneration === rerunGeneration) designExplorationService.updateNode(nodeId, updates);
          };
          // Rerun the building the node's energy study simulated; older nodes without an id fall back to the first building.
          // An option opened from a snapshot names its building in its earlier run.
          const simulatedId = simulatedBuildingIdOf(node);
          const building = node.buildings.find(b => b.id === simulatedId) ?? node.buildings[0];
          if (await daylightApiService.checkEngineStatus() === 'unavailable') {
            writeRerunNode({ energyRun: { status: 'failed', buildingId: building.id, error: SIMULATIONS_UNAVAILABLE_MESSAGE } });
            return;
          }

          const epsmOpts = await getEPSMConstructionOptions().catch(() => null);
          if (designExplorationService.graphGeneration !== rerunGeneration) return;

          energyAbortControllerRef.current?.abort();
          // Kept locally: the ref is replaced when another run starts, and the catch below needs this run's signal.
          const rerunAbortController = new AbortController();
          energyAbortControllerRef.current = rerunAbortController;

          writeRerunNode({
            energyRun: { status: 'queued', buildingId: building.id, stage: 'Sending…' }
          });
          saveProject();

          try {
            // The same energy flow as Save and run: the coordinator resolves the EPSM constructions and runs the study.
            const { result, constructions } = await simulationCoordinator.runEnergyStudy({
              building,
              buildings: node.buildings,
              epsm: epsmOpts,
              signal: rerunAbortController.signal,
              callbacks: {
                onStatusUpdate: () => writeRerunNode({
                  energyRun: { status: 'running', buildingId: building.id, stage: 'Running energy… this can take a minute' }
                }),
              },
            });
            const { gwp, breakdown } = epsmOpts ? embodiedCarbonOfBuilding(epsmOpts, building, constructions) : { gwp: undefined, breakdown: null };
            writeRerunNode({
              energyRun: {
                status: 'complete',
                buildingId: building.id,
                inputFingerprint: createEnergyInputFingerprint(building, node.buildings),
                monthlyHeatBalance: result.monthly_heat_balance ?? undefined,
              },
              metrics: {
                heatingDemand: result.heating_demand_kwh_m2,
                coolingDemand: result.cooling_demand_kwh_m2,
                totalEnergy:   result.total_energy_kwh_m2,
                // Without any GWP, this replaces the scene's value the option started with.
                ...(breakdown ? { globalWarmingPotential: gwp, embodiedCarbonBreakdown: breakdown } : {}),
              }
            });
          } catch (err) {
            writeRerunNode({
              energyRun: energyRunAfterRerunError(err, rerunAbortController.signal.aborted)
            });
          }
          saveProject();
        }}
      />

      {activeResultsBuildingId && matchingDaylightResults[activeResultsBuildingId] && (
        <ResultsExplorerDialog
          isOpen={showResultsExplorer}
          onClose={() => setShowResultsExplorer(false)}
          buildingName={buildings.find((building) => building.id === activeResultsBuildingId)?.name || 'Selected Building'}
          result={matchingDaylightResults[activeResultsBuildingId]}
          energyResults={energyResultsForBuilding(designExplorationService.getCurrentNode(), buildings, activeResultsBuildingId)}
          availableResults={buildings
            .filter((building) => Boolean(matchingDaylightResults[building.id]))
            .map((building) => ({ id: building.id, name: building.name || 'Untitled Building' }))}
          selectedBuildingId={activeResultsBuildingId}
          onSelectBuildingResult={handleSelectBuildingResult}
          // Worked out only while the dialog is open: it checks every option's results.
          comparisonOptions={showResultsExplorer ? comparisonOptions(designExplorationService.getGraph().nodes, designExplorationService.getGraph().currentNodeId, activeResultsBuildingId) : undefined}
          comparedOptionId={comparedOptionId}
          onSelectComparedOption={setComparedOptionId}
          compared={showResultsExplorer ? comparedResultsFor(comparedOptionId, activeResultsBuildingId) : undefined}
          currentOptionName={designExplorationService.getCurrentNode()?.name}
          onApplyVisualization={(_, mode) => {
            if (!scene) {
              return;
            }
            // Always render all saved results for the given mode so the dialog
            // switching mode/building cannot accidentally replace the combined overlay
            // with a single building's points.
            showDaylightAnalysis(daylightResultsByBuildingId, mode);
          }}
        />
      )}
    </div>
  );
};
