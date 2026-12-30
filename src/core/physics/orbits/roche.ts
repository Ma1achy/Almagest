import type { Vector3 as Triple } from '../../math/vec';
// source: cloud/compact-look-4 (compact-objects/binary.py)
import * as det from '../../math/det';
import { gravityM3KgS2 as G } from './period';
export type Vector3 = Triple;
/** Radius of the giver's lobe over the distance (Eggleton 1983). */
export const lobe = (q: number) => { const c = det.cbrt(q); return .49 * c * c / (.6 * c * c + det.log(1 + c)); };
export const tideRadius = (q: number) => .9 * lobe(1 / q);
export const circleRadius = (q: number) => det.whole(innerPoint(q), 4) * (1 + q);
export function potential(x: number, y: number, z: number, q: number): number { const m2 = q / (1 + q); return -(1 - m2) / det.hypot(x, y, z) - m2 / det.hypot(x - 1, y, z) - .5 * (det.whole(x - m2, 2) + y * y); }
export function gradient(x: number, y: number, z: number, q: number): Vector3 { const m2 = q / (1 + q), a = (1 - m2) / det.whole(det.hypot(x, y, z), 3), b = m2 / det.whole(det.hypot(x - 1, y, z), 3); return [a * x + b * (x - 1) - (x - m2), (a + b - 1) * y, (a + b) * z]; }
export function innerPoint(q: number): number { let lo = .01, hi = .99; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (gradient(m, 0, 0, q)[0] > 0) lo = m; else hi = m; } return (lo + hi) / 2; }
export function fall(q: number, stop: number): [number, number, number, number][] {
  const f = (s: readonly number[]) => { const g = gradient(s[0]!, s[1]!, 0, q); return [s[2]!, s[3]!, -g[0] + 2 * s[3]!, -g[1] - 2 * s[2]!]; }, go = (s: readonly number[], h: number, k: readonly number[]) => s.map((v, i) => v + h * k[i]!);
  let s: number[] = [innerPoint(q) - 1e-3, 0, 0, 0]; const way = [s];
  for (let n = 0; n < 20000; n++) {
    const h = 1e-3 * Math.max(.05, Math.min(1, det.pow(det.hypot(s[0]!, s[1]!), 1.5) * 8)), a = f(s), b = f(go(s, h / 2, a)), c = f(go(s, h / 2, b)), d = f(go(s, h, c));
    s = s.map((v, i) => v + h / 6 * (a[i]! + 2 * b[i]! + 2 * c[i]! + d[i]!)); way.push(s); if (det.hypot(s[0]!, s[1]!) < stop) break;
  }
  return way as [number, number, number, number][];
}

// source: Hill sphere at periapsis, Murray & Dermott, Solar System Dynamics.
export const hillFraction = (massRatio: number, eccentricity = 0): number =>
  (1 - eccentricity) * det.cbrt(massRatio / 3);

// source: Chandrasekhar 1969, fluid Roche limit. Rigid body from differential gravity 2GM R/d³.
export function rocheLimitM(hostRadiusM: number, densityRatio: number, response: 'fluid' | 'rigid'): number {
  return hostRadiusM * (response === 'fluid' ? 2.456 * det.cbrt(densityRatio) : det.cbrt(2 * densityRatio));
}

// source: a body holds while its cohesion S and its own pull c G rho^2 r^2 beat the tide rho G M r^2 / d^3; c makes S = 0 give the fluid Roche limit
export function cohesiveLimitM(hostRadiusM: number, hostKgM3: number, bodyKgM3: number, bodyRadiusM: number, cohesionPa: number): number {
  const c = 4 * Math.PI / (3 * det.whole(2.456, 3)), own = c * G * det.whole(bodyKgM3 * bodyRadiusM, 2);
  return rocheLimitM(hostRadiusM, hostKgM3 / bodyKgM3, 'fluid') / det.cbrt(1 + cohesionPa / own);
}
