import { MULBERRY_STEP } from '../core/random/mulberry';
import { cos, exp, log } from '../core/math/det';

const mix = (h: number) => { h = Math.imul(h ^ h >>> 16, 0x85ebca6b); h = Math.imul(h ^ h >>> 13, 0xc2b2ae35); return (h ^ h >>> 16) >>> 0; };
export const seedOf = (...words: number[]) => { let h = 0x9e3779b9; for (const w of words) h = mix(Math.imul(h ^ (w >>> 0), 0x9e3779b1) + 0x7f4a7c15 | 0); return h; };

export class Chance {
  private n = 0;
  constructor(private key: number) {}
  uniform() { return (mix(this.key + Math.imul(++this.n, MULBERRY_STEP) | 0) + .5) / 4294967296; }
  normal() { return Math.sqrt(-2 * log(this.uniform())) * cos(2 * Math.PI * this.uniform()); }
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
