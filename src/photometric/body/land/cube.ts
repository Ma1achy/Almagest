/**
 * Places on a sphere by cube face and page. A place on a face is its direction cut with the face's plane, so a page's texel
 * is a ratio of two linear functions of the place in space: exact at any depth when those are taken near the eye. Texels are
 * the nodes of the grid, and nodes lie on the edges of pages and faces: neighbours hold the same places there.
 */
import type { V3 } from '../light';

/** Intervals across a page; nodes stored a side: one before, the 65 of the page, two after, for cubic reads. */
export const CELLS = 64, STORE = CELLS + 4;
/** Faces 0..5 are +x -x +y -y +z -z; the face's two directions follow the axis in turn. */
export const axisOf = (face: number) => face >> 1;

/** Not of unit length; the same numbers from both faces on their shared edge. */
export function onFace(face: number, u: number, v: number): V3 {
  const a = axisOf(face), d: V3 = [0, 0, 0];
  d[a] = face & 1 ? -1 : 1; d[(a + 1) % 3] = u; d[(a + 2) % 3] = v;
  return d;
}
export function direction(face: number, u: number, v: number): V3 {
  const d = onFace(face, u, v), l = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
  return [d[0] / l, d[1] / l, d[2] / l];
}
export function faceOf(d: V3): { face: number; u: number; v: number } {
  const m = d.map(Math.abs), a = m[0]! >= m[1]! && m[0]! >= m[2]! ? 0 : m[1]! >= m[2]! ? 1 : 2;
  return { face: 2 * a + Number(d[a]! < 0), u: d[(a + 1) % 3]! / m[a]!, v: d[(a + 2) % 3]! / m[a]! };
}
/** Face coordinate of node `n`, counted over the whole face, at a level. */
export const nodeAt = (level: number, n: number) => n / (CELLS / 2 * 2 ** level) - 1;
/** The width of a texel in the middle of a face, m. At a corner it is 0.58 of it one way and 0.33 the other. */
export const texelM = (radiusM: number, level: number) => radiusM / (CELLS / 2 * 2 ** level);
/** Finest texel that is made, m: under it nothing is said about the ground. And the deepest level a page's name has room for. */
export const FINEST_TEXEL_M = 0.004, DEEPEST = 25;
export const finestLevel = (radiusM: number) => Math.min(DEEPEST, Math.max(0, Math.ceil(Math.log2(texelM(radiusM, 0) / FINEST_TEXEL_M))));

export interface CubePatch { face: number; level: number; i: number; j: number }

export function neighboursOf(face: number, level: number, i: number, j: number): [CubePatch, CubePatch, CubePatch, CubePatch] {
  const n = 2 ** level, a = face >> 1, uAxis = (a + 1) % 3, vAxis = (a + 2) % 3, edge = face & 1 ? 0 : n - 1;
  return [
    i > 0 ? { face, level, i: i - 1, j } : { face: 2 * uAxis + 1, level, i: j, j: edge },
    i + 1 < n ? { face, level, i: i + 1, j } : { face: 2 * uAxis, level, i: j, j: edge },
    j > 0 ? { face, level, i, j: j - 1 } : { face: 2 * vAxis + 1, level, i: edge, j: i },
    j + 1 < n ? { face, level, i, j: j + 1 } : { face: 2 * vAxis, level, i: edge, j: i },
  ];
}
