import { log2, two } from '../det';
import { len, type Vector3 } from '../vec';

export const CELLS = 64, STORE = CELLS + 4;
export const axisOf = (face: number) => face >> 1;

export function onFace(face: number, u: number, v: number): Vector3 {
  const a = axisOf(face), d: Vector3 = [0, 0, 0];
  d[a] = face & 1 ? -1 : 1; d[(a + 1) % 3] = u; d[(a + 2) % 3] = v;
  return d;
}
export const direction = (face: number, u: number, v: number): Vector3 => directionInto([0, 0, 0], face, u, v);
export function directionInto(d: Vector3, face: number, u: number, v: number): Vector3 {
  const a = axisOf(face);
  d[a] = face & 1 ? -1 : 1; d[(a + 1) % 3] = u; d[(a + 2) % 3] = v;
  const length = len(d);
  d[0] /= length; d[1] /= length; d[2] /= length;
  return d;
}
export function faceOf(d: Vector3): { face: number; u: number; v: number } {
  const m = d.map(Math.abs), a = m[0]! >= m[1]! && m[0]! >= m[2]! ? 0 : m[1]! >= m[2]! ? 1 : 2;
  return faceCoordinates(2 * a + Number(d[a]! < 0), d);
}
export function faceCoordinates(face: number, d: Vector3): { face: number; u: number; v: number } {
  const axis = axisOf(face), length = Math.abs(d[axis]!);
  return { face, u: d[(axis + 1) % 3]! / length, v: d[(axis + 2) % 3]! / length };
}
export const nodeAt = (level: number, n: number) => n / (CELLS / 2 * two(level)) - 1;
export const texelM = (radiusM: number, level: number) => radiusM / (CELLS / 2 * two(level));
export const FINEST_TEXEL_M = 0.004, DEEPEST = 25;
export const finestLevel = (radiusM: number) => Math.min(DEEPEST, Math.max(0, Math.ceil(log2(texelM(radiusM, 0) / FINEST_TEXEL_M))));
export const levelForCellM = (radiusM: number, cellM: number): number =>
  Math.min(finestLevel(radiusM), Math.max(0, Math.round(log2(texelM(radiusM, 0) / cellM))));
