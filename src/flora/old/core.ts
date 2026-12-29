/** What the old maker's files take from planet-surfaces/core.ts, by the engine's own functions of the same numbers. */
import type { V3 } from '../../photometric/body/light';
import { Rand, add, cross, hash4, len, noise as own, scale, unit } from '../../photometric/body/land/noise';
export { type V3, Rand, add, cross, hash4, len, scale, unit };
/** The old files leave the seed out in one place. */
export const noise = (x: number, y: number, z: number, seed?: number): number => own(x, y, z, seed as number);
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], mad = (a: V3, b: V3, s: number): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x), sat = (x: number) => clamp(x, 0, 1), mix = (a: number, b: number, t: number) => a + (b - a) * t, smooth = (a: number, b: number, x: number) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Two unit vectors spanning the plane across n. */
export function basis(n: V3): [V3, V3] { const s = n[2] >= 0 ? 1 : -1, a = -1 / (s + n[2]), b = n[0] * n[1] * a; return [[1 + s * n[0] * n[0] * a, s * b, -s * n[0]], [b, s + n[1] * n[1] * a, -n[1]]]; }
