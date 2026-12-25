/**
 * Seeded chance for one picture. A number belongs to (seed, frame, pixel, draw), never to a running stream, so a crop, another
 * order or another machine gives the same electrons. Only + - * / and our own exp, log, sin (universe/det.ts) are used.
 */
import { cos, exp, log } from '../universe/det';

const mix = (h: number) => { h = Math.imul(h ^ h >>> 16, 0x85ebca6b); h = Math.imul(h ^ h >>> 13, 0xc2b2ae35); return (h ^ h >>> 16) >>> 0; };
export const seedOf = (...words: number[]) => { let h = 0x9e3779b9; for (const w of words) h = mix(Math.imul(h ^ (w >>> 0), 0x9e3779b1) + 0x7f4a7c15 | 0); return h; };

export class Chance {
  private n = 0;
  constructor(private key: number) {}
  /** Above 0, under 1. */
  uniform() { return (mix(this.key + Math.imul(++this.n, 0x6d2b79f5) | 0) + .5) / 4294967296; }
  normal() { return Math.sqrt(-2 * log(this.uniform())) * cos(2 * Math.PI * this.uniform()); }
  /** Electrons counted when `mean` are due. Up to 30 by adding up chances; above, the rounded normal with its skew (error of the
   * spread under 1 % at 30, less above). */
  poisson(mean: number): number {
    if (!(mean > 0)) return 0;
    if (mean < 30) {
      const u = this.uniform();
      let p = exp(-mean), sum = p, k = 0;
      while (u > sum && k < 200) { p *= mean / ++k; sum += p; }
      return k;
    }
    const z = this.normal();
    return Math.max(0, Math.round(mean + Math.sqrt(mean) * z + (z * z - 1) / 6));
  }
}
