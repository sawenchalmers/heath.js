import { HEAT_CAPACITY } from '../services/CustomConstructions';

/**
 * One-sentence explanations of terms, shown as tooltips, so a term is explained the same way everywhere (#167).
 * Labels that name an action (e.g. a button's) stay with their component.
 */
export const EXPLANATIONS = {
  uValue: 'U-value: the heat transfer through 1 m² of building component, in watts per degree of temperature difference.',
  gValue: "g-value (solar heat gain coefficient): the share of the solar radiation hitting the window that enters the room as heat.",
  gwp: 'Global warming potential: the greenhouse gas emissions from producing the materials in 1 m² of building component (stages A1–A3), as CO₂ equivalents.',
  wallThickness: 'Wall thickness: the depth of the window recess, which shades the windows in both studies.',
  otherThickness: 'Thickness: currently not used in studies.',
  thermalMass: [
    'Thermal mass: how much heat the construction stores, which evens out the temperature indoors.',
    `Light: ${HEAT_CAPACITY.light} kJ/m²K, e.g. timber`,
    `Medium: ${HEAT_CAPACITY.medium} kJ/m²K, e.g. 10 cm of brick`,
    `Heavy: ${HEAT_CAPACITY.heavy} kJ/m²K, e.g. 20 cm of concrete`,
    'In walls and roofs, the energy study puts the mass on the inside and the insulation on the outside.',
  ].join('\n'),
} as const;

/** What each study in the run dialog gives, shown by the info icon beside its name. */
export const STUDY_EXPLANATIONS = {
  daylight: 'How much daylight reaches each floor. Daylight factor (DF) [%] and spatial daylight autonomy (sDA 300 lux / 50%) [%].',
  energy: 'Heating and cooling needed per year, for the selected building [kWh/m²/yr].',
  embodiedCarbon: 'Emissions from producing the building materials: global warming potential (GWP), stages A1–A3 [kg CO₂e/m² floor area].',
};
