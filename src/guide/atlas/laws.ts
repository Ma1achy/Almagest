import { kepler3 } from '../../core/physics/orbits/period';
import { PI, clamp, exp, naturalLog, pow, sin } from '../../makers/life/alien/body-plans/num';
import type { World } from './record';

type Hours = number;
type Kelvin = number;
type ThousandKm = number;
type Degrees = number;
type WattsPerSqM = number;

export const G = 6.6743e-11, SB = 5.670374e-8, ME = 5.972e24, RE = 6.371e6, MS = 1.989e30;
export const RS = 6.957e8, AU = 1.496e11, KB = 1.380649e-23, AMU = 1.66054e-27, SUN = 1361;
const cbrt = (x: number) => pow(x, 1 / 3);
export const gravity = (m: number, r: number): number => G * m * ME / (r * RE * (r * RE));
export const density = (m: number, r: number): number =>
  m * ME / (4 / 3 * PI * (r * RE) * (r * RE) * (r * RE));
export const light = (w: World): number => w.stars.reduce((s, a) => s + a.lum / (a.far * a.far), 0);
// source: Kepler's third law
export const round = (m: number, a: number): Hours => kepler3(a, m) / 3600;
export const year = (w: World): number =>
  w.stars.length ? round(w.stars[0]!.mass * MS, w.stars[0]!.far * AU) / 24 : 0;
export const hostHeat = (w: World): number => {
  const h = w.host;
  if (!h?.glow) return 0;
  const s = h.radius * RE / (h.far * 1e6);
  const g2 = h.glow * h.glow;
  return SB * g2 * g2 * s * s / 4;
};
export const bare = (w: World): Kelvin => {
  const f = light(w) * SUN * (1 - w.body.albedo) / 4 + w.body.inner + hostHeat(w) + 3e-6;
  return Math.sqrt(Math.sqrt(f / SB));
};
// source: grey-atmosphere radiative equilibrium
export const tauWanted = (w: World): number => {
  const q = (w.T + 273.15) / bare(w);
  return (q * q * q * q - 1) / 0.75;
};
// source: ESTIMATE, fit to Earth/Venus/Mars/Titan and H2 collision-induced
export const tauMost = (w: World): number => {
  const p = w.air.p;
  const h = w.air.mix['H2'] ?? 0;
  return p < 1e-4 ? 0.1 : 0.2 + 3.2 * pow(p, 0.9) + Math.min(4e4, 0.06 * h * p * p);
};
export const tauUsual = (p: number, h2 = 0): number =>
  p < 1e-4 ? 0 : 0.84 * pow(p, 0.75) + Math.min(1e4, 0.02 * h2 * p * p);
export const MU: Record<string, number> = {
  H2: 2, He: 4, CH4: 16, NH3: 17, H2O: 18, Ne: 20, N2: 28, CO: 28, O2: 32, H2S: 34, Ar: 40,
  CO2: 44, SO2: 64, Cl2: 71, SiO: 44, Na: 23, S2: 64, Fe: 56, SF6: 146, C2H6: 30, Kr: 84,
};
export const mu = (w: World): number => {
  let s = 0, n = 0;
  for (const [k, v] of Object.entries(w.air.mix)) {
    s += (MU[k] ?? 30) * v;
    n += v;
  }
  return n ? s / n : 29;
};
// source: Jeans escape; exosphere T ESTIMATE from Earth/Mars/Venus/Titan
export const grip = (w: World): number => {
  const main = Object.entries(w.air.mix).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'N2';
  const T = Math.min(9000, bare(w) + 740 * light(w) * (main === 'CO2' ? 0.05 : 1));
  const ve = Math.sqrt(2 * G * w.body.mass * ME / (w.body.radius * RE));
  return ve / Math.sqrt(3 * KB * T / ((MU[main] ?? 30) * AMU));
};
// source: other-life chem.ts (Clausius-Clapeyron); + rows ESTIMATE, K
export const LIQUIDS: Record<string, {
  melt: Kelvin; boil: Kelvin; vap: number; critT: Kelvin; critP: number; tripleP?: number;
}> = {
  water: { melt: 273, boil: 373, vap: 40700, critT: 647, critP: 221 },
  ammonia: { melt: 195, boil: 240, vap: 23300, critT: 405, critP: 113 },
  methane: { melt: 91, boil: 112, vap: 8200, critT: 191, critP: 46 },
  silicone: { melt: 223, boil: 760, vap: 75000, critT: 900, critP: 12 },
  sulphur: { melt: 388, boil: 718, vap: 45000, critT: 1314, critP: 207 },
  brine: { melt: 252, boil: 382, vap: 41000, critT: 670, critP: 250 },
  carbonic: { melt: 217, boil: 195, vap: 15300, critT: 304, critP: 74, tripleP: 5.2 },
  nitrogen: { melt: 63, boil: 77, vap: 5570, critT: 126, critP: 34 },
  acid: { melt: 283, boil: 610, vap: 56000, critT: 925, critP: 64 },
  peroxide: { melt: 217, boil: 390, vap: 43000, critT: 680, critP: 220 },
  'ammonia-water': { melt: 176, boil: 300, vap: 30000, critT: 500, critP: 200 },
  rock: { melt: 1400, boil: 3200, vap: 400000, critT: 6000, critP: 5000 },
  soda: { melt: 770, boil: 1700, vap: 200000, critT: 3000, critP: 500 },
  lead: { melt: 600, boil: 2022, vap: 179000, critT: 5000, critP: 1000 },
  tar: { melt: 230, boil: 620, vap: 60000, critT: 800, critP: 15 },
  hydrogen: { melt: 14, boil: 20.3, vap: 900, critT: 33, critP: 13 },
  helium: { melt: 0, boil: 4.2, vap: 83, critT: 5.2, critP: 2.3 },
  iron: { melt: 1811, boil: 3134, vap: 340000, critT: 9000, critP: 5000 },
};
export function span(what: string, p: number): [Kelvin, Kelvin] | null {
  const s = LIQUIDS[what];
  if (!s) return null;
  if (s.tripleP && p < s.tripleP) return null;
  const b = p <= 0 ? 0 : 1 / (1 / s.boil - 8.314 * naturalLog(Math.max(1e-12, p)) / s.vap);
  const top = p >= s.critP ? s.critT : Math.min(b > 0 ? b : s.critT, s.critT);
  return top > s.melt ? [s.melt, top] : null;
}
// source: Newton equilibrium tide (m)
export function tide(w: World): number {
  const M = w.body.mass * ME;
  const R = w.body.radius * RE;
  const one = (m: number, d: number) => 1.5 * m / M * (R / d) * (R / d) * (R / d) * R;
  let h = 0;
  for (const s of w.stars) {
    h += one(s.mass * MS, s.far * AU) * (w.body.locked && !w.host ? 3 * w.body.ecc : 1);
  }
  for (const m of w.moons) h += one(m.mass * ME, m.far * 1e6);
  if (w.host) h += one(w.host.mass * ME, w.host.far * 1e6) * (w.body.locked ? 3 * w.body.ecc : 1);
  return h;
}
// source: Gladman et al. 1996 (Q=100, k2=0.3, 12 h day; Gyr)
export function lockTime(w: World): number {
  const M = w.body.mass * ME;
  const R = w.body.radius * RE;
  const big = w.host ? w.host.mass * ME : (w.stars[0]?.mass ?? 0) * MS;
  const a = w.host ? w.host.far * 1e6 : (w.stars[0]?.far ?? 1e9) * AU;
  if (!big) return 1e9;
  const a3 = a * a * a;
  const om = 2 * PI / 43200;
  return om * a3 * a3 * 0.4 * M * R * R * 100 / (3 * G * big * big * 0.3 * R * R * R * R * R) / 3.156e16;
}
// source: fluid Roche limit (2.44 R) and Hill sphere stability limit (0.49 R_H)
export function room(w: World): [ThousandKm, ThousandKm] {
  const h = w.host;
  if (!h) return [0, 1e9];
  const roche = 2.44 * h.radius * RE * cbrt(density(h.mass, h.radius) / density(w.body.mass, w.body.radius)) / 1e6;
  const s = w.stars[0];
  return [
    roche,
    s ? 0.49 * s.far * AU * (1 - 0) * cbrt(h.mass * ME / (3 * s.mass * MS)) / 1e6 : 1e9,
  ];
}
export const held = (w: World): number => {
  const om = 2 * PI / (w.body.day * 3600);
  const g = gravity(w.body.mass, w.body.radius);
  return 1 - om * om * w.body.radius * RE / g;
};
export const airDensity = (w: World): number => w.air.p * 1e5 * mu(w) * AMU / (KB * (w.T + 273.15));
export const wide = (size: number, far: number): Degrees => {
  const q = size / far;
  return q > 0.5 ? 60 * q : q * 57.2958 * (1 + q * q / 24);
};
export interface Chem {
  id: string;
  from: Kelvin;
  best: Kelvin;
  to: Kelvin;
  low: number;
  high: number;
  quick: number;
  barrier: number;
}
// source: ESTIMATE, 0.25 W/kg at 310 K (Arrhenius), forest 1.2 W/m2
export const upkeep = (c: Chem, T: Kelvin): number =>
  0.25 * c.quick * (c.barrier ? exp(clamp(-c.barrier / 8.617e-5 * (1 / T - 1 / c.best), -60, 3)) : 1);
export function supply(w: World, feeds: string): WattsPerSqM | null {
  const S = light(w) * SUN;
  switch (feeds) {
    case 'light': {
      const t = w.stars[0]?.teff ?? 5800;
      return S / 4 * 0.45 * 0.02 * clamp((t - 1500) / 3500, 0.12, 1);
    }
    case 'redox': return 0.02 * w.body.inner + 0.002 * light(w);
    case 'heat': return 0.05 * (w.body.inner + hostHeat(w)) + 0.01 * S;
    case 'wind': return 0.5 * airDensity(w) * w.wind * w.wind * w.wind * 0.02;
    case 'tide': return 0.05 * w.body.inner;
    default: return null;
  }
}
export const kardashev = (watts: number): number => (naturalLog(Math.max(1, watts)) / 2.302585092994046 - 6) / 10;
export const sunWidth = (w: World): Degrees => {
  const s = w.stars[0];
  if (!s) return 0;
  const t = s.teff / 5772;
  const r = Math.sqrt(s.lum) / (t * t);
  return wide(2 * r * RS, s.far * AU);
};
export { sin };
