import { gasConstantJMolK, gravityM3KgS2 } from '../../../../core/physics/constants';
import { ATM, type Air, air, column, density, sinks } from './air.ts';
type Kilograms = number;
type Metres = number;
type Seconds = number;
type WattsPerM2 = number;
type Kelvin = number;
type Pascals = number;
type KgPerM2 = number;
type KgPerM2Year = number;
type UnitShare = number;
export interface Rec {
  seed: number; mass: Kilograms; radius: Metres; day: Seconds; flux: WattsPerM2; teff: Kelvin;
  T: Kelvin; p: Pascals; gas: Record<string, number>;
  water: KgPerM2; inner: WattsPerM2; melt: KgPerM2Year; field: number;
  dust: KgPerM2; grain: Metres; basin: Metres;
  imaginedLife?: boolean;
}
const G = gravityM3KgS2;
export const pull = (w: Rec): number => G * w.mass / w.radius ** 2;
export const HOME: Rec = { seed: 7, mass: 5.8 * 5.972e24, radius: 1.7 * 6.371e6, day: 6 * 3600, flux: 260, teff: 4300, T: 483, p: 103 * ATM, gas: { CO2: 0.985, SO2: 0.0004, CO: 0.003, H2: 0.0006, Ar: 0.011 }, water: 0.02, inner: 0.9, melt: 6, field: 1.9e-4, dust: 0.05, grain: 1.0e-6, basin: 9000 };
export function unfit(w: Rec): string | null {
  const g = pull(w) / 9.81, co2 = (w.gas.CO2 ?? 0) * w.p / ATM;
  if (g < 1.5) return 'too light: its air would not thicken fast enough with depth';
  if (w.water > 1) return 'water breaks silicone chains';
  if (co2 < 100) return 'too little carbon dioxide to dissolve anything';
  if (w.T < 423) return 'too cool: silicones and minerals react too slowly'; if (w.T > 573) return 'silicone chains come apart faster than they are mended';
  if (w.melt < 0.5 || w.inner < 0.25) return 'no fire below, so nothing to eat';
  if ((w.gas.O2 ?? 0) * w.p > 1e4) return 'oxygen would burn the chains to sand'; return null;
}
export const livesHere = (w: Rec): boolean => !!w.imaginedLife && unfit(w) === null;
export const lineage = 'independent';
export const quarry = (w: Rec): KgPerM2 => (w.gas.CO2 ?? 0) * w.p / pull(w);
export const nitrogen = (w: Rec): Pascals => (w.gas.N2 ?? 0) * w.p;
export function daylight(w: Rec): { depth: number; share: number; watts: number } { const tau = 3 * w.dust / (2 * 2900 * w.grain), om = 0.7, k = Math.sqrt(3 * (1 - om) * (1 - 0.7 * om)), share = 0.1 * Math.exp(-k * tau); return { depth: tau, share, watts: share * w.flux }; }
export function dusk(w: Rec): { stays: Seconds; feed: KgPerM2Year } { const g = pull(w), q = air(w.T, w.p), H = gasConstantJMolK * w.T / (0.044 * g), stays = H / sinks(q, w.grain, 2900, g); return { stays, feed: w.dust / stays * 3.156e7 }; }
export const airAt = (w: Rec, depth: Metres): Air => column(w.T, w.p, pull(w), depth);
// source: Chrastil's law, ESTIMATE (exponent 4, ref 600 kg/m3)
export const dissolves = (rho: number): number => (rho / 600) ** 4;
export const lush = (rho: number, vents: number): UnitShare => { const s = dissolves(rho); return vents / (vents + 0.15) * s / (s + 0.03); };
export type Region = 'plain' | 'slope' | 'basin' | 'deep'; export const region = (rho: number): Region => rho < 170 ? 'plain' : rho < 330 ? 'slope' : rho < 650 ? 'basin' : 'deep';
// source: ESTIMATE, 35 deg angle of repose (slope 1:1.7)
export function ancestors(heads: number, years: number, land: number, age: number, solid = 0.62): { lives: number; volume: number; high: number; wide: number } {
  const lives = heads * land * age / years, volume = lives * solid * 1.5, k = 1.7, high = Math.cbrt(3 * volume / (Math.PI * k * k)); return { lives, volume, high, wide: k * high };
}
// source: ESTIMATE, max 40/km2 (~9 kg mineral/yr per 100 kg)
export const heads = (green: number): number => 40 * green;
export { density };
