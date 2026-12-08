// One colour per result indicator, used wherever it's shown (#101): daylight yellow, energy violet, embodied carbon
// stone. The current option and pass/fail keep their own colours.
export const INDICATOR_COLOURS = {
  daylight: { backgroundHex: '#fef9c3', textHex: '#854d0e', textClass: 'text-yellow-800' },
  energy: { backgroundHex: '#ede9fe', textHex: '#5b21b6', textClass: 'text-violet-800' },
  embodiedCarbon: { backgroundHex: '#e7e5e4', textHex: '#44403c', textClass: 'text-stone-700' },
} as const;

// Energy's parts: heating red, cooling blue, and the total in energy's own colour, as the cards show it.
export const ENERGY_PART_COLOURS = {
  heating: { textClass: 'text-red-700', barClass: 'bg-red-500/70' },
  cooling: { textClass: 'text-blue-700', barClass: 'bg-blue-500/70' },
  total: { textClass: INDICATOR_COLOURS.energy.textClass },
} as const;
