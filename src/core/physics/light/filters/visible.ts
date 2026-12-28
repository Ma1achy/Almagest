import { cie, xyzToRgb } from '../cie';
import type { Vector3 } from '../../../math/vec';

export const VISIBLE = [0.400, 0.430, 0.460, 0.490, 0.520, 0.550, 0.580, 0.610, 0.645, 0.690];
export function eye(white: (um: number) => number): Float64Array {
  const n = VISIBLE.length, M = new Float64Array(3 * n), W: Vector3 = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const a = i ? (VISIBLE[i - 1]! + VISIBLE[i]!) / 2 : 0.38, b = i < n - 1 ? (VISIBLE[i]! + VISIBLE[i + 1]!) / 2 : 0.73, s: Vector3 = [0, 0, 0];
    for (let k = 0; k < 16; k++) { const c = cie(a + (b - a) * (k + 0.5) / 16); for (let j = 0; j < 3; j++) s[j]! += c[j]! * (b - a) / 16; }
    const r = xyzToRgb(s); for (let j = 0; j < 3; j++) { M[j * n + i] = r[j]!; W[j]! += r[j]! * white(VISIBLE[i]!); }
  }
  for (let j = 0; j < 3; j++) for (let i = 0; i < n; i++) M[j * n + i]! /= W[j]!;
  return M;
}
