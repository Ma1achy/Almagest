import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { Rand, add, cross, hash4, len, noise as own, scale, unit } from '../../../land/terrain-processes/noise';
export { type Vector3, Rand, add, cross, hash4, len, scale, unit };
export const noise = (x: number, y: number, z: number, seed?: number): number => own(x, y, z, seed as number);
export const sub = (a: Vector3, b: Vector3): Vector3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: Vector3, b: Vector3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], mad = (a: Vector3, b: Vector3, s: number): Vector3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x), sat = (x: number) => clamp(x, 0, 1), mix = (a: number, b: number, t: number) => a + (b - a) * t, smooth = (a: number, b: number, x: number) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export function basis(n: Vector3): [Vector3, Vector3] { const s = n[2] >= 0 ? 1 : -1, a = -1 / (s + n[2]), b = n[0] * n[1] * a; return [[1 + s * n[0] * n[0] * a, s * b, -s * n[0]], [b, s + n[1] * n[1] * a, -n[1]]]; }
