/** The stars: 8785 real ones down to V 6.5 (Hipparcos, already in the engine), and fainter ones as numbers. */
import { HIPPARCOS_COUNT, HIPPARCOS_DATA } from '../../generated/hipparcos-data';
import { meanExtinctionV } from '../../makers/galaxy/scene/stellar/solar-neighbourhood';
import { clamp, dex, log10 } from '../light';
import { Chance, seedOf } from '../chance';
import { fromGalactic, toGalactic, type Equatorial } from './ephemeris';
import { starlightS10 } from './night';

export interface Star extends Equatorial { v: number; bv: number; /** Not in any catalogue: made up in the right number. */ madeUp?: true }
let real: Star[] | undefined;
/** Undoes tools/stars/hipparcos.py: V and B - V as seen, place of J2000. Brightest first. */
export function realStars(): readonly Star[] {
  if (real) return real;
  const bytes = Uint8Array.from(atob(HIPPARCOS_DATA), c => c.charCodeAt(0)), a = new Float32Array(bytes.buffer, 0, HIPPARCOS_COUNT * 5);
  return real = Array.from({ length: HIPPARCOS_COUNT }, (_, i) => {
    const [x, y, z, r, gr] = a.subarray(5 * i, 5 * i + 5) as unknown as [number, number, number, number, number], pc = Math.hypot(x, y, z), av = meanExtinctionV(pc / 1000, z / pc);
    const q = fromGalactic(Math.atan2(y, -x) * 180 / Math.PI, Math.asin(z / pc) * 180 / Math.PI);
    return { ...q, v: r + 5 * Math.log10(pc / 10) + .41 * gr - .01 + av, bv: (gr + .22) / 1.02 + av / 3.1 };
  }).sort((p, q) => p.v - q.v);
}

/** Stars over the whole sky brighter than V, log10. 5.0 and over: from the catalogue itself; 11.2: a million; 20: a thousand million
 * (Star counts and starlight, Springer 1973); 15 and 17.5 drawn between them. */
const COUNTS = [[4, 2.71], [5, 3.21], [6, 3.7], [6.5, 3.94], [8, 4.63], [9, 5.08], [10, 5.52], [11.2, 6], [12.5, 6.5], [15, 7.42], [17.5, 8.24], [20, 9]] as const;
export function log10Stars(v: number) {
  const n = COUNTS.length;
  let i = 1;
  while (i < n - 1 && COUNTS[i]![0] < v) i++;
  const [a, lo] = COUNTS[i - 1]!, [b, hi] = COUNTS[i]!;
  return lo + (hi - lo) * (v - a) / (b - a);
}
/** Mean of the Pioneer map over the whole sky, S10 blue. */
const MEAN_LIGHT = 86;
/** Stars a square degree brighter than V toward a direction: the whole sky's number shared by how bright the faint sky is there. Bright
 * stars lie more evenly than faint ones. OURS. */
export function starsPerDegree(v: number, lDeg: number, bDeg: number) {
  const light = Math.max(5, starlightS10(lDeg, bDeg)[0]) / MEAN_LIGHT, lean = clamp(.25 + .055 * (v - 5), .2, .85);
  return dex(log10Stars(v)) / 41253 * Math.pow(light, lean) * EVEN(lean);
}
/** Keeps the whole sky's number whatever the lean. */
const even = new Map<number, number>();
const EVEN = (lean: number) => {
  const key = Math.round(lean * 200);
  let k = even.get(key);
  if (k == null) {
    let sum = 0, all = 0;
    for (let b = -87.5; b < 90; b += 5) for (let l = 0; l < 360; l += 10) { const w = Math.cos(b * Math.PI / 180); all += w; sum += w * Math.pow(Math.max(5, starlightS10(l, b)[0]) / MEAN_LIGHT, key / 200); }
    even.set(key, k = all / sum);
  }
  return k;
};
/** Made-up stars from V `from` to `to` in a circle on the sky: right numbers and colours, wrong places. Cells of a degree, so that a star
 * stays where it is whatever the picture's frame. */
export function madeUpStars(centre: Equatorial, radiusDeg: number, from: number, to: number, seed = 1): Star[] {
  const out: Star[] = [], c = Math.cos(radiusDeg * Math.PI / 180), rad = Math.PI / 180;
  const cd = Math.cos(centre.decDeg * rad), sd = Math.sin(centre.decDeg * rad);
  for (let row = Math.max(-90, Math.floor(centre.decDeg - radiusDeg)); row < Math.min(90, centre.decDeg + radiusDeg); row++) {
    const s0 = Math.sin(row * rad), s1 = Math.sin((row + 1) * rad), n = Math.max(1, Math.round(360 * Math.cos((row + .5) * rad))), area = (s1 - s0) * 360 / rad / n;
    for (let k = 0; k < n; k++) {
      const ra0 = 360 * k / n, mid = { raDeg: ra0 + 180 / n, decDeg: row + .5 };
      const near = sd * Math.sin(mid.decDeg * rad) + cd * Math.cos(mid.decDeg * rad) * Math.cos((mid.raDeg - centre.raDeg) * rad);
      if (near < Math.cos(Math.min(180, radiusDeg + 1.1) * rad)) continue;
      const g = toGalactic(mid), few = starsPerDegree(from, g.lDeg, g.bDeg) * area, many = starsPerDegree(to, g.lDeg, g.bDeg) * area, chance = new Chance(seedOf(seed, row + 90, k)), count = chance.poisson(many - few);
      for (let i = 0; i < count; i++) {
        const u = few + (many - few) * chance.uniform();
        let lo = from, hi = to;
        for (let j = 0; j < 14; j++) { const m = (lo + hi) / 2; if (starsPerDegree(m, g.lDeg, g.bDeg) * area < u) lo = m; else hi = m; }
        const decDeg = Math.asin(s0 + (s1 - s0) * chance.uniform()) / rad, raDeg = ra0 + 360 / n * chance.uniform();
        const far = sd * Math.sin(decDeg * rad) + cd * Math.cos(decDeg * rad) * Math.cos((raDeg - centre.raDeg) * rad), bv = clamp(.75 + .4 * chance.normal(), -.2, 1.8);
        if (far >= c) out.push({ raDeg, decDeg, v: (lo + hi) / 2, bv, madeUp: true });
      }
    }
  }
  return out;
}
/** Light of all stars between two magnitudes, S10 a square degree: to take drawn stars out of the smooth glow. */
export function lightBetween(from: number, to: number, lDeg: number, bDeg: number) {
  let sum = 0;
  for (let v = from; v < to; v += .25) sum += (starsPerDegree(Math.min(to, v + .25), lDeg, bDeg) - starsPerDegree(v, lDeg, bDeg)) * dex(.4 * (10 - v - .125));
  return sum;
}
export const starsBrighter = (v: number) => realStars().filter(s => s.v < v).length;
export { log10 };
