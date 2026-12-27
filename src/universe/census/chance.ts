// Seeded chance. A name is two 32-bit words, so a 64-bit name from the web fits.
// Each property has its own lane: a new property never shuffles the others.
import * as det from '../det';
export interface Name { hi: number; lo: number }

function mix(x: number) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return x ^ (x >>> 16);
}
const word = (n: Name, lane: number) => mix(mix(mix(n.lo ^ Math.imul(lane + 1, 0x9e3779b9)) ^ n.hi) + Math.imul(lane, 0x632be59b));

export const uniform = (n: Name, lane: number) => ((word(n, lane) >>> 0) + 0.5) / 4294967296;
export const child = (n: Name, lane: number): Name => ({ hi: word(n, 2 * lane + 0x10001) >>> 0, lo: word(n, 2 * lane + 0x10002) >>> 0 });

/** Inverse of the normal integral (Acklam's rational form, 1e-9). */
export function probit(p: number): number {
  if (p < 0.02425 || p > 0.97575) {
    const q = Math.sqrt(-2 * det.log(p < 0.5 ? p : 1 - p));
    const v = (((((-0.007784894002430293 * q - 0.3223964580411365) * q - 2.400758277161838) * q - 2.549732539343734) * q + 4.374664141464968) * q + 2.938163982698783) /
      ((((0.007784695709041462 * q + 0.3224671290700398) * q + 2.445134137142996) * q + 3.754408661907416) * q + 1);
    return p < 0.5 ? v : -v;
  }
  const q = p - 0.5, r = q * q;
  return (((((-39.69683028665376 * r + 220.9460984245205) * r - 275.9285104469687) * r + 138.3577518672690) * r - 30.66479806614716) * r + 2.506628277459239) * q /
    (((((-54.47609879822406 * r + 161.5858368580409) * r - 155.6989798598866) * r + 66.80131188771972) * r - 13.28068155288572) * r + 1);
}
export const normal = (n: Name, lane: number) => probit(uniform(n, lane));

/** Smooth noise in time, mean 0, spread 1: knots `tau` Gyr apart, value and slope continuous. */
export function flicker(n: Name, lane: number, t: number, tau: number) {
  const x = t / tau + uniform(n, lane), k = Math.floor(x), f = x - k;
  const w = f * f * f * (f * (6 * f - 15) + 10), at = (i: number) => normal({ hi: n.hi ^ Math.imul(i, 0x9e3779b1), lo: n.lo }, lane + 1);
  return (at(k) * (1 - w) + at(k + 1) * w) / Math.sqrt((1 - w) ** 2 + w * w);
}
/** The same noise for many times in a row: neighbouring knots are kept. */
export function wave(n: Name, lane: number, tau: number) {
  const shift = uniform(n, lane), at = (i: number) => normal({ hi: n.hi ^ Math.imul(i, 0x9e3779b1), lo: n.lo }, lane + 1);
  let k = NaN, a = 0, b = 0;
  return (t: number) => {
    const x = t / tau + shift, i = Math.floor(x), f = x - i;
    if (i !== k) { a = i === k + 1 ? b : at(i); b = at(i + 1); k = i; }
    const w = f * f * f * (f * (6 * f - 15) + 10);
    return (a * (1 - w) + b * w) / Math.sqrt((1 - w) ** 2 + w * w);
  };
}

export function poisson(mean: number, u: number) {
  if (mean > 60) return Math.max(0, Math.round(mean + Math.sqrt(mean) * normal({ hi: 0, lo: (u * 4294967296) >>> 0 }, 3)));
  let p = det.exp(-mean), s = p, k = 0;
  while (u > s && k < 200) { k++; p *= mean / k; s += p; }
  return k;
}
