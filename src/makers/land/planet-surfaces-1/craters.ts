// Impact craters as a closed function of place, seed and surface age.
//
// Time is counted in impacts, not years: "exposure" is N1, the number of craters over 1 km a fresh
// surface would have collected per km^2. Impacts are uniform in it, and so is the small-impact
// churning that wears craters down. One uniform draw therefore gives a crater's age, its wear, and
// (because fully worn craters are never drawn) the balance between making and erasing.
import { Rand, type V3, dot, hash4, len, mix, scale, shown, smooth, sat, noise } from '../planet-surfaces/core.ts';

/** N(>=1 km) per km^2 on a lunar surface t Gyr old. Constants: 2303.17736 (search text). */
export const exposure = (t: number) => 5.44e-14 * (Math.exp(6.93 * t) - 1) + 8.38e-4 * t;
/** Age in Gyr from exposure. */
export function ageOf(n1: number): number {
  let a = 0, b = 4.6;
  for (let i = 0; i < 50; i++) { const m = (a + b) / 2; if (exposure(m) < n1) a = m; else b = m; }
  return (a + b) / 2;
}
// log10 N(>D) against log10 D (km), Ivanov, Neukum and Hartmann 2001. First three lunar terms seen in
// search text of a package that cites it; the rest from memory. The tests check them against counts.
const MOON = [-3.0876, -3.557528, 0.781027, 1.021521, -0.156012, -0.444058, 0.019977, 0.086850, -0.005874, -0.006809, 8.25e-4, 5.54e-5];
const MARS = [-3.384, -3.197, 1.257, 0.7915, -0.4861, -0.3630, 0.1016, 6.756e-2, -1.181e-2, -4.753e-3, 6.233e-4, 5.805e-5];
/** Cumulative number per km^2 of craters wider than D (km), for unit N1 of the Moon. */
export function production(D: number, mars = false): number {
  const c = mars ? MARS : MOON, x = Math.log10(Math.min(Math.max(D, 0.015), 300));
  let s = 0; for (let i = c.length - 1; i >= 0; i--) s = s * x + c[i]!;
  let n = 10 ** (s - MOON[0]!);
  if (D < 0.015) n *= (D / 0.015) ** -3;           // below the fitted range: slope held at -3 (ours)
  if (D > 300) n *= (D / 300) ** -2.2;
  return n;
}

export interface CraterLaw {
  g: number; ice: boolean; mars: boolean;
  /** Wear relative to the Moon's: wind, dust and water are faster. */
  wear: number;
  /** Smallest crater an atmosphere lets through, m. */
  dmin: number;
}
/** Diameter in m where simple bowls give way to flat floors. Moon 18 km, icy bodies 4 km at 1 m/s2 (2309.03861). */
export const transition = (l: CraterLaw) => (l.ice ? 4000 / l.g : 18000 * 1.62 / l.g);
/** Rim-to-floor depth and rim height of a fresh crater, m. Pike's lunar fits, moved with the transition size. */
export function shape(D: number, l: CraterLaw): { depth: number; rim: number; complex: number } {
  const s = 18 / (transition(l) / 1000), d = D / 1000 * s;     // the lunar crater of the same type, km
  const depthS = 0.196 * d ** 1.01, depthC = 1.044 * d ** 0.301, rimS = 0.036 * d ** 1.014, rimC = 0.236 * d ** 0.399;
  const c = smooth(10, 25, d);
  return { depth: 1000 / s * (depthS + (Math.min(depthS, depthC) - depthS) * c), rim: 1000 / s * (rimS + (Math.min(rimS, rimC) - rimS) * c), complex: c };
}

/** Share of the depth left after wear x = diffusivity * time / radius^2.
 *  Fitted here to two published points: 1 km keeps 52 % and 300 m keeps 7 % after 3 Gyr at 5.5 m2/Myr. */
export const wearLeft = (x: number) => 1 / (1 + 18.7 * Math.max(x, 0) ** 1.108);
const KAPPA_1KM = 5.5e3;         // m^2 per Gyr of present-day exposure
const KAPPA_SLOPE = 0.9;         // diffusivity grows with size (Fassett et al. 2022 say it does; the power is ours, set by the balance slope)
const PER_GYR = 8.38e-4;
export function wear(n1: number, D: number, l: CraterLaw): number {
  return KAPPA_1KM * (D / 1000) ** KAPPA_SLOPE * l.wear * (n1 / PER_GYR) / (D * D / 4);
}
export const DEAD = 0.05;        // drawn no longer below this share of the depth
/** Exposure at which a crater of size D is gone. */
export const lifetime = (D: number, l: CraterLaw) => ((1 / DEAD - 1) / 18.7) ** (1 / 1.108) / wear(1, D, l);

/** Mean number per m^2 with diameter in [D, 2D] that a surface of this exposure shows. */
export function density(D: number, n1: number, l: CraterLaw): number {
  if (2 * D <= l.dmin) return 0;
  const N = (production(D / 1000, l.mars) - production(2 * D / 1000, l.mars)) * 1e-6;
  return N * Math.min(n1, lifetime(D * 1.35, l));
}

export interface Crater { c: V3; R: number; n1: number; depth: number; rim: number; complex: number; left: number; fresh: number; id: number; ph: number }
export const REACH = 3;          // ejecta drawn to three radii

function make(c: V3, D: number, n1: number, l: CraterLaw, id: number): Crater {
  const s = shape(D, l);
  return { c, R: D / 2, n1, depth: s.depth, rim: s.rim, complex: s.complex, left: wearLeft(wear(n1, D, l)),
    fresh: Math.exp(-n1 / Math.min(PER_GYR * 0.7, 0.06 * lifetime(D, l))) * smooth(30, 1500, D), id, ph: (id & 1023) / 163 };
}

/** Diameter with the production law's own slope inside an octave. */
function draw(D: number, u: number, l: CraterLaw): number {
  const a = production(D / 1000, l.mars), b = production(2 * D / 1000, l.mars), k = Math.log2(a / b);
  return D * (1 - u * (1 - 2 ** -k)) ** (-1 / k);
}

export const TOP = 2 ** 18;      // octaves from 262 km up are one list for the whole body
/** The large craters and basins of a body. */
export function basins(R: number, n1: number, l: CraterLaw, seed: number, dmax = 0.8 * R): Crater[] {
  const out: Crater[] = [], area = 4 * Math.PI * R * R;
  for (let D = TOP, o = 0; D < dmax; D *= 2, o++) {
    const r = new Rand(hash4(o, 77, 5, seed));
    for (let k = r.poisson(density(D, n1, l) * area); k > 0; k--) {
      const d = draw(D, r.u(), l); if (d > dmax) continue;
      out.push(make(scale(r.dir(), R), d, r.u() * Math.min(n1, lifetime(D * 1.35, l)), l, hash4(k, o, 9, seed)));
    }
  }
  return out;
}

/** Every crater from TOP down to dmin whose ejecta touch the ball (c, rad) on a sphere of radius R.
 *  The lattice cell is 2 REACH radii of the largest crater in the octave, so at most 8 cells hold one point. */
export function gather(c: V3, rad: number, R: number, n1: number, l: CraterLaw, seed: number, dmin: number, out: Crater[]): void {
  for (let D = TOP / 2, o = 18; D >= Math.max(dmin, l.dmin) && D > 0.01; D /= 2, o--) {
    if (D > R) continue;
    const reach = REACH * D, S = Math.min(2 * reach, R / 2), h = S / 2;
    // The shell |r - R| < h/... of the cells is flattened onto the sphere: uniform in area when thin.
    const mean = density(D, n1, l) * S * S * S / (2 * h);
    if (mean <= 0) continue;
    const q = rad + reach;
    const x0 = Math.floor((c[0] - q - h) / S), x1 = Math.floor((c[0] + q + h) / S), y0 = Math.floor((c[1] - q - h) / S), y1 = Math.floor((c[1] + q + h) / S), z0 = Math.floor((c[2] - q - h) / S), z1 = Math.floor((c[2] + q + h) / S);
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const mr = Math.hypot((x + 0.5) * S, (y + 0.5) * S, (z + 0.5) * S);
      if (Math.abs(mr - R) > h + 0.87 * S) continue;
      const id = hash4(x, y, z, seed + o * 7919), r = new Rand(id);
      for (let k = r.poisson(mean); k > 0; k--) {
        const p: V3 = [(x + r.u()) * S, (y + r.u()) * S, (z + r.u()) * S], u = r.u(), a = r.u();
        const pr = len(p); if (Math.abs(pr - R) > h) continue;
        const v = scale(p, R / pr);
        if (Math.hypot(v[0] - c[0], v[1] - c[1], v[2] - c[2]) > q) continue;
        const d = draw(D, u, l);
        if (d < l.dmin) continue;
        out.push(make(v, d, a * Math.min(n1, lifetime(D * 1.35, l)), l, hash4(id | 0, k, o, 3)));
      }
    }
  }
}

/** Running state at one point: height, exposure of the ground, ray brightness, and the younger craters covering it. */
export interface Ground { h: number; n1: number; fresh: number; cover: number[] }

/** Adds one crater to a point at distance d. Craters come largest first, so what is already there is broader. */
export function stamp(k: Crater, d: number, along: V3, texel: number, g: Ground, base: number): void {
  let r = d / k.R;
  if (r >= REACH) return;
  // Ground remade since this crater formed does not show it. Continuous, so no cliffs along the younger edge.
  let w = shown(k.R * 2, texel) * (1 - smooth(0.92, 1.08, k.n1 / base));
  for (let i = 0; i < g.cover.length && w > 0; i += 2) if (g.cover[i + 1]! < k.n1) w *= 1 - g.cover[i]!;
  if (w <= 0) return;
  let a = 0;
  if (r < 1.5) {
    a = angle(k, along);
    r /= 1 + (0.045 * Math.sin(3 * a + k.ph) + 0.03 * Math.sin(5 * a + 2.3 * k.ph) + 0.02 * Math.sin(9 * a + 1.7 * k.ph) + 0.012 * Math.sin(17 * a + 3.1 * k.ph)) * (1 - smooth(1.1, 1.5, r));
  }
  const f = k.left, D = k.depth, H = k.rim;
  let z: number;
  if (r < 1) {
    const floor = 0.62 * k.complex, t = r <= floor ? 0 : (r - floor) / (1 - floor);      // floor radius grows with size
    z = H - D + D * (k.complex > 0 ? t * t * (3 - 2 * t) * 0.35 + t * t * 0.65 : t * t);
    if (k.complex > 0) {
      const pk = r < 0.4 ? Math.exp(-((r / 0.12) ** 2)) * (1 + 0.5 * Math.sin(3 * a + k.ph)) * 0.32 * k.complex : 0;
      const step = Math.sin(t * 19 + 2 * Math.sin(2 * a + k.ph) + 1.2 * Math.sin(7 * a + k.ph)) * 0.022 * k.complex * smooth(0, 0.15, t) * (1 - smooth(0.8, 1, t));
      z += D * (pk + step);
    }
  } else z = H * (r ** -3 - REACH ** -3) / (1 - REACH ** -3);
  // fully worn shape: a bowl that has lost no volume, z = -(1 - s) exp(-s), s = (r / 0.8)^2
  const s = (r / 0.8) ** 2, old = -(1 - s) * Math.exp(-s) * D * (1 - 0.35 * k.complex), worn = sat((1 - f) * 1.25);
  g.h += w * f * (z * (1 - worn) + old * worn);
  if (r < 1.6) { const c = (1 - smooth(1.0, 1.6, r)) * w; g.cover.push(c, k.n1); g.n1 = g.n1 + (Math.min(g.n1, k.n1) - g.n1) * c; }
  // bright rays: fresh rock from below the churned soil, so only from craters deep enough, and only while young
  if (k.fresh > 0.02) {
    if (r >= 1.5) a = angle(k, along);
    const ray = r < 1.1 ? 1 : 0.5 + 0.5 * noise(Math.cos(a) * 6, Math.sin(a) * 6, k.ph + r * 0.25, k.id | 0);
    g.fresh += w * k.fresh * (r < 1 ? 1 : (r < 1.1 ? 1 : mix(0.25, 1, smooth(0.35, 0.8, ray))) * r ** -2.2 * (1 - smooth(2.2, REACH, r)));
  }
}
let ax: V3 = [0, 0, 0], lastA = 0; let lastK: Crater | null = null, lx = 0, ly = 0, lz = 0;
function angle(k: Crater, v: V3): number {
  if (k === lastK && v[0] === lx && v[1] === ly && v[2] === lz) return lastA;
  lastK = k; lx = v[0]; ly = v[1]; lz = v[2];
  const n = k.c, rl = len(n);
  // east and north at the crater
  const e = Math.hypot(n[0], n[1]) || 1; ax = [-n[1] / e, n[0] / e, 0];
  const ny: V3 = [-n[2] * n[0] / (e * rl), -n[2] * n[1] / (e * rl), e / rl];
  lastA = Math.atan2(dot(v, ny), dot(v, ax));
  return lastA;
}

/** Mean square slope of craters too small for the texel, on ground of this exposure. */
export function lostCraterSlope(texel: number, n1: number, l: CraterLaw): number {
  // it changes slowly with exposure: kept at steps of 3 %, read between them
  if (n1 <= 1e-9) return 0;
  let memo = slopeMemo.get(l); if (!memo) slopeMemo.set(l, memo = new Map());
  let row = memo.get(texel); if (!row) memo.set(texel, row = new Map());
  const x = Math.log(n1) / 0.03, i = Math.floor(x), at = (k: number) => { let v = row!.get(k); if (v === undefined) row!.set(k, v = lostSlope(texel, Math.exp(k * 0.03), l)); return v; };
  return mix(at(i), at(i + 1), x - i);
}
const slopeMemo = new Map<CraterLaw, Map<number, Map<number, number>>>();
function lostSlope(texel: number, n1: number, l: CraterLaw): number {
  let s = 0;
  for (let D = 2 ** Math.floor(Math.log2(texel * 4)); D >= Math.max(l.dmin, 0.02); D /= 2) {
    const w = shown(1.35 * D, texel), n = density(D, n1, l);
    const sh = shape(1.35 * D, l), sl = sh.depth / (0.68 * D);       // depth over radius
    s += (1 - w * w) * Math.min(1, n * Math.PI * (0.68 * D) ** 2) * 0.35 * sl * sl;
  }
  return s;
}
