import { palette } from './palette';

function lerpChannel(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

/**
 * Two-segment interpolation: red (#D55454) at t=0, through yellow (#C4D554)
 * at t=0.5, to green (#42DA81) at t=1. Orange → gray → blue with the
 * colorblind setting on (see palette.ts).
 */
export function rateColor(t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const { bad, mid, good } = palette();
  const [c0, c1] = clamped < 0.5 ? [bad, mid] : [mid, good];
  const localT = clamped < 0.5 ? clamped / 0.5 : (clamped - 0.5) / 0.5;
  const r = lerpChannel(c0[0], c1[0], localT);
  const g = lerpChannel(c0[1], c1[1], localT);
  const b = lerpChannel(c0[2], c1[2], localT);
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Interpolate between a deep red (0%) and a vivid, deep green (100%).
 * Returns undefined when there's no sample (so the value renders neutral).
 */
export function pctColor(wins: number, total: number): string | undefined {
  if (total === 0) return undefined;
  return rateColor(wins / total);
}

/**
 * Interpolate between pastel rose red (0%) and pastel lime green (100%), or
 * the reverse for lower-is-better rates.
 * Returns undefined when there's no sample (so the value renders neutral).
 */
export function pastelRateColor(wins: number, total: number, lowerIsBetter?: boolean): string | undefined {
  if (total === 0) return undefined;
  const rate = Math.max(0, Math.min(1, wins / total));
  const t = lowerIsBetter ? 1 - rate : rate;
  const { pastelBad: lo, pastelGood: hi } = palette();
  const r = Math.round(lo[0] + (hi[0] - lo[0]) * t);
  const g = Math.round(lo[1] + (hi[1] - lo[1]) * t);
  const b = Math.round(lo[2] + (hi[2] - lo[2]) * t);
  return `rgb(${r}, ${g}, ${b})`;
}
