// One galaxy, from its name, the growth of its halo and the time asked for.
//
//   halo growth -> star formation history -> stars, metals, gas, dust, black hole
//   -> size, bulge, disc, bar, arms, mergers
//
// Every number follows from one past, so none can disagree with another. The
// past is worked out on a fixed ladder of 64 cosmic times, never on one that
// depends on the question: asked at any time, in any order, near or far, a
// galaxy is the same. Constants in LAW were fitted as docs/galaxy-census.md says.
import * as det from '../det';
import { discTransmission, GAS_TO_DISC } from './attenuation';
import { ageAt, BARYONS, expansion, FURTHEST_GYR, HUBBLE_GYR, r200, redshiftAt, v200 } from './cosmos';
import type { GalaxyCauses } from '../common';
import { coldGas, h2DepleteGyr } from './gas';
import { child, poisson, flicker, normal, uniform, wave, type Name } from './chance';
import { BAND_NAMES, lightSince, METALS, NB, NM, REDDENING, type Band } from './starlight';

export const LAW = {
  /** Gas given back by dying stars (Chabrier stars). */
  returned: 0.41,
  // Share of infalling gas made into stars: 2 e / ((M/M1)^-b + (M/M1)^c); each constant drifts with z/(1+z).
  // Form: Moster, Naab & White (2018).
  m1: 11.008, m1z: 1.867, m1y: 1.113, e0: 0.242, ez: 0.603, b0: 1.347, bz: 0.635, by: -1.363, c0: 0.52, cz: 0.748,
  /** Webb finds more early galaxies than infall alone explains: extra efficiency, dex, reached by z = 9. Cause unknown. */
  early: 0.966,
  own: 0.12, slow: 0.16, slowGyr: 1.2, fast: 0.2, fastGyr: 0.06, growthSpread: 0.22,
  // A halo above its own mass limit keeps its gas hot and star formation dies down.
  quiet: 12.168, quietZ: 0.137, quietSpread: 0.319, quietGyr: 0.324,
  // Satellites: a wait, then a fast end (Wetzel et al. 2013).
  wait: 3.263, waitMass: -0.148, waitZ: -1.0, endGyr: 0.6,
  // Discs follow their halo.
  size: 0.0205, sizeZ: 0.05, sizeSpread: 0.17, sizeTop: 13.2,
  dense: 0.5, puff: 0.3, inward: 0.22, destroy: 1.0, icl: 0.438,
  /** Sinking of satellites, over the published time. */
  sink: 1.3, barTop: 0.62, dustScale: 1,
};

// --- halo growth ---------------------------------------------------------------
/** M(z). `slope` is dM/dt in Msun/yr. */
export interface Path {
  causes?: GalaxyCauses;
  mass(z: number): number; slope(z: number): number;
  /** Closed form, when there is one: (M/1e12)^-0.1 = at + pull reach(z). The ladder then needs no powers. */
  law?: { at: number; pull: number; speed: number };
}

// Mean growth of Fakhouri, Ma & Boylan-Kolchin (2010) has a closed form:
// (M/1e12)^-0.1 is linear in 1.11 z - 0.11 ln(1+z), because the expansion rate cancels.
const PULL = 46.1e-12 * HUBBLE_GYR * 1e9 * 0.1;
let paceZ = NaN, paceV = 0;
// source: PRIOR, the published growth law read on past today: it comes to a halt by itself at 1.11 z = -1, some 50 Gyr after the start, as haloes do in simulations of the far future (Busha and others 2005).
const HALT = -1 / 1.11;
const quicker = (z: number) => z > HALT ? 1 + 1.11 * z : 0;
const pace = (z: number) => z === paceZ ? paceV : (paceV = quicker(paceZ = z) * expansion(z));
const reach = (z: number) => { const x = z > HALT ? z : HALT; return 1.11 * x - 0.11 * det.log1p(x); };
// source: PRIOR, laws fitted against redshift are held at today's value after today.
const held = (z: number) => z < -1e-9 ? 0 : z;
/** The path through mass `m` at redshift `z`, growing `speed` times the mean. */
export function haloPath(m: number, z: number, speed = 1, causes?: GalaxyCauses): Path {
  const at = det.pow(m / 1e12, -0.1) - speed * PULL * reach(z);
  const root = (x: number) => 1 / Math.max(0.35, at + speed * PULL * reach(x));
  return { ...causes && { causes }, law: { at, pull: speed * PULL, speed }, mass: x => 1e12 * tenPower(root(x)), slope: x => { const y = root(x); return speed * 46.1 * tenPower(y) * y * pace(x); } };
}
/** A halo's own speed of growth: early or late formers. */
export const growthSpeed = (n: Name) => det.exp(LAW.growthSpread * normal(n, 0) - LAW.growthSpread ** 2 / 2);
/** Growth given from outside, as log10 mass at rising cosmic times (Gyr): the web's own trees. */
export function tablePath(times: ArrayLike<number>, logMass: ArrayLike<number>): Path {
  const n = times.length;
  const seek = (z: number) => { const t = ageAt(z); let i = 0; while (i < n - 2 && times[i + 1]! < t) i++; return { t, i }; };
  const rate = (i: number) => n < 2 ? 0 : (logMass[i + 1]! - logMass[i]!) / det.log(times[i + 1]! / times[i]!);
  const mass = (z: number) => { const { t, i } = seek(z); return det.pow(10, logMass[i]! + rate(i) * det.log(Math.max(t, 0.05) / times[i]!)); };
  return { mass, slope: z => { const { t, i } = seek(z); return Math.max(0, mass(z) * Math.LN10 * rate(i) / (Math.max(t, 0.05) * 1e9)); } };
}

// --- the time ladder -------------------------------------------------------------
// Haloes fall in on 64 fine rungs, equal in ln(1+z) from z = 20; their dice hang on these. Stars grow on wider
// ones, single since z = 0.6 and double before: none longer than 0.9 Gyr, and the answer within 0.01 dex.
const FALLS = 64, TOP = det.log(21), DX = TOP / FALLS, LATE = 10;
const FZ = Float64Array.from({ length: FALLS + 1 }, (_, k) => det.expm1(TOP - k * DX)), FT = FZ.map(ageAt);
const FM = Float64Array.from({ length: FALLS }, (_, k) => redshiftAt((FT[k]! + FT[k + 1]!) / 2));
const TO_TODAY = LATE + (FALLS - LATE) / 2, TODAY_GYR = FT[FALLS]!, AFTER = 96;
export const STEPS = TO_TODAY + AFTER;
const AFTER_GYR = (FURTHEST_GYR - TODAY_GYR) / AFTER;
const Z = Float64Array.from({ length: STEPS + 1 }, (_, k) => k > TO_TODAY ? redshiftAt(TODAY_GYR + (k - TO_TODAY) * AFTER_GYR) : FZ[k <= TO_TODAY - LATE ? 2 * k : k + FALLS - TO_TODAY]!);
const T = Z.map(ageAt);
const TM = Float64Array.from({ length: STEPS }, (_, k) => (T[k]! + T[k + 1]!) / 2), ZM = TM.map(redshiftAt);
/** The rung that holds redshift z. */
const rungOf = (z: number) => {
  if (z < -1e-9) return Math.min(STEPS, TO_TODAY + Math.max(1, Math.ceil((ageAt(z) - TODAY_GYR) / AFTER_GYR - 1e-9)));
  const x = (TOP - det.log1p(z)) / DX - 1e-9, late = FALLS - LATE; return Math.min(TO_TODAY, Math.max(1, Math.ceil(x > late ? x - late + late / 2 : x / 2)));
};
/** Edges of the ladder, Gyr after the start. */
export const TIMES: ArrayLike<number> = T;

// What each rung needs of time alone, so that a galaxy pays for it once.
const REACH_MID = ZM.map(reach), REACH_END = Z.map(reach), PACE_MID = ZM.map(z => quicker(z) * expansion(z)), LN1Z = ZM.map(det.log1p);
/** ln of r200 and v200 (kpc, km/s) for a halo of 1 Msun. */
const lnR1 = (z: number) => det.log(r200(1, z)), lnV1 = (z: number) => det.log(v200(1, z));
const LNR1 = ZM.map(lnR1), LNV1 = ZM.map(lnV1), LNTURB = ZM.map(z => det.log(1.2 / (5 * gasSpread(z))));
const LN12 = det.log(1e12), LN10 = Math.LN10, ten = (x: number) => det.exp(LN10 * x);
/** Terms of `efficiency` at a redshift: scale, ln mass of the turn, the two slopes. They hang on LAW. */
function bend(zAsked: number) {
  const z = held(zAsked), a = z / (1 + z), rise = Math.max(0, Math.min(1, (z - 3) / 6));
  return { e: 2 * Math.max(0, LAW.e0 + LAW.ez * a) * det.pow(10, LAW.early * rise), m: LN10 * (LAW.m1 + LAW.m1z * a + LAW.m1y * a * a), b: LAW.b0 + LAW.bz * a + LAW.by * a * a, c: LAW.c0 + LAW.cz * a };
}
let bendZ = NaN, bendQ: ReturnType<typeof bend>;
/** `bend` for the redshift asked last: a cell shares one. */
const bendAt = (z: number) => z === bendZ ? bendQ : (bendQ = bend(bendZ = z));
const bent = (lnM: number, q: ReturnType<typeof bend>) => { const x = lnM - q.m; return q.e / (det.exp(-q.b * x) + det.exp(q.c * x)); };
let rungs: { bend: ReturnType<typeof bend>[]; limit: Float64Array; size: Float64Array } | undefined;
const ladder = () => rungs ??= { bend: Array.from(ZM, bend), limit: Z.map(z => det.exp((LN10 * (LAW.quiet + LAW.quietZ * Math.min(held(z), 4)) - LN12) / 10)), size: ZM.map((_, k) => det.log(LAW.size) + LAW.sizeZ * LN1Z[k]! + LNR1[k]!) };
// (M/1e12)^0.1 at the middle and end of each rung, and the slope at the middle: the last path climbed.
const YM = new Float64Array(STEPS), YE = new Float64Array(STEPS + 1), LY = new Float64Array(STEPS), SLOPE = new Float64Array(STEPS);
function climb(path: Path, steps: number) {
  const l = path.law;
  if (l) {
    const f = l.speed * 46.1;
    YE[0] = 1 / Math.max(0.35, l.at + l.pull * REACH_END[0]!);
    for (let k = 0; k < steps; k++) {
      const y = 1 / Math.max(0.35, l.at + l.pull * REACH_MID[k]!), y2 = y * y, y4 = y2 * y2;
      YM[k] = y; YE[k + 1] = 1 / Math.max(0.35, l.at + l.pull * REACH_END[k + 1]!); LY[k] = det.log(y); SLOPE[k] = f * y4 * y4 * y2 * y * PACE_MID[k]!;
    }
  } else {
    YE[0] = det.pow(path.mass(Z[0]!) / 1e12, 0.1);
    for (let k = 0; k < steps; k++) { LY[k] = 0.1 * det.log(path.mass(ZM[k]!) / 1e12); YM[k] = det.exp(LY[k]!); YE[k + 1] = det.pow(path.mass(Z[k + 1]!) / 1e12, 0.1); SLOPE[k] = path.slope(ZM[k]!); }
  }
}
const tenPower = (y: number) => { const y2 = y * y, y4 = y2 * y2; return y4 * y4 * y2; };

export function efficiency(m: number, z: number) {
  return bent(det.log(m), bendAt(z));
}

/** Main sequence of star formation, Popesso et al. (2023): log Msun/yr, against mass and cosmic time. */
export function mainSequence(logM: number, cosmicGyr: number) {
  const t = Math.min(cosmicGyr, TODAY_GYR), m = Math.max(8.5, Math.min(11.5, logM)), s = (4.722 - 0.034 * t) * m - 0.1925 * m * m - 26.134 + 0.20 * t;
  return s + (logM < 8.5 ? logM - 8.5 : 0);
}
// ln(1 + e^x) with its slope, cubic between knots: 1e-10.
const SOFT = 4096, SOFT_W = 40, SOFT_H = 2 * SOFT_W / SOFT, SP = new Float64Array(SOFT + 1), SD = new Float64Array(SOFT + 1);
for (let i = 0; i <= SOFT; i++) { const x = -SOFT_W + i * SOFT_H; SP[i] = det.log1p(det.exp(x)); SD[i] = SOFT_H / (1 + det.exp(-x)); }
function softplus(x: number) {
  const u = (x + SOFT_W) / SOFT_H;
  if (!(u >= 0 && u < SOFT)) return x > 0 ? x : 0;
  const i = u | 0, f = u - i, a = SP[i]!, b = SP[i + 1]!, p = SD[i]!, q = SD[i + 1]!;
  return a + f * (p + f * (3 * (b - a) - 2 * p - q + f * (2 * (a - b) + p + q)));
}
/** Oxygen, 12+log(O/H), from mass and star formation (Curti et al. 2020); lower above z = 3 (Curti et al. 2024). */
export function oxygen(logM: number, logSfr: number, z: number) {
  const x = logM - (10.11 + 0.56 * Math.max(-2.5, logSfr));
  return Math.max(6.6, 8.779 - 0.31 / 2.1 / LN10 * softplus(-2.1 * LN10 * x) - 0.04 * Math.min(held(z), 3) - 0.10 * Math.max(0, Math.min(z, 10) - 3));
}
export const SOLAR_OH = 8.69;

// Mean stars of a halo, from this same law without chance: what a satellite brings along.
let mean: Float64Array | undefined;
const HM = 60, HM0 = 8.5, HMD = 0.1;
/** After a change of LAW. */
export function forgetMeans() { mean = undefined; rungs = undefined; bendZ = NaN; }
function meanStars(m: number, z: number) {
  if (!mean) {
    mean = new Float64Array(HM * (FALLS + 1));
    for (let i = 0; i < HM; i++) for (let k = 4; k <= FALLS; k += 4) {
      const p = haloPath(det.pow(10, HM0 + i * HMD), FZ[k]!);
      let s = 1;
      for (let j = 0; j < k; j++) {
        const zm = (FZ[j]! + FZ[j + 1]!) / 2, h = p.mass(zm);
        if (det.log10(h) > LAW.quiet + LAW.quietZ * Math.min(zm, 4)) break;
        s += BARYONS * p.slope(zm) * efficiency(h, zm) * (1 - LAW.returned) * (FT[j + 1]! - FT[j]!) * 1e9;
      }
      for (let q = 0; q < 4; q++) mean[i + HM * (k - q)] = det.log10(s);
    }
  }
  const x = Math.max(0, Math.min(HM - 1.001, (det.log10(m) - HM0) / HMD)), i = Math.floor(x);
  const k = Math.max(1, Math.min(FALLS, Math.ceil((TOP - det.log1p(z)) / DX)));
  return det.exp(LN10 * (mean[i + HM * k]! * (1 - x + i) + mean[i + 1 + HM * k]! * (x - i)));
}

// --- things that fall in ---------------------------------------------------------
// Halo mergers per redshift (Fakhouri et al. 2010), in mass-ratio bins 0.4 dex wide.
const EDGE = Array.from({ length: 16 }, (_, j) => det.pow(10, -0.4 * j));
const RATE = EDGE.slice(1).map((low, j) => {
  let s = 0;
  for (let i = 0; i < 40; i++) { const x = low * det.pow(EDGE[j]! / low, (i + 0.5) / 40); s += det.pow(x, -0.995) * det.exp(det.pow(x / 9.72e-3, 0.263)); }
  return 0.0104 * s * det.log(EDGE[j]! / low) / 40;
});
// Redshift inside a fine rung: cubic through its ends with their slopes, 1e-7.
const FD = FZ.map(z => -(1 + z) * expansion(z) / HUBBLE_GYR);
function redshiftOn(k: number, t: number) {
  const h = FT[k + 1]! - FT[k]!, f = (t - FT[k]!) / h, a = FZ[k]!, b = FZ[k + 1]!, p = FD[k]! * h, q = FD[k + 1]! * h;
  return a + f * (p + f * (3 * (b - a) - 2 * p - q + f * (2 * (a - b) + p + q)));
}
const FEND = FZ.map(reach), FMID = FM.map(reach);
const brisk = (path: Path, k: number) => path.law ? det.exp(-1.33 * det.log(Math.max(0.35, path.law.at + path.law.pull * FMID[k]!))) : det.exp(0.133 * det.log(path.mass(FM[k]!) / 1e12));
const HUB = FM.map(expansion);
const GROW = Float64Array.from({ length: FALLS }, (_, k) => det.pow(1 + FM[k]!, 0.0993) * (FZ[k]! - FZ[k + 1]!));
export interface Arrival { name: Name; /** Its number among this halo's arrivals, for good: an address. */ slot: number; ratio: number; halo: number; z: number; t: number; merges: number; turn: number }
/** Every halo that falls into this one before `until` (Gyr), down to a mass ratio of 10^(-0.4 bins).
 * `least` leaves out smaller haloes, `keep` a random share, `alive` those merged by `until`; none changes the others. */
export function arrivals(n: Name, path: Path, until: number, { bins = 4, from = 0.8, least = 0, keep = 1, alive = false } = {}): Arrival[] {
  return gather(n, path, until, bins, from, least, keep, alive);
}
/** One arrival by its place in the list: rung k, mass bin j, and its own chance. None if it comes after `until` or merges outside (over, late]. */
function arrive(n: Name, path: Path, k: number, j: number, slot: number, until = Infinity, over = -Infinity, late = Infinity): Arrival | undefined {
  const l = path.law, hi = EDGE[j]!, lo = EDGE[j + 1]!, c = child(n, slot), t = FT[k]! + uniform(c, 1) * (FT[k + 1]! - FT[k]!), ratio = 1 / (1 / lo - uniform(c, 0) * (1 / lo - 1 / hi));
  if (t >= until) return undefined;
  // sinking time: Boylan-Kolchin, Ma & Quataert (2008)
  const turn = 0.3 + 0.6 * uniform(c, 2), merges = t + LAW.sink * 0.216 * 0.1 * HUBBLE_GYR / HUB[k]! * det.exp(1.9 * turn - 1.3 * det.log(ratio)) / det.log(1 + 1 / ratio);
  if (merges > late || merges <= over) return undefined;
  const zi = redshiftOn(k, t), halo = ratio * (l ? 1e12 * tenPower(1 / Math.max(0.35, l.at + l.pull * (FEND[k]! + (zi - FZ[k]!) * 1.11 - 0.11 * det.log((1 + zi) / (1 + FZ[k]!))))) : path.mass(zi));
  return { name: child(c, 3), slot, ratio, halo, z: zi, t, merges, turn };
}
/** The arrival with this slot, without listing the others; nothing if the halo has none there. */
export function arrivalAt(n: Name, path: Path, slot: number): Arrival | undefined {
  const lane = Math.floor(slot / 4096) - 4096, i = slot % 4096, k = lane >> 6, j = lane & 63;
  if (lane < 0 || k >= FALLS || j >= RATE.length || FT[k + 1]! < 0.8) return undefined;
  const near = brisk(path, k & ~3), next = brisk(path, Math.min(FALLS - 1, (k & ~3) + 4)), few = (near + (next - near) * (k & 3) / (k < 60 ? 4 : 3)) * GROW[k]! * (path.causes?.mergers ?? 1) * RATE[j]!, u = uniform(n, 4096 + lane);
  return u > 1 - few && i < poisson(few, u) ? arrive(n, path, k, j, slot) : undefined;
}
function gather(n: Name, path: Path, until: number, bins: number, from: number, least: number, keep: number, alive: boolean, late = Infinity): Arrival[] {
  const out: Arrival[] = [], l = path.law;
  let block = -1, near = 0, next = 0;
  for (let k = 0; k < FALLS; k++) {
    if (FT[k]! >= until) break;
    if (FT[k + 1]! < from) continue;
    // the rate goes as M^0.133: read at every fourth rung, straight lines between
    if (k >> 2 !== block) { near = k >> 2 === block + 1 && next ? next : brisk(path, k & ~3); next = brisk(path, Math.min(FALLS - 1, (k & ~3) + 4)); block = k >> 2; }
    const top = least ? l ? 1e12 * tenPower(1 / Math.max(0.35, l.at + l.pull * FEND[k + 1]!)) : path.mass(FZ[k + 1]!) : 0;
    const rate = (near + (next - near) * (k & 3) / (k < 60 ? 4 : 3)) * GROW[k]! * (path.causes?.mergers ?? 1);
    for (let j = 0; j < bins; j++) {
      if (EDGE[j]! * top < least) break;
      const lane = 4096 + 64 * k + j, few = rate * RATE[j]!, u = uniform(n, lane);
      if (u <= 1 - few) continue;          // none: exp(-few) is never less
      const count = poisson(few, u);
      for (let i = 0; i < count; i++) {
        const slot = lane * 4096 + i;
        if (keep < 1 && uniform(n, slot) > keep) continue;
        const a = arrive(n, path, k, j, slot, until, alive ? until : -Infinity, late);
        if (!a || a.halo < least) continue;
        out.push(a);
      }
    }
  }
  return out;
}

// --- the past ----------------------------------------------------------------------
/** Star formation history on the ladder. Radii are scale lengths of the disc the stars formed in. */
export interface Past {
  /** Steps filled; the last one may be cut short at the time asked for. */
  steps: number;
  /** Light today of the stars formed in each step, by age group and band, before dust; brought-in stars apart. Only when the past is kept. */
  light?: Float64Array; guests?: Float64Array;
  /** Metals of the stars of each step, log over solar. */
  iron?: Float64Array;
  /** Msun/yr formed in place; kpc; 12+log(O/H) of the gas; share born in the centre; surviving Msun brought by mergers. */
  rate: Float64Array; disc: Float64Array; oxygen: Float64Array; centre: Float64Array; brought: Float64Array;
}
const newPast = (): Past => ({ steps: 0, rate: new Float64Array(STEPS), disc: new Float64Array(STEPS), oxygen: new Float64Array(STEPS), centre: new Float64Array(STEPS), brought: new Float64Array(STEPS) });

export interface Merger { t: number; ratio: number; gas: number }
export interface Galaxy {
  causes?: GalaxyCauses;
  name: Name; z: number; t: number;
  /** Own halo: mass (at infall for a satellite), growth Msun/yr. */
  halo: number; growth: number; host: number; satellite: boolean; infall: number;
  stars: number; sfr: number; smoothSfr: number; quietSince: number; offset: number;
  hi: number; h2: number; dust: number; oxygen: number; metals: number; gradient: number;
  /** Mass-weighted and r-light-weighted ages, Gyr. */
  age: number; lightAge: number;
  bulge: number; discScale: number; bulgeRadius: number; radius: number; gasScale: number;
  spin: number; speed: number; dispersion: number; settled: number; clumpy: number; thickness: number; spheroidAxis: number;
  arms: number; pitch: number; armStrength: number; flocculence: number; bar: number; barLength: number; ring: number; outerRing: number;
  blackHole: number; eddington: number; activeErg: number;
  last?: Merger; next?: Merger; disturbed: number; major: number;
  /** Luminosity by band, Lsun(r)-like units of F_nu, before and after dust (all directions averaged). */
  light: Record<Band, number>; seen: Record<Band, number>; av: number;
  /** The same light before dust, split by age of the stars: AGE_GROUPS rows of NB bands. */
  byAge: number[];
  /** V magnitudes of the clouds the youngest stars sit in, and of the open disc. */
  birthAv: number;
  kind: Kind;
}
export const KINDS = ['spiral', 'barred spiral', 'lenticular', 'elliptical', 'irregular', 'clumpy', 'compact', 'merger', 'disc'] as const;
export type Kind = typeof KINDS[number];

export interface Ask { name: Name; path: Path; /** Gyr after the start. */ t: number; /** Gyr; when it fell into `host`. */ infall?: number; host?: number; past?: Past }

const smooth = (a: number, b: number, x: number) => { const f = Math.max(0, Math.min(1, (x - a) / (b - a))); return f * f * (3 - 2 * f); };
const logistic = (x: number) => 1 / (1 + det.exp(-x));
/** Ordered turning against random motion of the gas. Random motion with age: Uebler et al. (2019), molecular. */
function gasSpread(z: number) { return 10.9 + 11 * Math.min(held(z), 5); }

const LNRD = new Float64Array(STEPS), scratch = newPast();
/** Age groups of the light, yr: ionising stars, those drifting out of the arms, those mixing in, the smooth rest. */
export const AGE_EDGES = [0, 1e7, 1e8, 1e9, Infinity] as const;
export const AGE_GROUPS = 4;
/** Pieces a step is cut into: the fast changes of the last 100 Myr are followed at 10, 30 and 100 Myr. */
const CUTS = [0, 1e7, 3e7, 1e8, 1e9, Infinity], GROUP_OF = [0, 1, 1, 2, 3];

// Light today of 1 Msun/yr held through each rung, cut at the edges in CUTS: one table for a time, shared by all its galaxies.
interface Shine { now: number; count: number; step: Uint8Array; cut: Uint8Array; /** pieces x metals x bands */ light: Float64Array; /** the same for stars brought in at each rung, filled when asked */ guest: Float64Array; known: Uint8Array }
const shone: Shine = { now: -1, count: 0, step: new Uint8Array(STEPS + 5), cut: new Uint8Array(STEPS + 5), light: new Float64Array((STEPS + 5) * NM * NB), guest: new Float64Array(STEPS * NM * NB), known: new Uint8Array(STEPS) };
const edgeA = new Float64Array(NM * NB), edgeB = new Float64Array(NM * NB);
function epoch(now: number, steps: number) {
  if (shone.now === now) return shone;
  let n = 0, hi = edgeA, lo = edgeB;
  lightSince((now - T[0]!) * 1e9, hi);
  for (let k = 0; k < steps; k++) {
    const old = (now - T[k]!) * 1e9, young = Math.max(0, now - T[k + 1]!) * 1e9;
    for (let i = 4; i >= 0; i--) {
      const a = Math.max(young, CUTS[i]!), b = Math.min(old, CUTS[i + 1]!);
      if (b <= a) continue;
      lightSince(a, lo);
      const at = n * NM * NB;
      for (let q = 0; q < NM * NB; q++) shone.light[at + q] = hi[q]! - lo[q]!;
      shone.step[n] = k; shone.cut[n++] = i;
      const swap = hi; hi = lo; lo = swap;
    }
  }
  shone.count = n; shone.now = now; shone.known.fill(0);
  return shone;
}
function guests(s: Shine, k: number, old: number) {
  if (!s.known[k]) {
    const a = Math.max(old, 2e9), at = k * NM * NB;
    lightSince(a, edgeB); lightSince(a + 1e9, edgeA);
    for (let q = 0; q < NM * NB; q++) s.guest[at + q] = edgeA[q]! - edgeB[q]!;
    s.known[k] = 1;
  }
  return s.guest;
}

/** Light today of the whole past, by age group and band, and the sums that ages and sizes are read from. `g5`..`g65`: flicker of the last 100 Myr. */
function shineOf(past: Past, first: number, steps: number, now: number, sfr: number, rich: number, g5: number, g20: number, g65: number) {
  const byAge = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], shine = epoch(now, steps), D = shine.light;
  let p = 0, mass = 0, ironSum = 0, discMass = 0, logR = 0, discLight = 0, logRL = 0, ageL = 0;
  past.light?.fill(0); past.guests?.fill(0);
  while (p < shine.count && shine.step[p]! < first) p++;
  for (let k = first; k < steps; k++) {
    const t0 = T[k]!, t1 = Math.min(T[k + 1]!, now), r = past.rate[k]!, fe = Math.max(-2, 1.15 * (past.oxygen[k]! - SOLAR_OH) + rich), guest = past.brought[k]!;
    const old = (now - t0) * 1e9, young = Math.max(0, now - t1) * 1e9;
    let L = 0;
    if (past.iron) past.iron[k] = fe;
    const m0 = Math.max(METALS[0]!, Math.min(METALS[NM - 1]!, fe));
    let j = 0;
    while (j < NM - 2 && METALS[j + 1]! < m0) j++;
    const f = (m0 - METALS[j]!) / (METALS[j + 1]! - METALS[j]!), g0 = 1 - f;
    for (; p < shine.count && shine.step[p] === k; p++) {
      const i = shine.cut[p]!, rate = i === 0 ? Math.max(r * g5, 0.6 * sfr) : i === 1 ? r * g20 : i === 2 ? r * g65 : r;
      const o = (p * NM + j) * NB, row = GROUP_OF[i]! * NB, u = rate * g0, v = rate * f;
      for (let q = 0; q < NB; q++) byAge[row + q]! += u * D[o + q]! + v * D[o + NB + q]!;
      if (past.light) for (let q = 0, w = k * AGE_GROUPS * NB + row; q < NB; q++) past.light[w + q]! += u * D[o + q]! + v * D[o + NB + q]!;
      if (i) L += u * D[o + 4]! + v * D[o + NB + 4]!;
    }
    // stars brought in are old and poor in metals
    if (guest) {
      const D2 = guests(shine, k, old), m2 = Math.max(METALS[0]!, Math.min(-0.3, fe - 0.3));
      let j2 = 0;
      while (j2 < NM - 2 && METALS[j2 + 1]! < m2) j2++;
      const f2 = (m2 - METALS[j2]!) / (METALS[j2 + 1]! - METALS[j2]!), a2 = guest / 0.6 / 1e9, o = (k * NM + j2) * NB, u = a2 * (1 - f2), v = a2 * f2;
      for (let q = 0; q < NB; q++) byAge[3 * NB + q]! += u * D2[o + q]! + v * D2[o + NB + q]!;
      if (past.guests) for (let q = 0; q < NB; q++) past.guests[q]! += u * D2[o + q]! + v * D2[o + NB + q]!;
      L += u * D2[o + 4]! + v * D2[o + NB + 4]!;
    }
    const m = r * (old - young) * (1 - LAW.returned), d = m * (1 - past.centre[k]!), R = LNRD[k]!;
    mass += m + guest; ironSum += m * fe + guest * (fe - 0.35);
    discMass += d; logR += d * R; discLight += L; logRL += L * R; ageL += L * (now - (t0 + t1) / 2);
  }
  return { byAge, mass, ironSum, discMass, logR, discLight, logRL, ageL };
}

/** First rung on which the halo can cool its gas: 10^8 Suns, about 10^4 K. Nothing shines before. */
const COOL = det.pow(10, -0.4);
function firstRung(steps: number) { let k = 0; while (k < steps - 1 && YE[k + 1]! < COOL) k++; return k; }
/** The climb itself: rung by rung through the halo's growth. */
function grow(n: Name, path: Path, past: Past, steps: number, now: number, z: number, infall: number, zIn: number, haloNow: number, own: number, limit: number, spinN: number, events: Arrival[], first: number) {
  const { bend: turn, limit: hot, size: sizes } = ladder();
  let stars = 1, bulge = 0, bulgeR = 0.1, quietAt = Infinity, quietTau = 1, e = 0;
  let last: Merger | undefined, ageSum = 0, major = 0;
  let yLast = 0, topLast = 1;
  let sfr = 0, rd = 0.1, oh = 7;

  // a halo that has fallen in stands still
  const still = infall < now ? { y: det.pow(haloNow / 1e12, 0.1), ln: det.log(haloNow), slope: path.slope(zIn) / (quicker(zIn) * expansion(zIn)), r: lnR1(zIn), v: lnV1(zIn) } : undefined;
  const swing = LAW.slow * LN10, lift = LN10 * own - LN10 * LAW.slow ** 2 * 1.151, slowly = wave(n, 16, LAW.slowGyr);
  const hotter = det.exp(LN10 * limit / 10), lnTop = LN10 * LAW.sizeTop, lnSpread = LN10 * LAW.sizeSpread * spinN;
  for (let k = first; k < steps; k++) {
    const t0 = T[k]!, t1 = Math.min(T[k + 1]!, now), dt = t1 - t0, cut = t1 < T[k + 1]!, tm = cut ? (t0 + t1) / 2 : TM[k]!, zm = cut ? redshiftAt(tm) : ZM[k]!, z1 = cut ? z : Z[k + 1]!;
    const fell = tm > infall, lnH = fell ? still!.ln : cut ? det.log(path.mass(zm)) : LN12 + 10 * LY[k]!;
    const yEnd = t1 > infall ? still!.y : cut ? det.pow(path.mass(z1) / 1e12, 0.1) : YE[k + 1]!;
    // does it fall quiet in this step?
    if (quietAt === Infinity) {
      const top = (cut ? det.exp((LN10 * (LAW.quiet + LAW.quietZ * Math.min(held(z1), 4)) - LN12) / 10) : hot[k + 1]!) * hotter;
      if (yEnd > top) {
        const over = 10 * det.log10(yEnd / top), before = k > first ? 10 * det.log10(yLast / topLast) : -1;
        quietAt = before < 0 && over !== before ? t0 + dt * Math.min(1, -before / (over - before)) : t0;
        quietTau = LAW.quietGyr / (1 + held(zm)) * det.pow(10, 0.2 * normal(n, 5));
      }
      yLast = yEnd; topLast = top;
      if (infall < t1) {
        const w = LAW.wait * det.pow(1 + zIn, LAW.waitZ) * det.pow(Math.max(stars, 1e7) / 1e10, LAW.waitMass) * (0.4 + 1.2 * uniform(n, 6));
        if (infall + w < t1 && infall + w < quietAt) { quietAt = infall + w; quietTau = LAW.endGyr; }
      }
    }
    const slope = fell ? still!.slope * (cut ? quicker(zm) * expansion(zm) : PACE_MID[k]!) : cut ? path.slope(zm) : SLOPE[k]!;
    sfr = BARYONS * slope * bent(lnH, cut ? bendAt(zm) : turn[k]!) * det.exp(lift + swing * slowly(tm));
    if (t1 > quietAt) {
      // mean of the decay over the step
      const a = Math.max(t0, quietAt), free = Math.max(0, quietAt - t0);
      const end = det.exp(-(t1 - quietAt) / quietTau), start = det.exp(-(a - quietAt) / quietTau);
      sfr *= Math.max(0.004, (free + quietTau * (start - end)) / dt);
    }
    const logM = det.log(stars) / LN10;
    const settled = logistic((lnH / 3 + (fell ? still!.v : cut ? lnV1(zm) : LNV1[k]!) + (cut ? det.log(1.2 / (5 * gasSpread(zm))) : LNTURB[k]!)) / 0.28);
    const lnRd = (cut ? det.log(LAW.size) + LAW.sizeZ * det.log1p(zm) + lnR1(zm) : sizes[k]!) + (fell ? still!.r - (cut ? lnR1(zm) : LNR1[k]!) : 0)
      + (lnH > lnTop ? lnTop + 0.3 * (lnH - lnTop) : lnH) / 3 + lnSpread - LN10 * 0.14 * smooth(9.4, 8, logM);
    rd = det.exp(lnRd); LNRD[k] = lnRd;
    oh = oxygen(logM + 0.1, det.log(Math.max(1e-6, sfr)) / LN10, zm);
    // unsettled, massive discs feed gas and clumps to the centre
    const centre = Math.min(0.6, LAW.inward * (1 - settled) * smooth(9, 10.5, logM) + 0.05 * smooth(9.5, 11, logM));
    let made = sfr * (1 - LAW.returned) * dt * 1e9, brought = 0;
    past.rate[k] = sfr; past.disc[k] = rd; past.oxygen[k] = oh; past.centre[k] = centre;
    const inner = made * centre;
    if (inner > 0) {
      const r = LAW.dense * rd;
      bulgeR = bulge > 0 ? (bulge + inner) / (bulge / bulgeR + inner / r) : r;
      bulge += inner;
    }
    stars += made;
    // countless small companions, too small to follow one by one, puff up a quiet galaxy as its halo grows
    if (t0 > quietAt && t0 < infall) bulgeR *= det.pow(yEnd / (t0 > infall ? still!.y : YE[k]!), 10 * LAW.puff);
    // a gas-rich disc that falls quiet on its own shrinks into a dense knot first (red nuggets)
    if (quietAt >= t0 && quietAt < t1 && !(quietAt > infall)) {
      const wet = Math.min(0.85, 0.9 * sfr * h2DepleteGyr(logM, zm, 0, path.causes?.gas) * 1e9 / stars + 0.12), sunk = wet * (stars - bulge), r = 0.3 * rd;
      if (sunk > 0) { bulgeR = (bulge + sunk) / (bulge / bulgeR + sunk / r); bulge += sunk; }
    }
    ageSum += made * tm;
    while (e < events.length && events[e]!.merges < t1) {
      const x = events[e++]!, m2 = meanStars(x.halo, x.z) * det.exp(LN10 * LAW.own * normal(x.name, 1)) * 1.15, mu = Math.min(1, m2 / stars);
      if (mu < 0.003) continue;
      const kept = m2 * (1 - LAW.icl * smooth(12.8, 14, lnH / LN10));
      const gas = Math.min(0.9, sfr * h2DepleteGyr(logM, zm, 0, path.causes?.gas) * 1e9 * 2 / stars);
      // violent mixing turns discs to spheroids, less so when gas rebuilds them (Hopkins et al. 2009)
      const hit = Math.min(1, LAW.destroy * mu * det.exp(0.1 * det.log(mu)) * (1 - 0.8 * Math.min(1, gas))) * (stars - bulge);
      const flash = Math.min(0.5, gas * 0.5 * mu) * stars * 0.4;
      const r1 = bulge > 0 ? (bulge + hit) / (bulge / bulgeR + hit / (0.9 * rd)) : 0.9 * rd, m1 = bulge + hit, r2 = r1 * det.pow(mu, 0.56) + 0.02;
      const sum = m1 + kept;
      if (sum > 0) {
        // small dry companions are torn apart outside and bring no binding: size grows as mass squared;
        // equals bring their own. New stars from gas sink and tighten it.
        const energy = m1 * m1 / r1 + kept * kept / r2 * smooth(0.2, 1, mu);
        // what is torn off on the way still heats the rest
        const all = m1 + 0.5 * (kept + m2);
        bulgeR = Math.max(0.05, all * all / energy) / (1 + 2.5 * flash / sum);
      }
      bulge += hit + kept + flash; stars += kept + flash;
      ageSum += kept * tm * 0.8 + flash * tm;
      brought += kept;
      past.rate[k] = past.rate[k]! + flash / ((1 - LAW.returned) * dt * 1e9);
      if (mu > 0.25) major++;
      if (!last || mu > 0.1 || last.ratio < 0.1) last = { t: x.merges, ratio: mu, gas };
    }
    past.brought[k] = brought;
  }
  return { stars, bulge, bulgeR, quietAt, quietTau, last, ageSum, major };
}

export function galaxy(ask: Ask): Galaxy {
  const { name: n, path, t: now } = ask, past = ask.past ?? scratch;
  const infall = ask.infall ?? Infinity, z = redshiftAt(now);
  const own = LAW.own * normal(n, 1), limit = LAW.quietSpread * normal(n, 2) + det.log10(path.causes?.cooling ?? 1), spinN = normal(n, 4);
  const fallen = infall < now, zIn = fallen ? redshiftAt(infall) : z;
  const haloNow = path.mass(zIn);
  const steps = rungOf(z);
  climb(path, steps);
  const events = gather(n, path, Math.min(now, infall), 4, 0.8, 0, 1, false, now + 1.2).sort((a, b) => a.merges - b.merges);

  past.steps = steps;
  const first = firstRung(steps);
  if (first) for (const a of [past.rate, past.disc, past.oxygen, past.centre, past.brought]) a.fill(0, 0, first);
  const { stars, bulge, bulgeR, quietAt, quietTau, last, ageSum, major } = grow(n, path, past, steps, now, z, infall, zIn, haloNow, own, limit, spinN, events, first);
  const base = (tt: number, zz: number, h: number) =>
    BARYONS * (tt > infall ? path.slope(zIn) * thinning(zz, zIn) : path.slope(zz)) * efficiency(h, zz) *
    ten(own + LAW.slow * flicker(n, 16, tt, LAW.slowGyr) - LAW.slow ** 2 * 1.151);
  const alive = (tt: number) => tt <= quietAt ? 1 : Math.max(0.004, det.exp(-(tt - quietAt) / quietTau));

  let sfr = 0;

  // --- the moment asked for -----------------------------------------------------
  const logM = det.log10(stars), zh = fallen ? zIn : z;
  const smoothSfr = base(now, z, haloNow) * alive(now);
  const wild = LAW.fast * (1 + 0.9 * smooth(3, 7, z) + 0.5 * smooth(9, 7.5, logM));
  const burst = (tt: number) => det.exp(LN10 * (wild * flicker(n, 24, tt, LAW.fastGyr) - wild * wild * 1.151));
  // gas-rich pairs light up near each pass and when they join
  const upcoming = events.find(x => x.merges >= now && x.merges - now < 1.2 && x.ratio > 0.05);
  let next: Merger | undefined;
  if (upcoming) next = { t: upcoming.merges, ratio: Math.min(1, meanStars(upcoming.halo, upcoming.z) / stars), gas: 0 };
  const flare = (tt: number) => (last && last.ratio > 0.08 ? 7 * last.ratio * Math.min(1, 2 * last.gas) * det.exp(-Math.abs(tt - last.t) / 0.12) : 0) +
    (next && next.ratio > 0.08 && quietAt > now ? 2 * next.ratio * det.exp(-Math.abs(tt - next.t) / 0.2) : 0);
  sfr = smoothSfr * burst(now) * (1 + flare(now));
  // gas from old stars keeps quiet galaxies faintly alive
  sfr = Math.max(sfr, stars * ten(-12.6 + 0.4 * normal(n, 7)));
  const offset = det.log10(sfr) - mainSequence(logM, now);
  const oh = oxygen(logM, det.log10(Math.max(sfr, ten(mainSequence(logM, now) - 0.7))), z) + 0.05 * normal(n, 8);

  const spin = v200(haloNow, zh), order = 1.2 * spin / gasSpread(z), settled = logistic(det.log(order / 5) / 0.28);
  const spread = LAW.sizeSpread;
  // gas
  const { hi, h2 } = coldGas(n, stars, sfr, logM, z, offset, spinN, path.causes?.gas);
  const gas = hi + h2, share = h2 / Math.max(1, stars + h2);
  const dg = Math.min(0.02, ten(-2.21 + oh - SOLAR_OH + 0.6 * Math.min(0, oh - 8.6)));
  // atomic gas of small galaxies lies far out and is poor; in big ones it shares the disc's metals (Casey et al. 2026 stacks)
  const dust = LAW.dustScale * dg * (h2 + (0.13 + 0.5 * smooth(9.6, 11.2, logM)) * hi) * (offset < -1 ? 0.5 : 1);

  const quietness = smooth(-0.7, -1.4, offset);
  // light, ages and size from the whole past
  const glow = (a: number) => burst(now - a) * (1 + flare(now - a));
  // total metals of the stars; the direct oxygen scale runs up to 0.3 dex low in big galaxies
  const rich = 0.5 * smooth(9.6, 11.2, logM) + 0.1 * normal(n, 31);
  const { byAge, mass, ironSum, discMass, logR, discLight, logRL, ageL } = shineOf(past, first, steps, now, sfr, rich, glow(5e-3), glow(2e-2), glow(6.5e-2));
  const bt = Math.max(0.01, Math.min(0.99, bulge / stars));
  // stars move outward a little with time: half way between birth place and light today
  const discScale = det.exp(0.5 * logR / Math.max(1, discMass) + 0.5 * logRL / Math.max(1e-9, discLight)) * 1.12;
  // no spheroid outgrows the dense heart of its halo
  // (and a small bulge stays well inside its disc)
  const widest = Math.min(0.04 * r200(haloNow, zh), discScale * (0.25 + 3 * Math.max(0, bt - 0.2) / (1.001 - bt))), bulgeRadius = Math.max(0.08, bulgeR / det.pow(1 + det.whole(bulgeR / widest, 3), 1 / 3) * ten(0.05 * normal(n, 10)));
  // half-light radius of disc plus bulge: within 4 % of the sum of the two profiles
  const radius = halfRadius(bt, 1.678 * discScale, bulgeRadius);
  const gasScale = discScale * GAS_TO_DISC;
  // source: dust mass integral of an exponential gas disc, KAPPA in pc² per solar mass.
  const tau = dust * KAPPA / (2 * Math.PI * (1000 * gasScale) ** 2);
  const av = -2.5 * det.log10(discTransmission(tau));
  // young light hidden, by stellar mass (Whitaker et al. 2017), later in the first two Gyr; follows this galaxy's own dust
  const hidden = 1 / (1 + 1.96e9 * det.exp(-2.277 * (logM - 0.12 * Math.max(0, z - 4))));
  const birth = Math.min(6, -2.5 * det.log10(1 - Math.min(0.996, hidden)) * ten(0.12 * normal(n, 33))) * (1 - 0.6 * quietness) / REDDENING[0]!;
  const light = { fuv: 0, nuv: 0, u: 0, g: 0, r: 0, i: 0, z: 0, k: 0 } as Record<Band, number>, seen = { ...light };
  for (let i = 0; i < NB; i++) {
    const b = BAND_NAMES[i]!;
    const first = byAge[i]!, rest = byAge[NB + i]! + byAge[2 * NB + i]! + byAge[3 * NB + i]!;
    light[b] = rest + first;
    seen[b] = rest * discTransmission(tau * REDDENING[i]!) + first * det.exp(-0.4 * LN10 * birth * REDDENING[i]!);
  }

  // form
  const gasRich = Math.min(1, gas / (gas + stars)), dead = quietness;
  const clumpy = (1 - dead) * (1 - 0.5 * settled) * Math.min(1, 1.5 * share * ten(0.25 * normal(n, 32)));
  const shaken = (m: Merger | undefined, span: number) => m && m.ratio > 0.05 ? Math.min(1, 2.2 * det.pow(m.ratio, 0.6)) * det.exp(-(((now - m.t) * det.pow(1 + held(z), 0.9) / span) ** 2)) : 0;
  const disturbed = Math.max(shaken(last, 0.6), shaken(next, 0.45));
  const disc = bt < 0.7, uBar = uniform(n, 11);
  const barChance = LAW.barTop * settled * det.pow(smooth(8.6, 10.6, logM), 0.7) * (1 - 0.55 * share) * (1 - 0.6 * bt) * (1 - 0.8 * disturbed) * smooth(-1, 13, now);
  // small and restless discs only manage weak ones
  const bar = disc && uBar < barChance ? (0.35 + 0.6 * (1 - uBar / Math.max(1e-6, barChance))) * (0.3 + 0.7 * smooth(8.8, 10, logM)) * (1 - 0.75 * clumpy) : 0;
  const armed = disc && dead < 0.5 && settled > 0.4 && logM > 8.8 && uniform(n, 12) < smooth(8.8, 10.1, logM) * smooth(0.35, 0.75, settled) * Math.max(0.12, 1 - 1.3 * clumpy);
  const a = uniform(n, 13), arms = !armed ? 0 : a < 0.62 + 0.1 * Number(disturbed > 0.2) ? 2 : a < 0.8 ? 3 : a < 0.92 ? 4 : a < 0.96 ? 1 : 5;
  const u = spin * 1.25;
  const blackHole = ten(0.45 * normal(n, 14)) * (2e-4 * stars * smooth(8, 10.5, logM) + 0.0035 * bulge * smooth(9.3, 10.8, det.log10(1 + bulge))) + 100;
  const ledd = ten(-3.1 + 0.75 * flicker(n, 28, now, 0.02) + 0.5 * normal(n, 15) + 0.35 * Math.max(-2, Math.min(1, offset)) + 0.28 * Math.min(held(z), 5));
  const eddington = Math.min(3, ledd);
  const kind: Kind = disturbed > 0.55 ? 'merger' : !disc ? (settled > 0.5 || logM > 10 || dead > 0.5 ? 'elliptical' : 'compact')
    : dead > 0.5 ? (settled > 0.35 ? 'lenticular' : 'elliptical') : arms === 0 ? (clumpy > 0.33 ? 'clumpy' : logM > 9.4 && settled > 0.5 ? 'disc' : 'irregular')
      : bar ? 'barred spiral' : 'spiral';
  return {
    ...path.causes && { causes: path.causes }, name: n, z, t: now, halo: haloNow, growth: fallen ? 0 : path.slope(z), host: ask.host ?? haloNow, satellite: fallen, infall: fallen ? infall : 0,
    stars, sfr, smoothSfr, quietSince: Math.max(0, now - quietAt), offset, hi, h2, dust, oxygen: oh, metals: ironSum / Math.max(1, mass),
    gradient: logM < 9 ? -0.02 / discScale : -0.12 / (1.678 * discScale) * settled,
    age: now - ageSum / stars, lightAge: ageL / Math.max(1e-9, discLight), bulge: bt, discScale, bulgeRadius, radius, gasScale,
    spin: 0.035 * ten(spread * spinN), speed: u, dispersion: gasSpread(z), settled, clumpy,
    // height over length: 1/4.0 at z = 0.25 and 1/2.7 beyond z = 1.5 above 10^10 Suns (Yu et al. 2026, 2631 edge-on discs)
    thickness: Math.max(0.09, Math.min(0.6, (3.2 / order + 0.08 * smooth(10, 8.5, logM)) * ten(0.12 * normal(n, 17)))),
    spheroidAxis: Math.max(0.35, Math.min(0.98, 0.72 + 0.12 * normal(n, 18) + 0.08 * smooth(11, 11.6, logM))),
    arms, pitch: 8 + 10 * gasRich + 9 * uniform(n, 19) + 3 * (1 - bt), armStrength: arms ? 0.45 + 0.5 * uniform(n, 20) : 0,
    flocculence: Math.min(1, 0.1 + 0.6 * gasRich + 0.3 * uniform(n, 21)),
    bar, barLength: bar ? discScale * (0.9 + 0.7 * uniform(n, 22)) : 0,
    ring: settled > 0.6 && uniform(n, 23) < 0.10 + 0.3 * Number(bar > 0) * smooth(9.8, 10.6, logM) ? 0.4 + 0.5 * uniform(n, 26) : 0,
    outerRing: settled > 0.6 && logM > 9.8 && uniform(n, 27) < 0.05 + 0.08 * Number(bar > 0) ? 0.4 + 0.5 * uniform(n, 30) : 0,
    blackHole, eddington, activeErg: 1.26e38 * blackHole * eddington, last, next, disturbed, major, light, seen, av, byAge, birthAv: birth, kind,
  };
}
/** Dust: V optical depth per Msun/pc^2 of dust, the renderer's value (gas.json tauPerSigma over dgSolar). */
const KAPPA = 7.3;
/** A satellite's halo stands still; what still cools onto it thins as the mean infall does. */
const thinning = (z: number, zIn: number) => quicker(z) * expansion(z) / (quicker(zIn) * expansion(zIn));
function halfRadius(b: number, d: number, s: number) {
  // share inside r: disc 1-(1+x)e^-x, spheroid r^2/(r^2+0.6 r s+...) close to a de Vaucouleurs law
  const c = det.log(s), k = 1.678 / d;
  let lo = det.log(Math.min(d, s) * 0.5), hi = det.log(Math.max(d, s) * 1.01);
  // Newton on ln r, held inside the bracket: five steps reach 1e-9
  let l = (1 - b) * det.log(d) + b * c;
  for (let i = 0; i < 6; i++) {
    const x = k * det.exp(l), e = det.exp(-x), q = det.exp(1.1 * (l - c)), f = (1 - b) * (1 - (1 + x) * e) + b * q / (1 + q) - 0.5;
    if (f < 0) lo = l; else hi = l;
    const next = l - f / ((1 - b) * x * x * e + b * 1.1 * q / ((1 + q) * (1 + q)));
    if (Math.abs(f) < 1e-7) return det.exp(next);
    l = next > lo && next < hi ? next : (lo + hi) / 2;
  }
  return det.exp(l);
}
export { newPast };
/** A past that also keeps its light step by step, for `formation`. */
export const newLitPast = (): Past => ({ ...newPast(), light: new Float64Array(STEPS * AGE_GROUPS * NB), guests: new Float64Array(NB), iron: new Float64Array(STEPS) });
/** AB magnitude difference of two bands: colours, after dust. */
export const colour = (g: Galaxy, a: Band, b: Band, bare = false) => -2.5 * det.log10((bare ? g.light : g.seen)[a] / (bare ? g.light : g.seen)[b]);
/** Absolute AB magnitude (r of the Sun 4.65). */
export const magnitude = (g: Galaxy, b: Band, bare = false) => 4.65 - 2.5 * det.log10((bare ? g.light : g.seen)[b]);
