import { PcgGenerator } from '../random';
import { starGradientNoise, type Vec3 } from '../growth/surface-noise';

const { sqrt, min, max, floor } = Math;

export const dotVec = (left: ArrayLike<number>, right: ArrayLike<number>): number =>
  left[0]! * right[0]! + left[1]! * right[1]! + left[2]! * right[2]!;

export const crossVec = (left: Vec3, right: Vec3): Vec3 => [
  left[1] * right[2] - left[2] * right[1],
  left[2] * right[0] - left[0] * right[2],
  left[0] * right[1] - left[1] * right[0],
];

export function unitVec(vec: ArrayLike<number>): Vec3 {
  const norm = max(sqrt(dotVec(vec, vec)), 1e-12);
  return [vec[0]! / norm, vec[1]! / norm, vec[2]! / norm];
}

export function shellFbm(
  posX: number,
  posY: number,
  posZ: number,
  frequency: number,
  seed: number,
  octaves = 3,
  gain = 0.55,
): number {
  let amp = 1;
  let total = 0;
  let norm = 0;
  let x = posX * frequency;
  let y = posY * frequency;
  let z = posZ * frequency;
  for (let octave = 0; octave < octaves; octave++) {
    total += amp * starGradientNoise(x, y, z, seed + 101 * octave);
    norm += amp * amp;
    x = x * 2.03 + 17.1;
    y = y * 2.03 + 5.3;
    z = z * 2.03 + 9.7;
    amp *= gain;
  }
  return total / sqrt(norm);
}

// source: Householder QR factorization of a 3x3 Gaussian matrix as used by NumPy / cloud/star-life shell.py for uniform SO(3)/O(3) rotations.
export function turnOf(seed: number): [Vec3, Vec3, Vec3] {
  const gen = new PcgGenerator([seed, 3]);
  const mat = [0, 1, 2].map(() => [gen.gauss(), gen.gauss(), gen.gauss()]);
  const rot: [Vec3, Vec3, Vec3] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let col = 0; col < 2; col++) {
    const belowNorm = sqrt([col + 1, col + 2].reduce((acc, row) => acc + (mat[row]?.[col] ?? 0) ** 2, 0));
    const diag = mat[col]![col]!;
    const beta = -Math.sign(diag) * Math.hypot(diag, belowNorm);
    const tau = (beta - diag) / beta;
    const reflector = [0, 1, 2].map(row => (row < col ? 0 : row === col ? 1 : mat[row]![col]! / (diag - beta)));
    for (let j = 0; j < 3; j++) {
      const proj = tau * reflector.reduce((acc, val, row) => acc + val * mat[row]![j]!, 0);
      for (let row = 0; row < 3; row++) mat[row]![j]! -= proj * reflector[row]!;
    }
    for (let row = 0; row < 3; row++) {
      const proj = tau * reflector.reduce((acc, val, j) => acc + val * rot[row]![j]!, 0);
      for (let j = 0; j < 3; j++) rot[row]![j]! -= proj * reflector[j]!;
    }
  }
  return rot;
}

export interface Ball {
  readonly v: Float64Array;
  readonly t: Uint32Array;
}

const cachedBalls: Ball[] = [];

export function ico(level: number): Ball {
  if (cachedBalls[level]) return cachedBalls[level]!;
  if (!level) {
    const golden = (1 + sqrt(5)) / 2;
    const rawVertices = [
      [-1, golden, 0], [1, golden, 0], [-1, -golden, 0], [1, -golden, 0],
      [0, -1, golden], [0, 1, golden], [0, -1, -golden], [0, 1, -golden],
      [golden, 0, -1], [golden, 0, 1], [-golden, 0, -1], [-golden, 0, 1],
    ];
    cachedBalls[0] = {
      v: Float64Array.from(rawVertices.flatMap(pt => unitVec(pt))),
      t: Uint32Array.from([
        0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11,
        1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
        3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9,
        4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
      ]),
    };
    return cachedBalls[0];
  }
  const parent = ico(level - 1);
  const vertCount = parent.v.length / 3;
  const triCount = parent.t.length / 3;
  const edgeKeys = new Float64Array(3 * triCount);
  const makeEdgeKey = (a: number, b: number): number => min(a, b) * vertCount + max(a, b);
  for (let i = 0; i < triCount; i++) {
    const a = parent.t[3 * i]!;
    const b = parent.t[3 * i + 1]!;
    const c = parent.t[3 * i + 2]!;
    edgeKeys[i] = makeEdgeKey(a, b);
    edgeKeys[triCount + i] = makeEdgeKey(b, c);
    edgeKeys[2 * triCount + i] = makeEdgeKey(c, a);
  }
  const uniqueEdges = edgeKeys.slice().sort();
  let edgeCount = 0;
  for (let i = 0; i < uniqueEdges.length; i++) {
    if (!i || uniqueEdges[i] !== uniqueEdges[i - 1]) uniqueEdges[edgeCount++] = uniqueEdges[i]!;
  }
  const nextVerts = new Float64Array(3 * (vertCount + edgeCount));
  nextVerts.set(parent.v);
  for (let i = 0; i < edgeCount; i++) {
    const a = floor(uniqueEdges[i]! / vertCount);
    const b = uniqueEdges[i]! % vertCount;
    nextVerts.set(
      unitVec([
        parent.v[3 * a]! + parent.v[3 * b]!,
        parent.v[3 * a + 1]! + parent.v[3 * b + 1]!,
        parent.v[3 * a + 2]! + parent.v[3 * b + 2]!,
      ]),
      3 * (vertCount + i),
    );
  }
  const findMidVert = (key: number): number => {
    let low = 0;
    let high = edgeCount - 1;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (uniqueEdges[mid]! < key) low = mid + 1;
      else high = mid;
    }
    return vertCount + low;
  };
  const nextTris = new Uint32Array(12 * triCount);
  for (let i = 0; i < triCount; i++) {
    const cA = parent.t[3 * i]!;
    const cB = parent.t[3 * i + 1]!;
    const cC = parent.t[3 * i + 2]!;
    const mAB = findMidVert(edgeKeys[i]!);
    const mBC = findMidVert(edgeKeys[triCount + i]!);
    const mCA = findMidVert(edgeKeys[2 * triCount + i]!);
    nextTris.set([cA, mAB, mCA], 3 * i);
    nextTris.set([cB, mBC, mAB], 3 * (triCount + i));
    nextTris.set([cC, mCA, mBC], 3 * (2 * triCount + i));
    nextTris.set([mAB, mBC, mCA], 3 * (3 * triCount + i));
  }
  cachedBalls[level] = { v: nextVerts, t: nextTris };
  return cachedBalls[level]!;
}

export const ICO_FACE_NORMALS = (() => {
  const { v, t } = ico(0);
  return Array.from({ length: 20 }, (_, i) =>
    unitVec([0, 1, 2].map(axis => v[3 * t[3 * i]! + axis]! + v[3 * t[3 * i + 1]! + axis]! + v[3 * t[3 * i + 2]! + axis]!)),
  );
})();
