import { describe, expect, it } from 'vitest';
import Ajv2020 from 'ajv/dist/2020';
import example from './fixtures/example.heath.json';
import schema from '../../../docs/formats/heath-session.schema.json';
import { readSession, SESSION_LIMITS, SessionFormatError } from '../SessionFormat';

/** A fresh, editable copy of the example snapshot. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const fresh = (): any => ({ ...JSON.parse(JSON.stringify(example)), version: 2 });

/** The message readSession gives for a changed copy of the example (or undefined if it still reads fine). */
const errorFor = (change: (session: ReturnType<typeof fresh>) => void) => {
  const session = fresh();
  change(session);
  try {
    readSession(session);
    return undefined;
  } catch (error) {
    expect(error).toBeInstanceOf(SessionFormatError);
    return (error as Error).message;
  }
};

describe('custom constructions (version 2)', () => {
  const wall = { name: 'Straw bale', uValue: 0.12, thicknessMm: 450, thermalMass: 'light', gwp: -20 };
  const window = { name: 'Best glass', uValue: 0.7, gValue: 0.5 };

  it('opens a version 1 file, whose constructions are names', () => {
    expect(example.version).toBe(1);
    expect(readSession(JSON.parse(JSON.stringify(example)))).toEqual(readSession(fresh()));
  });

  it('are read back with their properties, as the schema describes them', () => {
    const session = fresh();
    Object.assign(session.history.nodes[0].buildings[0], { wall_construction: wall, window_construction: window });
    expect(new Ajv2020({ validateFormats: false }).compile(schema)(session)).toBe(true);
    expect(readSession(session).history.nodes[0].buildings[0]).toMatchObject({ wall_construction: wall, window_construction: window });
  });

  it("are read from the project's list, where each name is used once per element", () => {
    const session = fresh();
    session.constructions = { wall: [wall], window: [window] };
    expect(new Ajv2020({ validateFormats: false }).compile(schema)(session)).toBe(true);
    expect(readSession(session).constructions).toEqual({ wall: [wall], floor: [], roof: [], window: [window] });
    expect(errorFor(s => { s.constructions = { wall: [wall, wall] }; })).toMatch(/wall 2: The name "Straw bale" is used twice/);
    expect(errorFor(s => { s.constructions = { wall: [window] }; })).toMatch(/wall 1: A wall construction has no "gValue"/);
  });

  it('are refused when a property is missing, out of range or meant for another element', () => {
    const withWall = (construction: unknown) => errorFor(s => { s.history.nodes[0].buildings[0].wall_construction = construction; });
    expect(withWall({ ...wall, uValue: 0.01 })).toMatch(/"wall_construction": The U-value must be a number from 0.05 to 4/);
    expect(withWall({ ...wall, thicknessMm: undefined })).toMatch(/The thickness must be a number/);
    expect(withWall({ name: 'No mass', uValue: 0.2, thicknessMm: 300 })).toMatch(/thermal mass/);
    expect(withWall({ ...wall, gValue: 0.5 })).toMatch(/A wall construction has no "gValue"/);
  });
});

describe('readSession', () => {
  it('reads the example snapshot: the options, the draft, the settings, the runs and the camera', () => {
    const session = readSession(fresh());
    expect(session.history.currentNodeId).toBe('draft');
    expect(session.history.nodes.map(n => n.id)).toEqual(['baseline', 'node_1765203000000', 'draft']);
    expect(session.history.nodes[2].draft).toBe(true);
    expect(session.history.nodes[1].buildings[1].color).toBe(7249050);
    expect(session.history.nodes[0].run?.daylight?.sensorGrid).toEqual({ x_dim: 0.5, y_dim: 0.5, offset: 0.75 });
    expect(session.view?.camera?.position).toEqual([32, 41, 28]);
  });

  it('keeps only known fields', () => {
    const session = fresh();
    session.extra = 'ignored';
    expect('extra' in readSession(session)).toBe(false);
  });

  it('reads outlines in plan, x and y, and refuses a height per point', () => {
    expect(readSession(fresh()).history.nodes[1].buildings[1].points[1]).toEqual({ x: 18, y: 0 });
    expect(errorFor(s => { s.history.nodes[0].buildings[0].points[0].z = 3; })).toMatch(/point 1 has a z; outlines are in plan/);
    expect(errorFor(s => { delete s.history.nodes[0].buildings[0].points[2].y; })).toMatch(/point 3 needs numbers for x and y/);
  });

  it('says which file problems it found', () => {
    expect(errorFor(s => { s.format = 'something-else'; })).toBe("This isn't a heath.js snapshot.");
    expect(errorFor(s => { s.version = 3; })).toMatch(/newer heath.js/);
    expect(errorFor(s => { delete s.savedAt; })).toMatch(/save time/);
    expect(errorFor(s => { s.history.nodes = []; })).toMatch(/no design options/);
    expect(errorFor(s => { s.history.currentNodeId = 'nowhere'; })).toMatch(/current design option is missing/);
  });

  it('checks buildings, naming the option and the building', () => {
    expect(errorFor(s => { s.history.nodes[1].buildings[0].points.splice(2); }))
      .toBe('Design option "Taller, more glass", building 1: its outline needs at least three points.');
    expect(errorFor(s => { s.history.nodes[0].buildings[0].floors = 2.5; })).toMatch(/^Design option "First try", building 1: floors must be a whole number/);
    expect(errorFor(s => { s.history.nodes[0].buildings[0].window_to_wall_ratio = 1.4; })).toMatch(/window-to-wall ratio/);
    expect(errorFor(s => { s.history.nodes[0].buildings[0].wal_construction = 'x'; })).toMatch(/unknown setting "wal_construction"/);
    expect(errorFor(s => { s.history.nodes[2].buildings[0].points[1].x = 'ten'; })).toMatch(/^The draft after "Taller, more glass", building 1: point 2 needs numbers/);
    expect(errorFor(s => { s.history.nodes[1].buildings[1].id = 'b1'; })).toMatch(/id "b1" is used twice/);
    expect(errorFor(s => { s.history.nodes[1].buildings[1].points[0].x = 5; s.history.nodes[1].buildings[1].points[3].x = 5; }))
      .toMatch(/building 2 \("Block B"\): Footprints cannot overlap/);
  });

  it('checks the design history: links, loops and the draft', () => {
    expect(errorFor(s => { s.history.nodes[1].parentId = 'gone'; })).toMatch(/parent "gone" is missing/);
    expect(errorFor(s => { s.history.nodes[0].parentId = 'node_1765203000000'; })).toMatch(/loops back/);
    expect(errorFor(s => { s.history.nodes[1].parentId = 'draft'; })).toMatch(/can't be another option's parent/);
    expect(errorFor(s => { s.history.nodes[2].name = 'Named'; })).toMatch(/a draft has no name and no run/);
    expect(errorFor(s => { s.history.currentNodeId = 'baseline'; })).toBeUndefined();
    expect(errorFor(s => { s.history.nodes.push({ ...s.history.nodes[2], id: 'draft-2', parentId: 'baseline' }); })).toBeUndefined();
    expect(errorFor(s => { s.history.nodes.push({ ...s.history.nodes[2], id: 'draft-2' }); })).toMatch(/more than one draft/);
    expect(errorFor(s => { s.history.nodes[1].id = 'baseline'; })).toMatch(/share the id "baseline"/);
  });

  it('checks the runs and the camera', () => {
    expect(errorFor(s => { s.history.nodes[0].run.daylight.status = 'done'; })).toMatch(/daylight run needs a known status/);
    expect(errorFor(s => { s.history.nodes[0].run.daylight.quality = 'medium'; })).toMatch(/"final" or "preview"/);
    expect(errorFor(s => { delete s.history.nodes[0].run.ranAt; })).toMatch(/the time it ran/);
    expect(errorFor(s => { s.view.camera.position = [1, 2]; })).toMatch(/^The camera:/);
    expect(errorFor(s => { s.view.contextHidden = 'yes'; })).toMatch(/^The view:/);
  });

  it('agrees with the JSON Schema on the shape of a file', () => {
    const ajv = new Ajv2020({ allErrors: true, validateFormats: false });
    const valid = ajv.compile(schema);
    expect(valid(fresh()), JSON.stringify(valid.errors)).toBe(true);
    // Shapes both the schema and the reader refuse.
    const broken: Array<(s: ReturnType<typeof fresh>) => void> = [
      s => { s.format = 'other'; },
      s => { s.history.nodes[0].buildings[0].points[0].z = 3; },
      s => { s.history.nodes[0].buildings[0].wal_construction = 'x'; },
      s => { s.history.nodes[0].buildings[0].floors = 2.5; },
      s => { s.history.nodes[2].name = 'Named'; },
      s => { s.view.camera.position = [1, 2]; },
      s => { s.view.contextHidden = 'yes'; },
      s => { s.history.nodes[0].contextShade = 'no'; },
      s => { s.view.camera.target = [0, 0, 1e300]; },
    ];
    for (const change of broken) {
      const session = fresh();
      change(session);
      expect(valid(session), change.toString()).toBe(false);
      expect(() => readSession(session), change.toString()).toThrow(SessionFormatError);
    }
  });

  it('refuses extra point fields, far-off coordinates, loose dates and inherited names as settings', () => {
    expect(errorFor(s => { s.history.nodes[0].buildings[0].points[0].w = 1; })).toMatch(/point 1 has an unknown field "w"/);
    expect(errorFor(s => { s.history.nodes[0].buildings[0].points[0].x = 1e300; })).toMatch(/more than 1000 km from the origin/);
    expect(errorFor(s => { s.view.camera.target = [0, 0, 1e300]; })).toMatch(/^The camera:/);
    expect(errorFor(s => { s.savedAt = '1'; })).toMatch(/save time/);
    expect(errorFor(s => { s.savedAt = '2026-12-08T15:00'; })).toMatch(/save time/);
    expect(errorFor(s => { s.savedAt = '2026-12-08T15:00:00 trailing'; })).toMatch(/save time/);
    expect(errorFor(s => { s.savedAt = '2026-12-08T15:00:00.123+01:00'; })).toBeUndefined();
    expect(errorFor(s => { s.history.nodes[0].buildings[0].constructor = 'x'; })).toMatch(/unknown setting "constructor"/);
    expect(errorFor(s => { s.history.nodes[0].run.energy.buildingId = ''; })).toMatch(/building id must be text, and not empty/);
  });

  it('refuses files beyond its limits', () => {
    expect(errorFor(s => {
      s.history.nodes[0].buildings[0].points = Array.from({ length: SESSION_LIMITS.pointsPerOutline + 1 }, (_, k) => ({ x: Math.cos(k), y: 0, z: Math.sin(k) }));
    })).toMatch(/more than 1000 points/);
  });
});
