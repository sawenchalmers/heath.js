import { describe, expect, it } from 'vitest';
import { keepDraft, takeDraft } from '../designDrafts';
import { DesignExplorationService } from '../DesignExplorationService';
import { modelDiffers } from '../SessionSnapshot';
import type { BuildingModel } from '../../types/building';
import { cloneBuildingModel } from '../../utils/buildingModel';
import { DEFAULT_BUILDING_COLOR } from '../../types/building';
import { ensureCounterClockwise } from '../../utils/geometry';

/** A 10 × 8 m building with the given floors (and, optionally, another name or a camera-irrelevant creation time). */
const building = (floors: number, extra: Partial<BuildingModel> = {}): BuildingModel => cloneBuildingModel({
  id: 'a', name: 'Block A', floors, floorHeight: 3.5, createdAt: new Date('2026-12-01'),
  points: [{ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, { x: 10, y: 0, z: 8 }, { x: 0, y: 0, z: 8 }],
  window_to_wall_ratio: 0.4, ...extra,
} as BuildingModel);

describe('modelDiffers', () => {
  it('counts outlines, floors, settings and names, but not what a snapshot does not store', () => {
    expect(modelDiffers([building(3)], [building(3)])).toBe(false);
    expect(modelDiffers([building(3)], [building(3, { createdAt: new Date('2027-01-01') })])).toBe(false);
    expect(modelDiffers([building(3)], [building(4)])).toBe(true);
    expect(modelDiffers([building(3)], [building(3, { name: 'Block B' })])).toBe(true);
    expect(modelDiffers([building(3)], [building(3, { window_to_wall_ratio: 0.6 })])).toBe(true);
    expect(modelDiffers([building(3)], [])).toBe(true);
  });

  it('does not count what the scene fills in and tidies when it loads a building', () => {
    // As from a file or a preset: no colour, no description, no overhang settings, the outline clockwise.
    const asFromAFile = building(3, { color: undefined, description: undefined, window_overhang: undefined, window_overhang_depth: undefined,
      points: [...building(3).points].reverse() });
    // As the scene keeps it: the default colour, an empty description, no overhang, the outline counter-clockwise.
    const asInTheScene = building(3, { color: DEFAULT_BUILDING_COLOR, description: '', window_overhang: false, window_overhang_depth: 0,
      points: ensureCounterClockwise(asFromAFile.points) });
    expect(modelDiffers([asFromAFile], [asInTheScene])).toBe(false);
    expect(modelDiffers([asFromAFile], [{ ...asInTheScene, color: 0x112233 }])).toBe(true);
    expect(modelDiffers([asFromAFile], [{ ...asInTheScene, window_overhang: true }])).toBe(true);
  });
});

describe('keepDraft and takeDraft', () => {
  const option = { id: 'opt', buildings: [building(3)] };

  it('keeps the scene as the option\'s draft only when it differs from the option', () => {
    expect(keepDraft([], option, [building(3)])).toMatchObject({ drafts: [], kept: false, replaced: false });
    const { drafts, kept, replaced } = keepDraft([], option, [building(5)], new Date('2026-12-01T10:00:00Z'));
    expect({ kept, replaced }).toEqual({ kept: true, replaced: false });
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({ optionId: 'opt', updatedAt: new Date('2026-12-01T10:00:00Z') });
    expect(drafts[0].buildings[0].floors).toBe(5);
  });

  it('keeps one draft per option, saying when an earlier one is replaced; other options\' drafts stay', () => {
    const first = keepDraft([{ optionId: 'other', buildings: [building(9)], updatedAt: new Date() }], option, [building(5)]).drafts;
    const second = keepDraft(first, option, [building(6)]);
    expect(second.replaced).toBe(true);
    expect(second.drafts.map(d => [d.optionId, d.buildings[0].floors])).toEqual([['other', 9], ['opt', 6]]);
  });

  it('takes an option\'s draft out, to open it', () => {
    const drafts = keepDraft([], option, [building(5)]).drafts;
    const taken = takeDraft(drafts, 'opt');
    expect(taken.draft?.buildings[0].floors).toBe(5);
    expect(taken.drafts).toEqual([]);
    expect(takeDraft(drafts, 'none').draft).toBeUndefined();
  });
});

describe('DesignExplorationService drafts', () => {
  it('keeps the branch you leave as a draft, and gives it back to open it', () => {
    const service = new DesignExplorationService();
    service.updateNodeSnapshot('baseline', { buildings: [building(3)] });
    const option = service.saveConfiguration([building(4)], 'Taller');
    // Edit the option, then leave it for the baseline: the edits become the option's draft.
    expect(service.leaveBranch([building(6)])).toEqual({ kept: true, replaced: false });
    service.reinstateConfiguration('baseline');
    expect(service.getGraph().drafts?.map(d => [d.optionId, d.buildings[0].floors])).toEqual([[option.id, 6]]);
    // Leaving the baseline unchanged keeps nothing.
    expect(service.leaveBranch([building(3)])).toEqual({ kept: false, replaced: false });
    // Opening the draft takes it out of the kept drafts.
    expect(service.takeDraft(option.id)?.buildings[0].floors).toBe(6);
    expect(service.getGraph().drafts).toEqual([]);
  });

  it('discards a kept draft', () => {
    const service = new DesignExplorationService();
    service.updateNodeSnapshot('baseline', { buildings: [building(3)] });
    service.leaveBranch([building(5)]);
    expect(service.discardDraft('baseline')).toBe(true);
    expect(service.getGraph().drafts).toEqual([]);
    expect(service.discardDraft('baseline')).toBe(false);
  });

  it('keeps drafts when the whole history is replaced, as long as their option is in it', () => {
    const service = new DesignExplorationService();
    const graph = service.getGraph();
    service.setGraph({ ...graph, drafts: [
      { optionId: 'baseline', buildings: [building(5)], updatedAt: new Date() },
      { optionId: 'gone', buildings: [building(7)], updatedAt: new Date() },
    ] });
    expect(service.getGraph().drafts?.map(d => d.optionId)).toEqual(['baseline']);
  });
});
