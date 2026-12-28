import { hillFraction } from './roche';
import { pow, cos } from '../../math/det';
import type { Metres, Radians } from '../../units';

// source: Holman & Wiegert 1999, Mardling & Aarseth 2001 and Laskar & Petit 2017.
export const roundOne = (mu: number, e: number) => Math.max(0, .464 - .38 * mu - .631 * e + .586 * mu * e + .15 * e * e - .198 * mu * e * e);
export const roundBoth = (mu: number, e: number) => 1.6 + 5.1 * e - 2.22 * e * e + 4.12 * mu - 4.27 * e * mu - 5.09 * mu * mu + 4.61 * e * e * mu * mu;
export const threeStars = (q: number, e: number) => 2.8 / (1 - e) * pow((1 + q) * (1 + e) / Math.sqrt(1 - e), .4);

export const hill = (m1: number, m2: number, a1: number, a2: number, host: number) => (a1 + a2) / 2 * hillFraction((m1 + m2) / host);

const momentum = (m: number, a: number) => m * Math.sqrt(a);
export function touching(a: number, g: number): number {
  let least = Infinity;
  for (let i = 0; i <= 64; i++) {
    const e1 = i / 64, e2 = 1 - a * (1 + e1);
    if (e2 < 0) break;
    least = Math.min(least, g * Math.sqrt(a) * (1 - Math.sqrt(1 - e1 * e1)) + 1 - Math.sqrt(1 - e2 * e2));
  }
  return least;
}
export interface Lane { mass: number; orbit: { a: Metres; e: number; inc: Radians } }
export const swing = (all: readonly Lane[]) => all.reduce((s, { mass, orbit: o }) => s + momentum(mass, o.a) * (1 - Math.sqrt(1 - o.e * o.e) * cos(o.inc)), 0);
export function crowded(all: readonly Lane[], host: number, least = 8): number {
  const total = swing(all);
  for (let i = 0; i + 1 < all.length; i++) {
    const p = all[i]!, q = all[i + 1]!, h = hill(p.mass, q.mass, p.orbit.a, q.orbit.a, host);
    if (q.orbit.a * (1 - q.orbit.e) - p.orbit.a * (1 + p.orbit.e) < least * h * .75 || q.orbit.a - p.orbit.a < least * h) return i;
    if (total / momentum(q.mass, q.orbit.a) > touching(p.orbit.a / q.orbit.a, p.mass / q.mass)) return i;
  }
  return -1;
}
