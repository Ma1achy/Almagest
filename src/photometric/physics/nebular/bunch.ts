/**
 * Star formation comes in bursts within bursts: patches of about a kiloparsec that last some 30 Myr, holding smaller and
 * shorter ones down to single clouds (docs/objects/nebula-census.md section 3). A random field of place and time says how
 * many times more than usual is being born; it knows the galaxy's seed and kiloparsecs, never its record, so an edit moves nothing.
 *
 * ln(rate) is a sum of octaves of even strength, so pairs of births are commoner than chance by exp(sum VAR rho_k(r)), close to
 * r^-(VAR / ln 2) from the smallest to the largest patch: slope -0.55, between those of young stars in the SMC, LMC, M33 and M31
 * (-0.2, -0.4, -0.6, -1.0; Odekon 2008, SECONDHAND). One strength for every galaxy.
 */
import { CYCLE } from './chain';

/** Patch sizes, pc: largest first. */
export const PATCHES = [1024, 512, 256, 128, 64] as const;
/** Variance of ln(rate) in each octave. */
export const PATCH_VAR = 0.55;
/** These octaves count as the neighbourhood that sets how heavy a cluster may be: the law was measured over about a kpc and 10-100 Myr. */
export const WIDE = 2;
/** How long a patch of that size goes on forming stars, Myr: ages of LMC clusters differ by 3.3 S^0.33 (Efremov & Elmegreen 1998 ABS). */
export const patchMyr = (pc: number) => 3.3 * pc ** 0.33;
/** The pattern comes round once a cycle, as every slot's births do, so that a slot keeps its place in the queue. */
const STEPS = PATCHES.map(s => Math.max(2, Math.round(CYCLE / patchMyr(s))));

/** 32 mixed bits of four whole numbers. */
function mix(a: number, b: number, c: number, d: number) {
  let h = Math.imul(a ^ 0x5bd1e995, 0x9e3779b1) ^ Math.imul(b + 0x3c6ef372, 0x85ebca6b) ^ Math.imul(c + 0x27d4eb2f, 0xc2b2ae35) ^ Math.imul(d + 0x165667b1, 0x27d4eb2d);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d); h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return h ^ (h >>> 16);
}
/** Even numbers in (0, 1), a new one at each call: many quick tries for one slot. */
export function stream(seed: number, id: number) {
  let n = 0; const a = mix(seed, id, 0x51ed27, 0);
  return () => ((mix(a, id, ++n, 0x2545f491) >>> 0) + 0.5) / 4294967296;
}
/** Close to normal numbers on the corners of a grid: the sum of four even bytes, unit variance, to 3.5 sigma. */
const UNIT = Math.sqrt(12 / (4 * (256 * 256 - 1)));
const corner = (seed: number, i: number, j: number, k: number) => { const h = mix(seed, i, j, k); return ((h & 255) + (h >>> 8 & 255) + (h >>> 16 & 255) + (h >>> 24) - 510) * UNIT; };
/** The corners of the two widest octaves are asked for by every slot: kept for the last seed, 0.8 MB. */
const SIDE = 128, KEEP = 3;
let kept: { seed: number; v: Float64Array } | null = null;
function wideTable(seed: number) {
  if (kept?.seed === seed) return kept.v;
  const v = new Float64Array(WIDE * KEEP * SIDE * SIDE);
  for (let q = 0; q < v.length; q++) { const l = Math.floor(q / (SIDE * SIDE)); v[q] = corner(seed, q % SIDE - SIDE / 2, Math.floor(q / SIDE) % SIDE - SIDE / 2, l % KEEP + 256 * Math.floor(l / KEEP)); }
  kept = { seed, v };
  return v;
}
const fade = (t: number) => t * t * (3 - 2 * t);

// Each octave has its own axes and origin, so that no grid lines up with another.
const COS = PATCHES.map((p, o) => Math.cos(1 + 2.4 * o) * 1000 / p), SIN = PATCHES.map((p, o) => Math.sin(1 + 2.4 * o) * 1000 / p);
/** One octave, unit variance everywhere. x, y in kpc in the disc (turning with the arms); cycle: time in cycles, 0-1. */
function octave(seed: number, o: number, x: number, y: number, cycle: number) {
  const n = STEPS[o]!, u = COS[o]! * x - SIN[o]! * y + 19.7 * o, v = SIN[o]! * x + COS[o]! * y - 7.3 * o, w = cycle * n;
  const i = Math.floor(u), j = Math.floor(v), k = Math.floor(w) % n, m = (k + 1) % n, a = fade(u - i), b = fade(v - j), d = fade(w - Math.floor(w)), a0 = 1 - a, b0 = 1 - b, d0 = 1 - d;
  const size = Math.sqrt((a0 * a0 + a * a) * (b0 * b0 + b * b) * (d0 * d0 + d * d)), p = i + SIDE / 2, q = j + SIDE / 2;
  if (o < WIDE && p >= 0 && q >= 0 && p < SIDE - 1 && q < SIDE - 1) {
    const t = wideTable(seed), l = ((o * KEEP + k) * SIDE + q) * SIDE + p, h = ((o * KEEP + m) * SIDE + q) * SIDE + p;
    return (d0 * (b0 * (a0 * t[l]! + a * t[l + 1]!) + b * (a0 * t[l + SIDE]! + a * t[l + SIDE + 1]!)) + d * (b0 * (a0 * t[h]! + a * t[h + 1]!) + b * (a0 * t[h + SIDE]! + a * t[h + SIDE + 1]!))) / size;
  }
  const c = k + 256 * o, e = m + 256 * o;
  return (d0 * (b0 * (a0 * corner(seed, i, j, c) + a * corner(seed, i + 1, j, c)) + b * (a0 * corner(seed, i, j + 1, c) + a * corner(seed, i + 1, j + 1, c)))
    + d * (b0 * (a0 * corner(seed, i, j, e) + a * corner(seed, i + 1, j, e)) + b * (a0 * corner(seed, i, j + 1, e) + a * corner(seed, i + 1, j + 1, e)))) / size;
}
/** Births over the usual there and then, mean 1, by octaves [from, to). */
export function burst(seed: number, x: number, y: number, myr: number, from = 0, to: number = PATCHES.length) {
  const cycle = myr / CYCLE - Math.floor(myr / CYCLE); let sum = 0;
  for (let o = from; o < to; o++) sum += octave(seed, o, x, y, cycle);
  return Math.exp(Math.sqrt(PATCH_VAR) * sum - PATCH_VAR / 2 * (to - from));
}
