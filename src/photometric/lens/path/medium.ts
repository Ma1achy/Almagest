/**
 * Several holes at rest near one another, as one optical medium n(x): x'' = grad(n^2 / 2). Ported line by line from the lensing study's metrics.py (docs/ports/port-lensing.md).
 * Exact for one hole without spin (isotropic coordinates); close, but not exact, for two. Twin on the chip: lens/medium.wgsl.
 */
import type { V3 } from './kerr';
/** Place and GM/c^2, one unit of length. */
export type Hole4 = readonly [x: number, y: number, z: number, m: number];
/** n^2 and the gradient of n^2 / 2. */
export function mediumN2(x: readonly number[], H: readonly Hole4[]): { n: number; g: V3 } {
  let S = 0, g0 = 0, g1 = 0, g2 = 0;
  for (const h of H) { const a = x[0]! - h[0], b = x[1]! - h[1], c = x[2]! - h[2], r2 = a * a + b * b + c * c, r = Math.sqrt(r2), m = h[3] * 0.5, k = -m / (r2 * r); S += m / r; g0 += k * a; g1 += k * b; g2 += k * c; }
  const S1 = Math.max(1 - S, 1e-6), n = (1 + S) ** 3 / S1, f = n * n * (3 / (1 + S) + 1 / S1);
  return { n, g: [f * g0, f * g1, f * g2] };
}
export const mediumH = (x: readonly number[], H: readonly Hole4[], eta: number) => Math.min(...H.map(h => eta * Math.sqrt((x[0]! - h[0]) ** 2 + (x[1]! - h[1]) ** 2 + (x[2]! - h[2]) ** 2)));
/** One step of length `h` in the coordinates; y = place and n times direction. */
export function mediumStep(y: readonly number[], h: number, H: readonly Hole4[]): number[] {
  const { n, g: a } = mediumN2(y, H), s = h / n, at = (k: number, q: number, g: V3) => [0, 1, 2].map(i => y[i]! + k * y[3 + i]! + q * g[i]!);
  const b = mediumN2(at(s / 2, s * s / 8, a), H).g, c = mediumN2(at(s, s * s / 2, b), H).g;
  return [...[0, 1, 2].map(i => y[i]! + s * y[3 + i]! + s * s / 6 * (a[i]! + 2 * b[i]!)), ...[0, 1, 2].map(i => y[3 + i]! + s / 6 * (a[i]! + 4 * b[i]! + c[i]!))];
}
/** To the sphere of radius R about `c`, going out. Null: a hole took it. `each`: every place on the way. */
export function mediumThrough(x: V3, d: V3, H: readonly Hole4[], c: V3, R: number, eta: number, each?: (at: V3) => void): { x: V3; d: V3; steps: number } | null {
  const n0 = mediumN2(x, H).n; let y: number[] = [...x, n0 * d[0], n0 * d[1], n0 * d[2]];
  for (let k = 0; k < 4000; k++) {
    each?.([y[0]!, y[1]!, y[2]!]);
    const c0 = y[0]! - c[0], c1 = y[1]! - c[1], c2 = y[2]! - c[2], r2 = c0 * c0 + c1 * c1 + c2 * c2, p = Math.sqrt(y[3]! ** 2 + y[4]! ** 2 + y[5]! ** 2), pr = (c0 * y[3]! + c1 * y[4]! + c2 * y[5]!) / p, left = -pr + Math.sqrt(Math.max(pr * pr + R * R - r2, 0));
    let h = mediumH(y, H, eta); const last = h >= left; if (last) h = left;
    y = mediumStep(y, h, H); const q = Math.sqrt(y[3]! ** 2 + y[4]! ** 2 + y[5]! ** 2);
    for (const o of H) {
      const q0 = y[0]! - o[0], q1 = y[1]! - o[1], q2 = y[2]! - o[2], s2 = q0 * q0 + q1 * q1 + q2 * q2;
      // Well inside the sphere where light circles (1.87 m) and still going in: it never comes back.
      if (s2 < (0.52 * o[3]) ** 2 || s2 < o[3] ** 2 && q0 * y[3]! + q1 * y[4]! + q2 * y[5]! < 0) return null;
    }
    if (last) { const at: V3 = [y[0]!, y[1]!, y[2]!]; each?.(at); return { x: at, d: [y[3]! / q, y[4]! / q, y[5]! / q], steps: k + 1 }; }
  }
  return null;
}
