// @ts-nocheck
// The old makers' own text (cloud/buildings 18d744f11, photoreal/tools/objects/planet-land/beds.ts): only where it imports from is changed, and what it asked of files. Do not edit; ask it from outside.
// The rock column: layers with thickness, hardness and colour, folded and tilted as one body, so every cut
// through a region (cliff, canyon, crater wall) meets the same beds at the same places.
import { hash4, noise, type V3 } from '../planet-surfaces/core.ts';

export interface Bed { top: number; thick: number; hard: number; tint: number; kind: number }   // tint 0 pale .. 1 dark red-brown
export const CYCLE = 3072;                                                                           // m; the column repeats below this
const columns = new Map<number, { beds: Bed[]; look: Uint16Array }>();
/** One region's column. Kinds: 0 shale, 1 sandstone, 2 limestone, 3 lava. Thickness is log-spread, 8 to 150 m. */
export function column(seed: number): { beds: Bed[]; look: Uint16Array } {
  let c = columns.get(seed); if (c) return c;
  const beds: Bed[] = []; let z = 0, k = 0, last = -1;
  while (z < CYCLE) {
    const h = hash4(k, 11, 7, seed), u = (h & 1023) / 1023, v = ((h >>> 10) & 1023) / 1023, w = ((h >>> 20) & 1023) / 1023;
    let kind = v < 0.42 ? 0 : v < 0.72 ? 1 : v < 0.92 ? 2 : 3; if (kind === last) kind = kind ? 0 : 1; last = kind;
    let t = (kind ? 14 : 20) * (1 + 7 * u * u * u + 1.5 * u); if (z + t > CYCLE - 10) t = CYCLE - z;
    beds.push({ top: z + t, thick: t, hard: [0.25, 0.8, 1, 0.95][kind]! * (0.85 + 0.3 * w), tint: [0.55, 0.75, 0.15, 1][kind]! + 0.35 * (w - 0.5), kind }); z += t; k++;
  }
  const look = new Uint16Array(CYCLE); let j = 0; for (let i = 0; i < CYCLE; i++) { while (beds[j]!.top <= i) j++; look[i] = j; }
  c = { beds, look }; columns.set(seed, c); return c;
}
/** Folds and tilt: height to subtract before reading the column. strain 0 flat platform .. 1 mountain belt.
 *  along: distance across the belt in m; folds run parallel to it. */
export function fold(p: V3, along: number, strain: number, seed: number): number {
  const f = 1 / 9e4, g = 1 / 2.1e4;
  let z = 260 * noise(p[0] * f, p[1] * f, p[2] * f, seed + 1) + strain * 500 * noise(p[0] * g, p[1] * g, p[2] * g, seed + 2);
  if (strain > 0.01) { const w = along / 11000 + 0.9 * noise(p[0] * f * 1.7, p[1] * f * 1.7, p[2] * f * 1.7, seed + 3), t = w - Math.floor(w), a = t < 0.5 ? 4 * t - 1 : 3 - 4 * t; z += strain * 1500 * a * (1.5 - 0.5 * a * a); }
  return z;
}
/** Bed at depth coordinate s = height - fold. */
export const bedAt = (c: { beds: Bed[]; look: Uint16Array }, s: number) => { let i = Math.floor(s) % CYCLE; if (i < 0) i += CYCLE; return c.look[i]!; };
