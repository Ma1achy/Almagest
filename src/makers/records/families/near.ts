import type { Amount, Cause, Light, Path, Span } from '../form';

type Hanging = Pick<Amount, 'group' | 'hangs'>;
// source: ours, how far a design may move and keep its look, judged on sheets of variants
const LOOK = { size: 1.6, tilt: 12, light: 1.4 };
export const byFactor = (value: number, at: readonly Path[], unit: string, more: Hanging & { by?: number; most?: number } = {}): Amount => {
  const { by = LOOK.size, most = Infinity, ...hanging } = more;
  return { scale: 'factor', at, unit, range: [value / by, Math.min(most, value * by)], ...hanging };
};
export const byDegrees = (value: number, at: readonly Path[], least: number, most: number, more: Hanging = {}): Amount =>
  ({ scale: 'even', at, unit: 'degrees', range: [Math.max(least, value - LOOK.tilt), Math.min(most, value + LOOK.tilt)], ...more });
export const tint = (at: readonly Path[], unit: Light['unit'], more: Hanging = {}): Light => ({ scale: 'light', at, unit, range: [1 / LOOK.light, LOOK.light], ...more });

const round = (x: number, best: number, most: number): Span => [x / most, x / best, x * best, x * most];
const AIRLESS: Span = [-1, 0, 1000, 5000];
export interface Home { readonly coldK: number; readonly warmK: number; readonly pullMs2: number; readonly airPa: number; readonly lightWm2?: number }
// source: ours, how much of its home a design needs round it
export const nearHome = ({ coldK, warmK, pullMs2, airPa, lightWm2 }: Home): Partial<Record<Cause, Span>> => ({
  warmth: [coldK - 20, coldK, warmK, warmK + 20],
  pull: round(pullMs2, 1.3, 2.2),
  air: airPa < 1 ? AIRLESS : round(airPa, 1.6, 5),
  ...lightWm2 !== undefined && { light: lightWm2 < 1 ? [-1, 0, 1, 100] : round(lightWm2, 1.6, 4) },
});
export const KELVIN = 273.15;
