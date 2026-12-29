// Seeded chance. A name is two 32-bit words, so a 64-bit name from the web fits.
// Each property has its own lane: a new property never shuffles the others.
export interface Name { hi: number; lo: number }

const mix = stirSky;
const word = (n: Name, lane: number) => mix(mix(mix(n.lo ^ Math.imul(lane + 1, 0x9e3779b9)) ^ n.hi) + Math.imul(lane, 0x632be59b));

export const uniform = (n: Name, lane: number) => ((word(n, lane) >>> 0) + 0.5) / 4294967296;
export const child = (n: Name, lane: number): Name => ({ hi: word(n, 2 * lane + 0x10001) >>> 0, lo: word(n, 2 * lane + 0x10002) >>> 0 });

export { probit };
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
import { probit, stirSky } from '../../core/stirs';
