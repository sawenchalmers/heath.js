// One colour per result indicator, used wherever it's shown (#101): daylight yellow, energy violet, embodied carbon
// stone. The current option and pass/fail keep their own colours.
export const INDICATOR_COLOURS = {
  daylight: { background: '#fef9c3', text: '#854d0e', textClass: 'text-yellow-800' },
  energy: { background: '#ede9fe', text: '#5b21b6', textClass: 'text-violet-800' },
  embodiedCarbon: { background: '#e7e5e4', text: '#44403c', textClass: 'text-stone-700' },
} as const;

// Energy's parts: heating red, cooling blue, and the total in energy's own colour, as the cards show it.
export const ENERGY_PART_COLOURS = {
  heating: { textClass: 'text-red-700', barClass: 'bg-red-500/70' },
  cooling: { textClass: 'text-blue-700', barClass: 'bg-blue-500/70' },
  total: { textClass: INDICATOR_COLOURS.energy.textClass },
} as const;
