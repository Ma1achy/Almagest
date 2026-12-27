/**
 * Two stars so near that one feeds the other: the shape of the giver, the way of the falling gas, sizes of the disc. Exact but for the disc's radius. From cloud/compact-look-4 (compact-objects/binary.py).
 * Distance 1, G (M1 + M2) = 1, the eater at the origin, the giver at (1, 0, 0); the axes turn with them. q: the giver's mass over the eater's.
 */
import * as det from '../../det';
export type V3 = [number, number, number];
/** Radius of the giver's lobe over the distance (Eggleton 1983). */
export const lobe = (q: number) => { const c = det.cbrt(q); return .49 * c * c / (.6 * c * c + det.log(1 + c)); };
/** Where the tide of the giver ends the disc. */
export const tideRadius = (q: number) => .9 * lobe(1 / q);
/** Radius at which falling gas would circle. */
export const circleRadius = (q: number) => det.whole(innerPoint(q), 4) * (1 + q);
export function potential(x: number, y: number, z: number, q: number): number { const m2 = q / (1 + q); return -(1 - m2) / Math.hypot(x, y, z) - m2 / Math.hypot(x - 1, y, z) - .5 * ((x - m2) ** 2 + y * y); }
export function gradient(x: number, y: number, z: number, q: number): V3 { const m2 = q / (1 + q), a = (1 - m2) / det.whole(Math.hypot(x, y, z), 3), b = m2 / det.whole(Math.hypot(x - 1, y, z), 3); return [a * x + b * (x - 1) - (x - m2), (a + b - 1) * y, (a + b) * z]; }
/** Where the pulls are even, between the two. */
export function innerPoint(q: number): number { let lo = .01, hi = .99; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (gradient(m, 0, 0, q)[0] > 0) lo = m; else hi = m; } return (lo + hi) / 2; }
/** Free fall from the inner point: x, y and speeds, to the radius `stop`. */
export function fall(q: number, stop: number): [number, number, number, number][] {
  const f = (s: readonly number[]) => { const g = gradient(s[0]!, s[1]!, 0, q); return [s[2]!, s[3]!, -g[0] + 2 * s[3]!, -g[1] - 2 * s[2]!]; }, go = (s: readonly number[], h: number, k: readonly number[]) => s.map((v, i) => v + h * k[i]!);
  let s: number[] = [innerPoint(q) - 1e-3, 0, 0, 0]; const way = [s];
  for (let n = 0; n < 20000; n++) {
    const h = 1e-3 * Math.max(.05, Math.min(1, det.pow(Math.hypot(s[0]!, s[1]!), 1.5) * 8)), a = f(s), b = f(go(s, h / 2, a)), c = f(go(s, h / 2, b)), d = f(go(s, h, c));
    s = s.map((v, i) => v + h / 6 * (a[i]! + 2 * b[i]! + 2 * c[i]! + d[i]!)); way.push(s); if (Math.hypot(s[0]!, s[1]!) < stop) break;
  }
  return way as [number, number, number, number][];
}
