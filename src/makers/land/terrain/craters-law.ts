import { cos, exp, hypot, log, log10, log2, positivePower, pow, pow10, pow2, sin, two } from '../../../core/math/det';
import { Rand, hash4, len, scale, smooth } from './noise';
import type { Vector3 } from '../../../core/physics/light/sunlight';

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

function production(diameterKm: number, mars = false): number {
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
const PER_GYR = 8.38e-4;

function wear(n1: number, diameterM: number, l: CraterLaw): number {
  return KAPPA_1KM * pow(diameterM / 1000, KAPPA_SLOPE) * l.wear * (n1 / PER_GYR) / (diameterM * diameterM / 4);
}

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
  id: number;
  ph: number;
  sheets: number;
  within?: number;
  of?: Crater;
}

export const REACH = 3;
const TOP = two(18);

function makeCrater(
  c: Vector3,
  diameterM: number,
  n1: number,
  l: CraterLaw,
  id: number,
  withSheets = false,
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
    left: wearLeft(wear(n1, diameterM, l)),
    fill: l.wet ? smooth(l.wet[0], l.wet[1], n1) * (0.35 + 0.5 * ((id >>> 10) & 1023) / 1023) : 0,
    fresh: exp(-n1 / Math.min(PER_GYR * 0.7, 0.06 * lifetime(diameterM, l))) * smooth(30, 1500, diameterM),
    id,
    ph: (id & 1023) / 163,
    sheets: withSheets && l.mars && diameterM > 3500 && diameterM < 6e4 && ((id >>> 10) & 255) < 190
      ? ((id >>> 18) & 3 ? 1 : 2) : 0,
  };
}

function drawDiameter(diameterM: number, u: number, l: CraterLaw): number {
  const a = production(diameterM / 1000, l.mars);
  const b = production(2 * diameterM / 1000, l.mars);
  const k = log2(a / b);
  return diameterM * pow(1 - u * (1 - pow2(-k)), -1 / k);
}

export function basins(R: number, n1: number, l: CraterLaw, seed: number, dmax = 0.8 * R, withSheets = false): Crater[] {
  const out: Crater[] = [];
  const area = 4 * Math.PI * R * R;
  for (let D = TOP, o = 0; D < dmax; D *= 2, o++) {
    const r = new Rand(hash4(o, 77, 5, seed));
    for (let k = r.poisson(density(D, n1, l) * area); k > 0; k--) {
      const d = drawDiameter(D, r.u(), l);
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

export function gather(
  c: Vector3,
  rad: number,
  R: number,
  n1: number,
  l: CraterLaw,
  seed: number,
  dmin: number,
  out: Crater[],
  reaches = REACH,
  far?: (d: Vector3) => number,
  withSheets = false,
  radiusOf = len,
): void {
  const wide = far ? 3.4 : 1;
  for (let D = TOP / 2, o = 18; D >= Math.max(dmin, l.dmin) && D > 0.01; D /= 2, o--) {
    if (D > R) continue;
    const reach = REACH * D, S = Math.min(2 * reach, R / 2), h = S / 2, room = h * wide;
    const mean = density(D, n1, l) * S * S * S / (2 * h);
    if (mean <= 0) continue;
    const q = rad + reaches * D, away = radiusOf(c), sinTo = q / away, cosTo = Math.sqrt(Math.max(0, 1 - sinTo * sinTo));
    const x0 = Math.floor((c[0] - q - room) / S), x1 = Math.floor((c[0] + q + room) / S);
    const y0 = Math.floor((c[1] - q - room) / S), y1 = Math.floor((c[1] + q + room) / S);
    const z0 = Math.floor((c[2] - q - room) / S), z1 = Math.floor((c[2] + q + room) / S);
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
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
        const pr = radiusOf(p), r0 = far ? far(scale(p, 1 / pr)) : R;
        if (Math.abs(pr - r0) > (far ? room : h)) continue;
        const v = scale(p, r0 / pr);
        if (hypot(v[0] - c[0], v[1] - c[1], v[2] - c[2]) > q) continue;
        if (far && Math.abs(pr - r0) * square(far, scale(p, 1 / pr), radiusOf) > h) continue;
        const d = drawDiameter(D, u, l);
        if (d < l.dmin) continue;
        const ageExposure = a * Math.min(n1, lifetime(D * 1.35, l));
        if (l.maxExposurePerKm2 !== undefined && ageExposure > l.maxExposurePerKm2) continue;
        const one = makeCrater(v, d, ageExposure, l, hash4(id | 0, k, o, 3), withSheets);
        one.within = reaches * D;
        out.push(one);
      }
    }
  }
}

// source: Allen 1979 (PRIOR); secondary crater chains along rays, largest ~4% of parent, slope -4
export function secondaries(
  k: Crater,
  l: CraterLaw,
  R: number,
  c: Vector3,
  rad: number,
  dmin: number,
  out: Crater[],
  withSheets = false,
  radiusOf = len,
): void {
  const D = 2 * k.R;
  if (k.left < 0.35 || k.size < 25 || 0.04 * D < dmin) return;
  const r = new Rand(hash4(k.id | 0, 5, 5, 77));
  const n = scale(k.c, 1 / radiusOf(k.c));
  const e = hypot(n[0], n[1]) || 1;
  const E: Vector3 = [-n[1] / e, n[0] / e, 0];
  const N: Vector3 = [-n[2] * n[0] / e, -n[2] * n[1] / e, e];
  for (let q = 0; q < 90; q++) {
    const a = 6.2832 * r.u();
    const r0 = 2 + 3.8 * positivePower(r.u(), 1.3);
    const m = 4 + Math.floor(14 * r.u());
    const ru = r.u(), run = 0.05 + 0.5 * ru * ru;
    const turn = 0.25 * r.n();
    const bu = r.u(), big = 0.014 + 0.026 * bu * bu;
    for (let i = 0; i < m; i++) {
      const d = D * big * pow(1 - r.u() * 0.75, 1.2) * Math.sqrt(3 / r0);
      const t = r0 + run * i / m + 0.02 * r.n();
      const b = a + turn * 0.2 * i / m + 0.012 * r.n() / r0;
      if (d < dmin) continue;
      const x = k.R * t * cos(b) / R;
      const y = k.R * t * sin(b) / R;
      const p: Vector3 = [n[0] + E[0] * x + N[0] * y, n[1] + E[1] * x + N[1] * y, n[2] + E[2] * x + N[2] * y];
      const v = scale(p, R / radiusOf(p));
      if (hypot(v[0] - c[0], v[1] - c[1], v[2] - c[2]) > rad + 1.5 * d) continue;
      const s = makeCrater(v, d, k.n1 * 0.999, l, hash4(q, i, 6, k.id | 0), withSheets);
      s.depth *= 0.6; s.rim *= 0.7; s.fresh *= 0.3; s.within = 1.5 * d; s.of = k;
      out.push(s);
    }
  }
}
