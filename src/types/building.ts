import { ensureCounterClockwise } from '../utils/geometry';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';

export const DEFAULT_BUILDING_COLOR = 0xEEEAE2;

// The building panel's choices. Until the engine lists what it supports (#215), keep these in step with it by hand.
/** Programs the energy study accepts: a subset of heath-engine's `Program` (api/schemas.py), which also has 'Industrial'. */
export const BUILDING_PROGRAMS = ['Office', 'Residential', 'Retail', 'School', 'Hospital'] as const;
/** Structural systems; not sent to the engine. */
export const STRUCTURAL_SYSTEMS = ['Concrete', 'Timber', 'Masonry'] as const;
/** HVAC systems; not sent to the engine yet, which always simulates an ideal system (#178, #215). */
export const HVAC_SYSTEMS = ['Default HVAC', 'VAV', 'CAV', 'Radiant', 'Split System'] as const;

export interface Point3D {
  x: number;
  y: number;
  z: number;
}

/** A building element with a construction of its own. */
export type ConstructionElement = 'wall' | 'floor' | 'roof' | 'window';

/** How much heat a construction stores. */
export type ThermalMass = 'light' | 'medium' | 'heavy';

/** A construction the user made (#110). Kept on the building, so each design option has it as it was then; never changed in place. */
export interface CustomConstruction {
  name: string;
  /** W/m²K, including surface resistances. */
  uValue: number;
  /** Walls, floors and roofs only. */
  thermalMass?: ThermalMass;
  /** Walls, floors and roofs only. A wall's sets the depth of the shades around its windows; the others' is for information. */
  thicknessMm?: number;
  /** Windows only. */
  gValue?: number;
  /** kg CO₂e/m². */
  gwp?: number;
}

/** A building element's construction: a name in EPSM's catalogue (or a "Default …" placeholder), or a custom one. */
export type Construction = string | CustomConstruction;

export interface BuildingConfig {
  floors: number;
  floorHeight: number;
  color: number;
  height?: number; // Computed property for BuildingService
  enableShadows?: boolean; // Optional property to enable/disable shadows
  name?: string; // Add this line
  description?: string; // Add this line

  // Form properties
  window_to_wall_ratio?: number; // Clamped to 0.0–0.95
  window_overhang?: boolean; // Enables additional horizontal overhang depth
  window_overhang_depth?: number; // Stored additional depth; ignored while disabled

  // Construction properties
  wall_construction?: Construction;
  floor_construction?: Construction;
  roof_construction?: Construction;
  window_construction?: Construction;
  
  // Structural system
  structural_system?: string; // Concrete, Timber, Masonry

  // Program properties
  building_program?: string; // From pre-selected dropdown

  // HVAC properties
  hvac_system?: string; // From pre-selected dropdown
  natural_ventilation?: boolean; // True/false
}

export interface BuildingMetrics {
  footprintArea: number;
  grossFloorArea: number;
  perimeter: number;
  totalHeight: number;
}

export interface DrawingState {
  isDrawing: boolean;
  points: Point3D[];
  markers: THREE.Mesh[];
  lines: (THREE.Line | Line2)[];
  lengthLabels: THREE.Sprite[];
  previewMarker: THREE.Mesh | null;
  previewLine: (THREE.Line | Line2) | null;
  previewBuilding: THREE.Mesh | null;
  previewLengthLabel: THREE.Sprite | null;
  snapToStart: boolean;
}

/** Pure building state used by the workspace, simulations, and graph snapshots. */
export interface BuildingModel {
  id: string;
  points: Point3D[];
  /** Canonical plan area. Derived from `points`; never trusted from imports. */
  footprintArea: number;
  /** @deprecated Legacy import compatibility only. Use `footprintArea`. */
  area?: number;
  metrics: BuildingMetrics;
  floors: number;
  floorHeight: number;
  createdAt: Date;
  name?: string;
  description?: string;
  color?: number;

  // Form properties
  window_to_wall_ratio?: number;
  window_overhang?: boolean;
  window_overhang_depth?: number;

  // Construction properties
  wall_construction?: Construction;
  floor_construction?: Construction;
  roof_construction?: Construction;
  window_construction?: Construction;
  
  // Structural system
  structural_system?: string;

  // Program properties
  building_program?: string;

  // HVAC properties
  hvac_system?: string;
  natural_ventilation?: boolean;
}

/** Runtime projection of a BuildingModel into the Three.js scene. */
export interface BuildingData extends BuildingModel {
  mesh: THREE.Mesh;
  footprintOutline?: THREE.Mesh | null;
  floorLines?: THREE.Group | null;
}

export interface BuildingTooltipData {
  building: BuildingData;
  position: { x: number; y: number };
  visible: boolean;
}

/**
 * Utility function to normalize building points to ensure they are in anti-clockwise order
 */
export const normalizeBuildingPoints = (points: Point3D[]): Point3D[] => {
  return ensureCounterClockwise(points);
};
