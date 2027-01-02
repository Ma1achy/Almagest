import { atOnce } from '../../../core/workers/steps';
import { acos, atan2, cos, exp, hypot, log, log10, log2, positivePower, pow, pow10, pow2, sin, two } from '../../../core/math/det';
import { Rand, hash4, len, mix, noise, scale, smooth } from './noise';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { blanketBright, mature, stirredM } from './history/laws';

// source: arXiv:2303.17736; N(>=1 km)/km^2, t in Gyr
export const exposure = (t: number) => 5.44e-14 * (exp(6.93 * t) - 1) + 8.38e-4 * t;

export function ageOf(n1: number): number {
  let a = 0, b = 4.6;
  for (let i = 0; i < 50; i++) {
    const m = (a + b) / 2;
    if (exposure(m) < n1) a = m;
    else b = m;
  }
  return (a + b) / 2;
}

// source: Ivanov, Neukum & Hartmann 2001 (log10 N(>D) vs log10 D_km)
const MOON = [
  -3.0876, -3.557528, 0.781027, 1.021521, -0.156012, -0.444058,
  0.019977, 0.086850, -0.005874, -0.006809, 8.25e-4, 5.54e-5,
];
const MARS = [
  -3.384, -3.197, 1.257, 0.7915, -0.4861, -0.3630,
  0.1016, 6.756e-2, -1.181e-2, -4.753e-3, 6.233e-4, 5.805e-5,
];

export function production(diameterKm: number, mars = false): number {
  const c = mars ? MARS : MOON;
  const x = log10(Math.min(Math.max(diameterKm, 0.015), 300));
  let s = 0;
  for (let i = c.length - 1; i >= 0; i--) s = s * x + c[i]!;
  let n = pow10(s - MOON[0]!);
  if (diameterKm < 0.015) { const q = diameterKm / 0.015; n /= q * q * q; }
  if (diameterKm > 300) n *= pow(diameterKm / 300, -2.2);
  return n;
}

export interface CraterLaw {
  g: number;
  ice?: boolean;
  mars: boolean;
  wear: number;
  dmin: number;
  wet?: [number, number];
  maxExposurePerKm2?: number;
}

// source: arXiv:2309.03861 (m; Moon 18 km, ice 4 km at 1 m/s^2)
const transition = (l: CraterLaw) => (l.ice ? 4000 / l.g : 18000 * 1.62 / l.g);

// source: Pike lunar fits, scaled by transition size (m)
export function shape(diameterM: number, l: CraterLaw): { depth: number; rim: number; complex: number } {
  const s = 18 / (transition(l) / 1000);
  const d = diameterM / 1000 * s;
  const ld = d > 0 ? log(d) : -Infinity;
  const depthS = d > 0 ? 0.196 * exp(1.01 * ld) : 0, depthC = d > 0 ? 1.044 * exp(0.301 * ld) : 0;
  const rimS = d > 0 ? 0.036 * exp(1.014 * ld) : 0, rimC = d > 0 ? 0.236 * exp(0.399 * ld) : 0;
  const c = smooth(10, 25, d);
  return {
    depth: 1000 / s * (depthS + (Math.min(depthS, depthC) - depthS) * c),
    rim: 1000 / s * (rimS + (Math.min(rimS, rimC) - rimS) * c),
    complex: c,
  };
}

// source: fit to published lunar wear (52% at 1 km, 7% at 300 m, 3 Gyr)
const wearLeft = (x: number) => 1 / (1 + 18.7 * positivePower(x, 1.108));
const KAPPA_1KM = 5.5e3;
// source: Fassett et al. 2022 (power ESTIMATE)
const KAPPA_SLOPE = 0.9;
export const PER_GYR = 8.38e-4;
// source: ESTIMATE, how long what a crater threw out is told from the ground round it where air wears it
const FRESH_GYR = 0.7;

export const crept = (n1: number, diameterM: number, l: Pick<CraterLaw, 'wear'>) => KAPPA_1KM * pow(diameterM / 1000, KAPPA_SLOPE) * l.wear * (n1 / PER_GYR);
const wear = (n1: number, diameterM: number, l: CraterLaw) => crept(n1, diameterM, l) / (diameterM * diameterM / 4);

const DEAD = 0.05;
const DEAD_SCALE = pow((1 / DEAD - 1) / 18.7, 1 / 1.108);
const lifetime = (diameterM: number, l: CraterLaw) =>
  DEAD_SCALE / wear(1, diameterM, l);

export function density(diameterM: number, n1: number, l: CraterLaw): number {
  if (2 * diameterM <= l.dmin) return 0;
  const N = (production(diameterM / 1000, l.mars) - production(2 * diameterM / 1000, l.mars)) * 1e-6;
  return N * Math.min(n1, lifetime(diameterM * 1.35, l));
}

export interface Crater {
  size: number;
  c: Vector3;
  R: number;
  n1: number;
  depth: number;
  rim: number;
  complex: number;
  left: number;
  fill: number;
  fresh: number;
  dug: number;
  wall: number;
  streaks: boolean;
  id: number;
  ph: number;
  roundM: number;
  sheets: number;
  within?: number;
  lavaN1?: number;
  hillsM?: number;
  thin?: number;
  lavaM?: number;
}

export const REACH = 3;
export const TOP = two(18);

// source: LROC WAC_EMP_643NM, calibrated, the soil round Proclus, one of the youngest of its width, sends back 1.2 to 1.6 times as much as the highland, unripe soil 2.1 times: ESTIMATE that half of what a wide crater threw ripens with its skin, the rest as impacts turn it over. Craters from some 10 m on stand there in soft bright spots: what they threw lies about half their rim high, and is ripe when it has lain open or small impacts have turned it under; ESTIMATE that the unripe soil they reach begins some decimetres down
const unripe = (years: number, depthM: number, rimM: number) => 0.17 * smooth(0.3, 3, depthM) * exp(-stirredM(years) / (0.5 * rimM)) * (1 - mature(years, 1));

// source: LROC WAC_EMP_643NM, calibrated, 3.8 km a pixel. Wide: of 15 craters from 22 to 94 km the walls of the old ones send back 1.02 to 1.1 times as much as the ground round them, that of Werner 1.12, those of the youngest 1.4 and more. Plain bowls: in a million km2 of highland 1975, 1141, 654, 259, 124 and 62 bright dots stand out by 10, 15, 20, 30, 40 and 50 percent; our craters give 1363, 704, 460, 263, 167 and 117 when their walls ripen in 4 Gyr of today's impacts
const bareWall = (gyr: number, complex: number) => mix(exp(-gyr / 4), 0.34 * (0.1 + 0.9 * blanketBright(gyr * 1e9)), complex);

export interface ImpactSurvey {
  reaches?: number;
  visible?: (ageExposure: number) => boolean;
  keep?: (radiusM: number, fresh: number, left: number) => boolean;
}
const freshness = (diameterM: number, n1: number, l: CraterLaw) =>
  exp(-n1 / Math.min(PER_GYR * FRESH_GYR, 0.06 * lifetime(diameterM, l))) * smooth(30, 1500, diameterM);

function makeCrater(
  c: Vector3,
  diameterM: number,
  n1: number,
  l: CraterLaw,
  id: number,
  withSheets = false,
  fresh = freshness(diameterM, n1, l),
  left = wearLeft(wear(n1, diameterM, l)),
): Crater {
  const s = shape(diameterM, l);
  return {
    size: diameterM / 1000 * 18 / (transition(l) / 1000),
    c,
    R: diameterM / 2,
    n1,
    depth: s.depth,
    rim: s.rim,
    complex: s.complex,
    left,
    fill: l.wet ? smooth(l.wet[0], l.wet[1], n1) * (0.35 + 0.5 * ((id >>> 10) & 1023) / 1023) : 0,
    fresh,
    dug: unripe(n1 / PER_GYR * 1e9, s.depth, s.rim) * smooth(1500, 30, diameterM) + 0.5 * (1 - mature(n1 / PER_GYR * 1e9, 1) + blanketBright(n1 / PER_GYR * 1e9)) * smooth(30, 1500, diameterM),
    wall: bareWall(n1 / PER_GYR, s.complex),
    // source: LROC NAC M139802338L, one crater in the frame has them; ESTIMATE of their age
    streaks: n1 < 0.02 * PER_GYR && (id & 31) < 3,
    id,
    ph: (id & 1023) / 163,
    // source: Fassett and Thomson 2014 measured the creep on craters of up to 5 km; the soil of wider ones creeps no faster here
    roundM: Math.sqrt(2 * crept(n1, Math.min(diameterM, 5000), l)),
    sheets: withSheets && l.mars && diameterM > 3500 && diameterM < 6e4 && ((id >>> 10) & 255) < 190
      ? ((id >>> 18) & 3 ? 1 : 2) : 0,
  };
}

function diameterDraw(diameterM: number, l: CraterLaw) {
  const a = production(diameterM / 1000, l.mars);
  const b = production(2 * diameterM / 1000, l.mars);
  const k = log2(a / b), range = 1 - pow2(-k), exponent = -1 / k;
  return (u: number) => diameterM * pow(1 - u * range, exponent);
}

export function basins(R: number, n1: number, l: CraterLaw, seed: number, dmax = 0.8 * R, withSheets = false): Crater[] {
  const out: Crater[] = [];
  const area = 4 * Math.PI * R * R;
  for (let D = TOP, o = 0; D < dmax; D *= 2, o++) {
    const r = new Rand(hash4(o, 77, 5, seed)), diameter = diameterDraw(D, l);
    for (let k = r.poisson(density(D, n1, l) * area); k > 0; k--) {
      const d = diameter(r.u());
      if (d > dmax) continue;
      const place = scale(r.dir(), R);
      const ageExposure = r.u() * Math.min(n1, lifetime(D * 1.35, l));
      if (l.maxExposurePerKm2 !== undefined && ageExposure > l.maxExposurePerKm2) continue;
      out.push(makeCrater(place, d, ageExposure, l, hash4(k, o, 9, seed), withSheets));
    }
  }
  return out;
}

function square(far: (d: Vector3) => number, d: Vector3, radiusOf: typeof len): number {
  const e = 0.03;
  const h = hypot(d[0], d[1]), k = h > 0.1 ? 1 / h : 0;
  const a: Vector3 = k ? [-d[1] * k, d[0] * k, 0] : [1, 0, 0];
  const b: Vector3 = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]];
  const at = (v: Vector3, s: number) => {
    const q: Vector3 = [d[0] + s * v[0], d[1] + s * v[1], d[2] + s * v[2]];
    return far(scale(q, 1 / radiusOf(q)));
  };
  const r = far(d);
  return Math.max(0.3, 1 / hypot(1, (at(a, e) - at(a, -e)) / (2 * e * r), (at(b, e) - at(b, -e)) / (2 * e * r)));
}

export function gather(...args: Parameters<typeof gatherSteps>): void {
  atOnce(gatherSteps(...args));
}

export function* gatherSteps(
  c: Vector3,
  rad: number,
  R: number,
  n1: number,
  l: CraterLaw,
  seed: number,
  dmin: number,
  out: Crater[],
  survey: number | ImpactSurvey = REACH,
  far?: (d: Vector3) => number,
  withSheets = false,
  radiusOf = len,
): Generator<void, void> {
  const { reaches = REACH, keep, visible } = typeof survey === 'number' ? { reaches: survey } : survey;
  let visited = 0;
  const wide = far ? 3.4 : 1;
  for (let D = TOP / 2, o = 18; D >= Math.max(dmin, l.dmin) && D > 0.01; D /= 2, o--) {
    if (D > R) continue;
    const reach = REACH * D, S = Math.min(2 * reach, R / 2), h = S / 2, room = h * wide;
    const mean = density(D, n1, l) * S * S * S / (2 * h);
    if (mean <= 0) continue;
    const duration = Math.min(n1, lifetime(D * 1.35, l)), diameter = diameterDraw(D, l);
    const q = rad + reaches * D, away = radiusOf(c), sinTo = away === 0 ? 1 : q / away, cosTo = Math.sqrt(Math.max(0, 1 - sinTo * sinTo));
    const x0 = Math.floor((c[0] - q - room) / S), x1 = Math.floor((c[0] + q + room) / S);
    const y0 = Math.floor((c[1] - q - room) / S), y1 = Math.floor((c[1] + q + room) / S);
    const z0 = Math.floor((c[2] - q - room) / S), z1 = Math.floor((c[2] + q + room) / S);
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (++visited % 128 === 0) yield;
      const mr = hypot((x + 0.5) * S, (y + 0.5) * S, (z + 0.5) * S);
      const skip = far
        ? mr > 2 * S && Math.abs(mr - far([(x + 0.5) * S / mr, (y + 0.5) * S / mr, (z + 0.5) * S / mr])) > room + 2.6 * S
        : Math.abs(mr - R) > h + 0.87 * S;
      if (skip) continue;
      // source: OURS, a crater is moved along its own ray to the ground, so a cell holds one only where its rays pass within q of c; no cell with such a ray is left out
      const sinIn = 0.8661 * S / mr;
      if (sinTo < 1 && sinIn < 1 && ((x + 0.5) * c[0] + (y + 0.5) * c[1] + (z + 0.5) * c[2]) * S < away * mr * (cosTo * Math.sqrt(1 - sinIn * sinIn) - sinTo * sinIn - 1e-9)) continue;
      const id = hash4(x, y, z, seed + o * 7919), r = new Rand(id);
      for (let k = r.poisson(mean); k > 0; k--) {
        const p: Vector3 = [(x + r.u()) * S, (y + r.u()) * S, (z + r.u()) * S], u = r.u(), a = r.u();
        const ageExposure = a * duration;
        if (visible && !visible(ageExposure)) continue;
        const pr = radiusOf(p), r0 = far ? far(scale(p, 1 / pr)) : R;
        if (Math.abs(pr - r0) > (far ? room : h)) continue;
        const v = scale(p, r0 / pr);
        if (hypot(v[0] - c[0], v[1] - c[1], v[2] - c[2]) > q) continue;
        if (far && Math.abs(pr - r0) * square(far, scale(p, 1 / pr), radiusOf) > h) continue;
        const d = diameter(u);
        if (d < l.dmin) continue;
        if (l.maxExposurePerKm2 !== undefined && ageExposure > l.maxExposurePerKm2) continue;
        const fresh = freshness(d, ageExposure, l), left = wearLeft(wear(ageExposure, d, l));
        if (keep && !keep(d / 2, fresh, left)) continue;
        const one = makeCrater(v, d, ageExposure, l, hash4(id | 0, k, o, 3), withSheets, fresh, left);
        one.within = reaches * D;
        out.push(one);
      }
    }
  }
}

// source: Singer et al. 2020, tables 1 and 3, six craters of the Moon from 0.8 to 660 km: the widest secondary is some 5 percent of its parent (Allen 1979: 4), none lie nearer than 1.3 of its widths from its middle, and at R km the widest is a R^-b with a = .022 D^1.96 and b = .14 ln D, D in km;
// Hirata and Nakamura 2005, those of Tycho get more by the 3.4th power of their width. ESTIMATE that one in all is as wide as the widest, and that none is followed farther than 7.5 widths
const WIDEST = 0.05, LEAST_SHARE = 0.003, FROM = 2.6, TO = 15, MORE = 3.4, CHAIN = 1.6;
const widestAt = (D: number, r: number) => Math.min(WIDEST * D, 22 * pow(D / 1000, 1.96) * pow(r * D / 2000, -0.14 * log(D / 1000)));
// source: OURS, how many of the widest to the square of the parent's radius, so that there is one in all
function strewnPerR2(D: number): number {
  let sum = 0;
  for (let i = 0, step = (TO - FROM) / 24; i < 24; i++) { const r = FROM + (i + 0.5) * step; sum += 2 * Math.PI * r * step * pow(widestAt(D, r) / (WIDEST * D), MORE); }
  return 1 / sum;
}
export function strewnCraters(k: Crater, l: CraterLaw, R: number, c: Vector3, rad: number, dmin: number, out: Crater[], withSheets = false): void {
  const D = 2 * k.R;
  if (WIDEST * D <= dmin || k.n1 > lifetime(WIDEST * D, l)) return;
  const n = scale(k.c, 1 / len(k.c)), here = scale(c, 1 / len(c)), away = R * acos(Math.min(1, Math.max(-1, n[0] * here[0] + n[1] * here[1] + n[2] * here[2])));
  if (away - rad > (TO + CHAIN) * k.R || away + rad < FROM * k.R) return;
  const e = hypot(n[0], n[1]) || 1, E: Vector3 = [-n[1] / e, n[0] / e, 0], N: Vector3 = [-n[2] * n[0] / e, -n[2] * n[1] / e, e];
  const perR2 = strewnPerR2(D), a0 = atan2(here[0] * N[0] + here[1] * N[1] + here[2] * N[2], here[0] * E[0] + here[1] * E[1]), X = away * cos(a0), Y = away * sin(a0);
  for (let d = WIDEST * D / 2, o = 0; 2 * d > Math.max(dmin, LEAST_SHARE * D); d /= 2, o++) {
    if (k.n1 > lifetime(2 * d, l)) continue;
    const S = 40 * d, q = 1.25 * rad + 55 * d;
    for (let j = Math.floor((Y - q) / S); j <= (Y + q) / S; j++) for (let i = Math.floor((X - q) / S); i <= (X + q) / S; i++) {
      const x = (i + 0.5) * S, y = (j + 0.5) * S, r = hypot(x, y) / k.R;
      if (r < FROM || r > TO) continue;
      const widest = widestAt(D, r);
      if (widest <= d) continue;
      // source: OURS, a chain runs outward from its field, some thirty of its widths at the most
      const ahead = ((X - x) * x + (Y - y) * y) / (r * k.R), beside = ((Y - y) * x - (X - x) * y) / (r * k.R);
      if (ahead < -(1.25 * rad + 36 * d) || Math.abs(beside) > 1.25 * rad + 50 * d) continue;
      // source: OURS, the thrown soil flies in rays: more in one direction than in the next, and one in the mean
      const ray = exp(1.5 * noise(6 * x / (r * k.R), 6 * y / (r * k.R), k.ph, k.id | 0) - 0.85), many = pow(widest / d, MORE), fewer = Math.max(1, many / pow(2, MORE));
      const u = new Rand(hash4(i, j, k.id | 0, 501 + o));
      for (let chain = u.poisson(perR2 * (S / k.R) * (S / k.R) * (many - fewer) * ray / 7); chain > 0; chain--) {
        const x0 = (i + u.u()) * S, y0 = (j + u.u()) * S, far = hypot(x0, y0), ex = x0 / far, ey = y0 / far, gap = (1 + 1.4 * u.u()) * d;
        for (let m = 3 + Math.floor(9 * u.u()), g = 0; m > 0; m--, g++) {
          const width = Math.min(widest, d * pow(1 - u.u() * (1 - fewer / many), -1 / MORE)), t = g * gap + 0.5 * d * u.n(), aside = 0.45 * d * u.n(), id = hash4(u.s, 3, 5, 7);
          const u1 = x0 + ex * t - ey * aside, v1 = y0 + ey * t + ex * aside;
          if (width < dmin || hypot(u1 - X, v1 - Y) > 1.25 * rad + 3 * width) continue;
          const T = hypot(u1, v1), sinT = sin(T / R) / T, cosT = cos(T / R);
          const p: Vector3 = [0, 1, 2].map(z => R * (n[z]! * cosT + (E[z]! * u1 + N[z]! * v1) * sinT)) as Vector3;
          if (hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) > rad + 1.5 * width) continue;
          const one = makeCrater(p, width, k.n1 * 0.999, l, id, withSheets);
          one.depth *= 0.6; one.rim *= 0.7; one.fresh *= 0.3; one.within = 1.5 * width;
          out.push(one);
        }
      }
    }
  }
}

export function secondaries(...args: Parameters<typeof secondarySteps>): void {
  atOnce(secondarySteps(...args));
}

export function* secondarySteps(c: Vector3, rad: number, R: number, n1: number, l: CraterLaw, seed: number, dmin: number, basinsOf: readonly Crater[], out: Crater[], withSheets = false): Generator<void, void> {
  // source: ESTIMATE, craters as wide as those of the Moon that are no simple bowls any more, by the pull of the world
  const parents: Crater[] = [], least = Math.max(1.1 * transition(l), dmin / WIDEST);
  yield* gatherSteps(c, rad, R, n1, l, seed, least, parents, TO + CHAIN);
  for (const k of basinsOf) strewnCraters(k, l, R, c, rad, dmin, out, withSheets);
  for (let i = 0; i < parents.length; i++) {
    if (i % 32 === 0) yield;
    const k = parents[i]!;
    if (2 * k.R >= least) strewnCraters(k, l, R, c, rad, dmin, out, withSheets);
  }
}
