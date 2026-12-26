/**
 * The land under the old clouds (cloud/planet-clouds-4), which read the first version of planet-surfaces (planet-surfaces-1): the maps of its land.ts, and the colours
 * of its own ground (src/render.rs, Scene::ground, kind 0) with the noise they need (src/noise.rs), line by line. Kilometres where that program had them.
 */
import type { V3 } from './planet-surfaces/core.ts';
import { FIELDS, WORLDS, macro, prepare } from './planet-surfaces-1/worlds.ts';

/** Six numbers a place, by longitude and latitude, north row first: height m, relief, sea-level temperature K, rain m a year, sand, share of land. `from`, `to`: rows of it. */
export function cloudLand(wide: number, from = 0, to = wide / 2): Float32Array<ArrayBuffer> {
  const W = wide, H = W / 2, w = prepare(WORLDS.earth), o = new Float64Array(FIELDS), out = new Float32Array(W * (to - from) * 6);
  for (let y = from; y < to; y++) for (let x = 0; x < W; x++) {
    const la = Math.PI / 2 - Math.PI * (y + 0.5) / H, lo = 2 * Math.PI * (x + 0.5) / W - Math.PI;
    macro(w, [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)], o);
    out.set([o[0]!, o[1]!, o[2]!, o[3]!, o[5]!, o[7]!], ((y - from) * W + x) * 6);
  }
  return out;
}

const f = Math.fround;
function hash(x: number, y: number, z: number, s: number): number {
  let h = Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841) ^ Math.imul(z, 0xcb1ab31f) ^ Math.imul(s, 0x9e3779b9);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); return (h ^ (h >>> 15)) >>> 0;
}
const g = (h: number, x: number, y: number, z: number) => ((h & 1023) * (2 / 1023) - 1) * x + ((h >>> 10 & 1023) * (2 / 1023) - 1) * y + ((h >>> 20 & 1023) * (2 / 1023) - 1) * z;
/** Gradient noise, mean 0, variance 0.45. */
export function grain(p: V3, s: number): number {
  const i = Math.floor(p[0]), j = Math.floor(p[1]), k = Math.floor(p[2]), x = f(p[0] - i), y = f(p[1] - j), z = f(p[2] - k);
  const w = (t: number) => t * t * t * (t * (t * 6 - 15) + 10), u = w(x), v = w(y), q = w(z), l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (a: number, b: number, d: number) => g(hash(i + a, j + b, k + d, s), x - a, y - b, z - d);
  return 3.52 * l(l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v), l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v), q);
}
/** Octaves of wavelength `long` down to `cut`, amplitude as the wavelength to the power h. */
export function octaves(p: V3, long: number, short: number, cut: number, h: number, s: number): number {
  let l = long, sum = 0, tot = 0, a = 1;
  const k = Math.exp(Math.log(2.03) * -h);
  for (let o = 0; l >= short; o++) {
    tot += a * a; const w = Math.min(Math.max((l / cut - 1.6) / 1.6, 0), 1);
    if (w > 0) sum += a * w * grain([p[0] / l + 17.3 * o, p[1] / l - 9.1 * o, p[2] / l + 4.7 * o], s + o * 131);
    a *= k; l /= 2.03;
  }
  return sum / Math.sqrt(Math.max(tot, 1e-9));
}
const smooth = (a: number, b: number, x: number) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); }, mix = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp = (x: readonly [number, number, number, number], l: number) => { const i = l < 0.5 ? 0 : l < 0.6 ? 1 : 2; return x[i]! + (x[i + 1]! - x[i]!) * Math.min(Math.max((l - [0.40, 0.50, 0.60, 0.70][i]!) / 0.1, -0.2), 1); };

/** The two grains of the ground at a place of the unit sphere, seen by a pixel `foot` km wide. */
export const grains = (d: V3, r: number, foot: number): [number, number] => { const pk: V3 = [d[0] * r, d[1] * r, d[2] * r]; return [octaves(pk, 60, 0.05, foot, 0.55, 301), octaves(pk, 9, 0.05, foot, 0.4, 311)]; };
/** What the coast's grain adds to the map's height, m. */
export const coastal = (mapM: number, n1: number) => Math.abs(mapM) < 700 ? 90 * n1 * (1 - Math.abs(mapM) / 700) : 0;
/** Share of light that dry ground sends back at wavelengths `um`: soil, grass, trees by rain and warmth, snow. `h` m, `sea` K at sea level, `wet` m of rain a year. */
export function groundSent(h: number, sea: number, wet: number, n1: number, n2: number, um: readonly number[], bare = 0): number[] {
  const tl = sea - 6.5e-3 * Math.max(h, 0), rain = wet * Math.max(1 + 0.25 * n1, 0.2);
  const snow = smooth(272.5, 266, tl + 2 * n1), green = smooth(0.30, 1, rain) * smooth(268, 280, tl), trees = green * smooth(0.8, 2, rain + 0.3 * n2);
  return um.map(lm => {
    const soil = lerp([0.085, 0.165, 0.30, 0.36], lm) * (1 + 0.10 * n1 + 0.06 * n2), gp = Math.exp(-(((lm - 0.552) / 0.03) ** 2)), grass = lerp([0.030, 0.060, 0.065, 0.10], lm) * (1 + 0.15 * n2) + 0.035 * gp, tree = lerp([0.018, 0.026, 0.026, 0.055], lm) + 0.018 * gp;
    const a = mix(mix(soil, grass, green), tree, trees * (1 - bare)), b = mix(a, lerp([0.10, 0.125, 0.15, 0.17], lm) * (1 + 0.2 * n2), Math.min(bare, 1) * 0.8);
    return mix(b, lerp([0.80, 0.82, 0.80, 0.77], lm), snow);
  });
}
