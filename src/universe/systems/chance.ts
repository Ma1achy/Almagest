/** Numbers by address: value = f(key, stream, index, draw). No state and no order, so a new draw never changes an old one. Same bits everywhere (det.ts). */
import { pcg4d } from '../../core/random/rng';
import * as det from '../det';
import { tape } from '../../core/tape';

export const S = { stars: 1, giant: 2, inner: 3, outer: 4, planet: 5, orbit: 6, spin: 7, moon: 8, ring: 9, belt: 10, comet: 11, air: 12, plane: 13, dead: 14, twin: 15 } as const;
const NAMES = ['', ...Object.keys(S)];

export class Chance {
  constructor(readonly lo: number, readonly hi = 0) {}
  /** Evenly in (0, 1), neither end included. */
  u(stream: number, index = 0, draw = 0): number {
    const v = (pcg4d(this.lo, this.hi, (stream << 20 | index) >>> 0, draw >>> 2)[draw & 3]! + .5) / 4294967296;
    return tape ? tape.draw('system.' + NAMES[stream], this.lo + ':' + this.hi + ':' + index + ':' + draw, v) : v;
  }
  /** Of the normal distribution, by its inverse (Acklam's fit, 1e-9). */
  n(stream: number, index = 0, draw = 0): number { return normal(this.u(stream, index, draw)); }
  child(stream: number, index: number): Chance { const w = pcg4d(this.lo, this.hi, (stream << 20 | index) >>> 0, 0xc0de); return new Chance(w[0], w[1]); }
}
const horner = (c: readonly number[], x: number) => c.reduce((s, k) => s * x + k, 0);
const A = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.3577518672690, -30.66479806614716, 2.506628277459239];
const B = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572, 1];
const C = [-.007784894002430293, -.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
const D = [.007784695709041462, .3224671290700398, 2.445134137142996, 3.754408661907416, 1];
export function normal(p: number): number {
  if (p < .02425 || p > .97575) { const q = Math.sqrt(-2 * det.log(Math.min(p, 1 - p))), v = horner(C, q) / horner(D, q); return p < .5 ? v : -v; }
  const q = p - .5, r = q * q;
  return horner(A, r) * q / horner(B, r);
}
export function poisson(u: number, mean: number, most = 64): number {
  let p = det.exp(-mean), c = p, k = 0;
  while (u > c && k < most) { k++; p *= mean / k; c += p; }
  return k;
}
export const rayleigh = (u: number, sigma: number) => sigma * Math.sqrt(-2 * det.log(1 - u));
/** dN / dln x goes as x^slope between the ends. */
export const power = (u: number, lo: number, hi: number, slope: number) => {
  if (Math.abs(slope) < 1e-9) return lo * det.pow(hi / lo, u);
  const a = det.pow(lo, slope), b = det.pow(hi, slope);
  return det.pow(a + u * (b - a), 1 / slope);
};
export const ten = (x: number) => det.exp(x * 2.302585092994046);
export const lg = (x: number) => det.log(x) / 2.302585092994046;
export const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Angle with this cosine, 0 to pi: halving, so that every machine gives the same bits. */
export function acos(c: number): number {
  let lo = 0, hi = Math.PI;
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (det.cos(m) > c) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
