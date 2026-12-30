// Drafts in the design history: a branch's changes that haven't run yet. The branch you're on keeps its draft in the
// scene; the other branches' drafts are kept here, at most one per option (#125).
import type { BuildingModel } from '../types/building';
import type { DesignDraft, DesignNode } from '../types/designExploration';
import { cloneBuildingModels } from '../utils/buildingModel';
import { modelDiffers } from './SessionSnapshot';

/**
 * Whether an option has run, so its changes go into a draft rather than into the option itself: a study completed,
 * queued or running, or a run record from the snapshot it was opened from. An option that never ran, or whose run
 * failed, has no results to protect, so it's edited directly (#125).
 */
export const optionHasRun = (option: Pick<DesignNode, 'daylightRun' | 'energyRun' | 'previousRun'> & Partial<Pick<DesignNode, 'daylightResultsByBuildingId' | 'metrics'>>): boolean => {
  const ran = (status?: string) => status === 'complete' || status === 'queued' || status === 'running';
  return ran(option.daylightRun?.status) || ran(option.energyRun?.status)
    || option.previousRun?.daylight?.status === 'complete' || option.previousRun?.energy?.status === 'complete'
    // Results it still has count too, e.g. after a rerun that was cancelled; daylight results only while its daylight
    // run hasn't failed, since a new option starts with its parent's results copied in.
    || (option.daylightRun?.status !== 'failed' && Object.keys(option.daylightResultsByBuildingId ?? {}).length > 0)
    || option.metrics?.totalEnergy !== undefined;
};

/**
 * Whether running `scene` with this shade setting runs the option again; otherwise the run makes a new option. An
 * option that hasn't run always runs itself. One that has only runs again without changes and with the same setting
 * (#125, #180).
 */
export const runsAgainInPlace = (
  option: Parameters<typeof optionHasRun>[0] & Pick<DesignNode, 'buildings' | 'contextShade'>, scene: readonly BuildingModel[], includeContextShade: boolean,
): boolean =>
  !optionHasRun(option) || (!modelDiffers(scene, option.buildings) && (option.contextShade ?? true) === includeContextShade);

/**
 * The drafts after leaving an option's branch with `scene` on it: if the scene differs from the option's buildings,
 * it becomes the option's draft, replacing an earlier one (`replaced` says so); otherwise nothing changes.
 */
export const keepDraft = (
  drafts: readonly DesignDraft[], option: { id: string; buildings: readonly BuildingModel[] }, scene: readonly BuildingModel[], now = new Date(),
): { drafts: DesignDraft[]; kept: boolean; replaced: boolean } => {
  if (!modelDiffers(scene, option.buildings)) return { drafts: [...drafts], kept: false, replaced: false };
  const others = drafts.filter(draft => draft.optionId !== option.id);
  return {
    drafts: [...others, { optionId: option.id, buildings: cloneBuildingModels(scene), updatedAt: now }],
    kept: true,
    replaced: others.length < drafts.length,
  };
};

/** The drafts without the option's draft, and that draft (to open it: it becomes the scene again). */
export const takeDraft = (drafts: readonly DesignDraft[], optionId: string): { drafts: DesignDraft[]; draft?: DesignDraft } => ({
  drafts: drafts.filter(draft => draft.optionId !== optionId),
  draft: drafts.find(draft => draft.optionId === optionId),
});
