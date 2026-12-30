// Custom constructions (#110): their limits, what the engine gets, and which ones the menus offer.
import type { BuildingModel, Construction, ConstructionElement, CustomConstruction, ThermalMass } from '../types/building';

export const CONSTRUCTION_ELEMENTS = ['wall', 'floor', 'roof', 'window'] as const satisfies readonly ConstructionElement[];

/** Heat capacity per m² for each choice, in kJ/m²K, after EPSM's Insulated Roof, Brick Wall with Insulation and D_Flat_Roof. */
export const HEAT_CAPACITY: Record<ThermalMass, number> = { light: 20, medium: 165, heavy: 390 };

type NumberField = 'uValue' | 'gValue' | 'thicknessMm' | 'gwp';
export interface NumberLimit { min: number; max: number; required: boolean; label: string }
type Limits = Partial<Record<NumberField, NumberLimit>>;

const GWP_LIMIT: NumberLimit = { min: -10_000, max: 10_000, required: false, label: 'GWP' };
const OPAQUE_LIMITS: Limits = {
  uValue: { min: 0.05, max: 4, required: true, label: 'U-value' },
  thicknessMm: { min: 1, max: 5000, required: true, label: 'thickness' },
  gwp: GWP_LIMIT,
};
const WINDOW_LIMITS: Limits = {
  uValue: { min: 0.3, max: 6, required: true, label: 'U-value' },
  gValue: { min: 0.05, max: 0.9, required: true, label: 'g-value' },
  gwp: GWP_LIMIT,
};

/** The numbers a custom construction has, per element. The U-value and g-value limits are the engine's (api/schemas.py). */
export const CUSTOM_CONSTRUCTION_LIMITS: Record<ConstructionElement, Limits> = {
  wall: OPAQUE_LIMITS, floor: OPAQUE_LIMITS, roof: OPAQUE_LIMITS, window: WINDOW_LIMITS,
};

/**
 * Check a custom construction, from the form or a saved project, and return a clean copy.
 * Throws an error that says what's wrong, for the user.
 */
export const readCustomConstruction = (element: ConstructionElement, raw: unknown): CustomConstruction => {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new Error('The construction must be a name or a set of properties.');
  const values = raw as Record<string, unknown>;
  const name = typeof values.name === 'string' ? values.name.trim() : '';
  if (!name) throw new Error('The construction needs a name.');
  const limits = CUSTOM_CONSTRUCTION_LIMITS[element];
  const unknown = Object.keys(values).find(key => values[key] !== undefined && key !== 'name' && !(key in limits) && !(key === 'thermalMass' && element !== 'window'));
  if (unknown) throw new Error(`A ${element} construction has no "${unknown}".`);
  const numbers: Partial<Record<NumberField, number>> = {};
  for (const [field, { min, max, required, label }] of Object.entries(limits) as [NumberField, NumberLimit][]) {
    const value = values[field];
    if (value === undefined && !required) continue;
    if (typeof value !== 'number' || !(value >= min && value <= max)) throw new Error(`The ${label} must be a number from ${min} to ${max}.`);
    numbers[field] = value;
  }
  if (element === 'window') return { name, uValue: numbers.uValue!, ...numbers };
  const mass = values.thermalMass;
  if (typeof mass !== 'string' || !Object.keys(HEAT_CAPACITY).includes(mass)) throw new Error('The thermal mass must be light, medium or heavy.');
  return { name, uValue: numbers.uValue!, ...numbers, thermalMass: mass as ThermalMass };
};

/** A custom construction as the engine's energy request takes it, or the EPSM name unchanged. */
export type EngineConstruction = string | { u_value_w_m2k: number; heat_capacity_kj_m2k: number } | { u_value_w_m2k: number; g_value: number };
export const toEngineConstruction = (construction: Construction): EngineConstruction => {
  if (typeof construction === 'string') return construction;
  const { uValue, gValue, thermalMass = 'medium' } = construction;
  return gValue !== undefined
    ? { u_value_w_m2k: uValue, g_value: gValue }
    : { u_value_w_m2k: uValue, heat_capacity_kj_m2k: HEAT_CAPACITY[thermalMass] };
};

/** A building's constructions, or an edit draft's. */
type WithConstructions = Pick<BuildingModel, `${ConstructionElement}_construction`>;
/** The project's custom constructions per element, each name once: what the menus offer. */
export type CustomConstructionLists = Record<ConstructionElement, CustomConstruction[]>;

export const NO_CUSTOM_CONSTRUCTIONS: CustomConstructionLists = { wall: [], floor: [], roof: [], window: [] };

/** Whether two custom constructions have the same name and values. */
export const isSameConstruction = (a: CustomConstruction, b: CustomConstruction) => {
  const fields = (construction: CustomConstruction) => JSON.stringify(Object.entries(construction).sort(([x], [y]) => x < y ? -1 : 1));
  return a === b || fields(a) === fields(b);
};

/** The lists with the buildings' custom constructions whose names they don't have yet; of two with one name, the first. */
export const withConstructionsOf = (lists: CustomConstructionLists, buildings: readonly WithConstructions[]): CustomConstructionLists => {
  let result = lists;
  for (const building of buildings) {
    for (const element of CONSTRUCTION_ELEMENTS) {
      const construction = building[`${element}_construction`];
      if (typeof construction !== 'object' || result[element].some(listed => listed.name === construction.name)) continue;
      result = { ...result, [element]: [...result[element], construction] };
    }
  }
  return result;
};

/** The name with the next number: "Wall 1" gives "Wall 2", "Straw wall" gives "Straw wall 2". */
const nextName = (name: string) => {
  const [, base, number] = name.match(/^(.*?)(?: (\d+))?$/)!;
  return `${base} ${Number(number ?? 1) + 1}`;
};

/** The name itself if it's free, otherwise with the next free number. */
export const freeName = (name: string, takenNames: readonly string[]): string =>
  takenNames.includes(name) ? freeName(nextName(name), takenNames) : name;

/**
 * Add imported buildings' custom constructions to the lists. One whose name is taken by a construction with other values
 * gets the next number, on its buildings too, so editing one doesn't change the other.
 */
export const importConstructions = <Building extends WithConstructions>(lists: CustomConstructionLists, buildings: readonly Building[]) => {
  let result = lists;
  /** The construction under the name it gets in the project, added to the lists if they don't have it yet. */
  const imported = (element: ConstructionElement, construction: CustomConstruction): CustomConstruction => {
    const listed = result[element].find(({ name }) => name === construction.name);
    if (!listed) result = withConstruction(result, element, construction);
    return !listed || isSameConstruction(listed, construction) ? construction
      : imported(element, { ...construction, name: nextName(construction.name) });
  };
  const renamed = buildings.map(building => {
    const constructions = CONSTRUCTION_ELEMENTS.flatMap(element => {
      const key = `${element}_construction` as const;
      const construction = building[key];
      return typeof construction === 'object' ? [[key, imported(element, construction)]] : [];
    });
    return { ...building, ...Object.fromEntries(constructions) } as Building;
  });
  return { lists: result, buildings: renamed };
};

/** The lists with a new construction added, or with `current` replaced by its edited version. */
export const withConstruction = (
  lists: CustomConstructionLists, element: ConstructionElement, construction: CustomConstruction, current?: CustomConstruction,
): CustomConstructionLists => ({
  ...lists,
  [element]: current ? lists[element].map(listed => listed.name === current.name ? construction : listed) : [...lists[element], construction],
});

/** The lists without a construction, found by name. */
export const withoutConstruction = (lists: CustomConstructionLists, element: ConstructionElement, { name }: CustomConstruction): CustomConstructionLists => ({
  ...lists, [element]: lists[element].filter(listed => listed.name !== name),
});

/** Whether a building has this version of a custom construction. */
export const usesConstruction = (building: WithConstructions, element: ConstructionElement, construction: CustomConstruction) => {
  const used = building[`${element}_construction`];
  return typeof used === 'object' && isSameConstruction(used, construction);
};

/** The buildings with `current` as their construction, given its edited version or another one; those with an older version keep it. */
export const replaceCustomConstruction = <Building extends WithConstructions>(
  buildings: readonly Building[], element: ConstructionElement, current: CustomConstruction, replacement: Construction,
): Building[] => buildings.map(building =>
  usesConstruction(building, element, current) ? { ...building, [`${element}_construction`]: replacement } : building);
