/**
 * The good/bad colors computed in code (rate ramps, heatmap dots). The
 * "Colorblind-friendly colors" setting swaps red/green for orange/blue, a
 * pair that reads apart for every common kind of color blindness. Class-based
 * reds and greens are remapped in index.css instead (html.colorblind).
 */
export type RGB = [number, number, number];

type Palette = {
  /** Rate ramp: worst, middle, best. */
  bad: RGB;
  mid: RGB;
  good: RGB;
  /** Pastel ends of the softer ramp. */
  pastelBad: RGB;
  pastelGood: RGB;
  /** Heatmap density colors and the lighter dot fills. */
  kill: RGB;
  death: RGB;
  killDot: RGB;
  deathDot: RGB;
};

const STANDARD: Palette = {
  bad: [0xd5, 0x54, 0x54], // #D55454
  mid: [0xc4, 0xd5, 0x54], // #C4D554
  good: [0x42, 0xda, 0x81], // #42DA81
  pastelBad: [255, 179, 186],
  pastelGood: [186, 255, 179],
  kill: [12, 163, 12],
  death: [208, 59, 59],
  killDot: [140, 255, 140],
  deathDot: [255, 140, 140],
};

const COLORBLIND: Palette = {
  bad: [0xe6, 0x7e, 0x22], // orange #E67E22
  mid: [0xcf, 0xcf, 0xcf], // neutral gray
  good: [0x4e, 0xa3, 0xe0], // blue #4EA3E0
  pastelBad: [255, 200, 150],
  pastelGood: [170, 210, 245],
  kill: [40, 120, 220],
  death: [230, 120, 30],
  killDot: [150, 200, 255],
  deathDot: [255, 190, 130],
};

let colorblind = false;

export function setColorblindPalette(on: boolean) {
  colorblind = on;
}

export function palette(): Palette {
  return colorblind ? COLORBLIND : STANDARD;
}
