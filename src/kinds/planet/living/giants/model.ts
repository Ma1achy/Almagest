/** Light sent back by wavelength of the cloud tops of balls of gas, where the solved columns (kinds/planet/giants/columns.ts) end: past the visible. Shapes of the spectra of Jupiter, Neptune and Venus in round numbers (PRIOR, typed from memory). */
import type { Planet } from '../record';

export type Tint = readonly (readonly [um: number, share: number])[];
/** Methane takes the same bites out of every cloud above it. */
const bitten = (t: Tint, much: number): Tint => {
  const BITES = [[0.619, 0.012, 0.18], [0.727, 0.014, 0.42], [0.79, 0.012, 0.2], [0.89, 0.022, 0.85], [1.0, 0.04, 0.7], [1.17, 0.06, 0.8], [1.4, 0.1, 0.95], [1.75, 0.15, 0.95], [2.3, 0.25, 0.97]] as const, um = [...new Set([...t.map(p => p[0]), ...BITES.flatMap(b => [b[0] - 2 * b[1], b[0] - b[1], b[0], b[0] + b[1], b[0] + 2 * b[1]])])].sort((a, b) => a - b);
  return um.map(x => [x, reflectAt(t, x) * BITES.reduce((a, [c, w, d]) => a * (1 - Math.min(1, d * much) * Math.exp(-(((x - c) / w) ** 2))), 1)] as const);
};
export function reflectAt(t: Tint, um: number): number {
  const i = t.findIndex(p => p[0] >= um);
  if (i <= 0) return t[i < 0 ? t.length - 1 : 0]![1];
  const a = t[i - 1]!, b = t[i]!;
  return a[1] + (b[1] - a[1]) * (um - a[0]) / (b[0] - a[0]);
}
/** Ammonia ice is white; what stains the belts swallows blue light. */
const ZONE: Tint = [[0.25, 0.22], [0.35, 0.36], [0.42, 0.5], [0.5, 0.66], [0.6, 0.77], [0.8, 0.78], [1.05, 0.7], [1.6, 0.4], [2.1, 0.12], [3, 0.03], [5, 0.12], [20, 0.02]];
const BELT: Tint = [[0.25, 0.18], [0.35, 0.22], [0.42, 0.2], [0.5, 0.3], [0.58, 0.44], [0.65, 0.52], [0.8, 0.56], [1.05, 0.5], [1.6, 0.25], [2.1, 0.06], [3, 0.02], [5, 0.03], [20, 0.02]];
const SPOT: Tint = [[0.25, 0.16], [0.35, 0.17], [0.42, 0.15], [0.5, 0.24], [0.58, 0.44], [0.65, 0.57], [0.8, 0.66], [1.05, 0.62], [1.6, 0.38], [2.1, 0.16], [3, 0.03], [5, 0.12], [20, 0.02]];
/** Cold and clear: light goes deep, and methane keeps the red. */
const BLUE: Tint = [[0.3, 0.48], [0.4, 0.56], [0.48, 0.54], [0.54, 0.44], [0.58, 0.38], [0.65, 0.24], [0.75, 0.16], [0.83, 0.14], [1.05, 0.06], [1.6, 0.05], [2.2, 0.01], [5, 0.02]];
const WATER: Tint = [[0.3, 0.7], [0.45, 0.8], [0.7, 0.8], [1, 0.74], [1.5, 0.4], [2, 0.2], [3, 0.05], [5, 0.04]];
/** Too warm for cloud: sodium and potassium keep most of what comes. */
const CLEAR: Tint = [[0.3, 0.22], [0.4, 0.16], [0.5, 0.09], [0.59, 0.03], [0.7, 0.03], [0.77, 0.01], [1, 0.02], [5, 0.02]];
const dimmed = (t: Tint, k: number): Tint => t.map(([um, x]) => [um, x * k] as const);

export function tops(p: Planet): { pale: Tint; dark: Tint; red: Tint } {
  const ch4 = Math.min((p.gases.ch4 ?? 0.003) / 0.003, 4);
  if (p.warmth < 95) return { pale: bitten(BLUE.map(([um, x]) => [um, Math.min(1, 1.15 * x + 0.03)] as const), 1), dark: bitten(dimmed(BLUE, 0.82), 1), red: bitten(dimmed(BLUE, 0.5), 1) };
  if (p.warmth < 200) return { pale: bitten(ZONE, 0.8 * ch4 ** 0.4), dark: bitten(BELT, ch4 ** 0.4), red: bitten(SPOT, 0.6 * ch4 ** 0.4) };
  if (p.warmth < 380) return { pale: WATER, dark: dimmed(WATER, 0.72), red: dimmed(WATER, 0.88) };
  return { pale: dimmed(CLEAR, 1.4), dark: CLEAR, red: dimmed(CLEAR, 0.7) };
}
