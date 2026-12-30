import { describe, expect, it } from 'vitest';
import { keepDraft, optionHasRun, runsAgainInPlace, takeDraft } from '../designDrafts';
import { DesignExplorationService, nextDesignName } from '../DesignExplorationService';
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

describe('nextDesignName', () => {
  it('numbers new options after the ones besides the baseline, skipping names already taken', () => {
    expect(nextDesignName(['Baseline'])).toBe('Design 01');
    expect(nextDesignName(['Baseline', 'Taller'])).toBe('Design 02');
    expect(nextDesignName(['Baseline', 'Design 01', 'Design 02'])).toBe('Design 03');
    expect(nextDesignName(['Baseline', 'Design 02'])).toBe('Design 03');
    expect(nextDesignName([])).toBe('Design 01');
  });
});

describe('optionHasRun', () => {
  it('counts completed, queued and running studies and a run record from a snapshot, not failed or idle ones', () => {
    expect(optionHasRun({})).toBe(false);
    expect(optionHasRun({ daylightRun: { status: 'failed' }, energyRun: { status: 'idle' } })).toBe(false);
    expect(optionHasRun({ daylightRun: { status: 'complete' } })).toBe(true);
    expect(optionHasRun({ energyRun: { status: 'running' } })).toBe(true);
    expect(optionHasRun({ daylightRun: { status: 'queued' } })).toBe(true);
    expect(optionHasRun({ previousRun: { ranAt: '2026-12-01T10:20:00Z', daylight: { status: 'complete' } } })).toBe(true);
    expect(optionHasRun({ previousRun: { ranAt: '2026-12-01T10:20:00Z', daylight: { status: 'failed' } } })).toBe(false);
    // Results it still has count too, e.g. after a rerun that was cancelled.
    expect(optionHasRun({ daylightRun: { status: 'idle' }, daylightResultsByBuildingId: { a: {} as never } })).toBe(true);
    // A new option starts with its parent's results copied in: they don't count once its own daylight run failed.
    expect(optionHasRun({ daylightRun: { status: 'failed' }, daylightResultsByBuildingId: { a: {} as never } })).toBe(false);
    expect(optionHasRun({ energyRun: { status: 'idle' }, metrics: { globalWarmingPotential: 0, spatialDaylightAutonomy: 0, totalEnergy: 80 } })).toBe(true);
  });
});

describe('runsAgainInPlace', () => {
  const ran = { buildings: [building(3)], daylightRun: { status: 'complete' as const } };

  it('runs an option again only without changes and with the shade setting it has (included if missing)', () => {
    expect(runsAgainInPlace(ran, [building(3)], true)).toBe(true);
    expect(runsAgainInPlace(ran, [building(3)], false)).toBe(false);
    expect(runsAgainInPlace({ ...ran, contextShade: false }, [building(3)], false)).toBe(true);
    expect(runsAgainInPlace(ran, [building(5)], true)).toBe(false);
  });

  it('always runs an option that hasn\'t run itself', () => {
    expect(runsAgainInPlace({ buildings: [building(3)] }, [building(5)], false)).toBe(true);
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
  /** A completed daylight run, so an option's changes become a draft. */
  const ran = { daylightRun: { status: 'complete' as const } };

  it('keeps the branch you leave as a draft, and gives it back to open it', () => {
    const service = new DesignExplorationService();
    service.updateNodeSnapshot('baseline', { buildings: [building(3)], ...ran });
    const option = service.saveConfiguration([building(4)], 'Taller', undefined, ran.daylightRun);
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
    service.updateNodeSnapshot('baseline', { buildings: [building(3)], ...ran });
    service.leaveBranch([building(5)]);
    expect(service.discardDraft('baseline')).toBe(true);
    expect(service.getGraph().drafts).toEqual([]);
    expect(service.discardDraft('baseline')).toBe(false);
  });

  it('puts a draft back, e.g. when undo brings a replaced draft back, in place of any for its option', () => {
    const service = new DesignExplorationService();
    service.updateNodeSnapshot('baseline', { buildings: [building(3)], ...ran });
    service.leaveBranch([building(5)]);
    const taken = service.takeDraft('baseline')!;
    expect(service.hasDraft('baseline')).toBe(false);
    service.restoreDraft(taken);
    service.restoreDraft(taken);
    expect(service.getGraph().drafts?.map(d => d.buildings[0].floors)).toEqual([5]);
  });

  it("puts the changes into an option that hasn't run, instead of a draft", () => {
    const service = new DesignExplorationService();
    service.updateNodeSnapshot('baseline', { buildings: [building(3)] });
    expect(service.leaveBranch([building(5)])).toEqual({ kept: false, replaced: false });
    expect(service.getGraph().drafts).toEqual([]);
    expect(service.getCurrentNode()?.buildings[0].floors).toBe(5);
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
