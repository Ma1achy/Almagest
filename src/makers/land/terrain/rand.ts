import { cos, exp, log, sin } from '../../../core/math/det';
import { tape } from '../../../core/tape/writer';
import type { Vector3 } from '../../../core/math/vec';

export class Rand {
  constructor(public s: number) { this.s = s | 0; }
  private advance() {
    this.s = Math.imul(this.s, 0x2c9277b5) + 0x3c6ef35f | 0;
  }
  u(): number {
    this.advance();
    let h = this.s;
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
    h = Math.imul(h ^ (h >>> 15), 0x4cf5ad43);
    const v = ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    return tape ? tape.draw('rand', String(this.s), v) : v;
  }
  skip(times: number): void { for (let k = 0; k < times; k++) this.advance(); }
  n(): number { return Math.sqrt(-2 * log(1 - this.u())) * cos(2 * Math.PI * this.u()); }
  dir(): Vector3 { const z = 2 * this.u() - 1, a = 2 * Math.PI * this.u(), r = Math.sqrt(1 - z * z); return [r * cos(a), r * sin(a), z]; }
  poisson(m: number): number {
    if (m > 60) return Math.max(0, Math.round(m + Math.sqrt(m) * this.n()));
    const l = exp(-m);
    let k = 0;
    for (let p = this.u(); p > l; p *= this.u()) k++;
    return k;
  }
}
