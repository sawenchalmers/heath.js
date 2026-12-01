// Drafts in the design history: a branch's changes that haven't run yet. The branch you're on keeps its draft in the
// scene; the other branches' drafts are kept here, at most one per option (#125).
import type { BuildingModel } from '../types/building';
import type { DesignDraft } from '../types/designExploration';
import { cloneBuildingModels } from '../utils/buildingModel';
import { modelDiffers } from './SessionSnapshot';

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
