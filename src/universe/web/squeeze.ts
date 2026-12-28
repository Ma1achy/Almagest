import * as det from '../../core/math/det';
import { sample, spacing, TIDE, type Packed } from '../address/field';
import { TILE, type Vec3 } from '../interface';

// source: Sky.squeezed density cap at shell crossing.
export const minimumWebVolumeRatio = .02;
export type PullTile = (cell: Vec3) => Packed;

// source: Sky.squeezed, inverse displacement at the tide spacing
export function squeeze(tile: PullTile, xMpc: Vec3, D: number) {
  const h = spacing(TIDE), w = h * TILE;
  let q: Vec3 = [...xMpc];
  const knot = (p: Vec3) => tile(p.map(v => Math.floor(v / w)) as Vec3);
  let f = knot(q);
  const pull = (p: Vec3): Vec3 => [
    sample(f, 1, p[0] / h, p[1] / h, p[2] / h),
    sample(f, 2, p[0] / h, p[1] / h, p[2] / h),
    sample(f, 3, p[0] / h, p[1] / h, p[2] / h),
  ];
  for (let i = 0; i < 14; i++) {
    const p = pull(q);
    q = q.map((v, a) => 0.4 * v + 0.6 * (xMpc[a]! - D * p[a]!)) as Vec3;
    if (i === 6) f = knot(q);
  }
  const J = [0, 1, 2].map(a => {
    const u: Vec3 = [...q], v: Vec3 = [...q];
    u[a]! += h / 2;
    v[a]! -= h / 2;
    const p = pull(u), r = pull(v);
    return p.map((s, b) => (a === b ? 1 : 0) + D * (s - r[b]!) / h) as Vec3;
  });
  // source: Jacobi eigenvalue algorithm on the symmetric displacement gradient
  const A = J.map((r, a) => r.map((v, b) => (v + J[b]![a]!) / 2));
  const V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let turn = 0; turn < 12; turn++) for (const [a, b] of [[0, 1], [0, 2], [1, 2]] as const) {
    if (Math.abs(A[a]![b]!) < 1e-12) continue;
    const t = 0.5 * det.atan2(2 * A[a]![b]!, A[b]![b]! - A[a]![a]!);
    const { c, s } = det.turn(t / (2 * Math.PI));
    for (const row of A) {
      const p = row[a]!, r = row[b]!;
      row[a] = c * p - s * r;
      row[b] = s * p + c * r;
    }
    for (let i = 0; i < 3; i++) {
      const p = A[a]![i]!, r = A[b]![i]!;
      A[a]![i] = c * p - s * r;
      A[b]![i] = s * p + c * r;
      const u = V[i]![a]!, v = V[i]![b]!;
      V[i]![a] = c * u - s * v;
      V[i]![b] = s * u + c * v;
    }
  }
  const order = [0, 1, 2].sort((a, b) => A[a]![a]! - A[b]![b]!);
  const lengths = order.map(a => A[a]![a]!) as Vec3;
  const direction = (i: number) => V.map(r => r[order[i]!]!) as Vec3;
  const n = lengths.filter(l => l < 0.55).length;
  const shape = (['void', 'wall', 'filament', 'node'] as const)[n]!;
  const density = 1 / Math.max(minimumWebVolumeRatio, Math.abs(lengths[0] * lengths[1] * lengths[2]));
  return { density, lengths, axis: direction(0), longest: direction(2), shape };
}
