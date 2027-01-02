import { cos, exp, log, positivePower, pow } from '../../../../core/math/det';
import { GAS, YEAR, type Liquid } from './world.ts';

const COS24 = Array.from({ length: 24 }, (_, i) => cos(i / 24 * 6.2832));
const COS12 = Array.from({ length: 12 }, (_, j) => cos((j + 0.5) / 12 * 6.2832));
const COS48 = Array.from({ length: 48 }, (_, i) => cos(i / 48 * 6.2832));
export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
// source: heat equation thermal skin depth (m)
export const skin = (period: number, kappa = 1e-6): number => Math.sqrt(kappa * Math.min(period, 1e12) / Math.PI);

/** Crack spacing over the depth of the layer that shrinks: about 3 for mud deeper than 2 mm (Goehring and others 2010, SEARCH); 0.8 to 1.2 when joints in a bed are saturated (Bai and Pollard 2000, SEARCH). */
export const CRACK_RATIO = 3, JOINT_RATIO = 1.1;
export const crackSpacing = (depth: number, ratio = CRACK_RATIO): number => ratio * depth;
// source: mud critical crack thickness ~2 mm (search)
export const cracksAt = (depth: number, strain: number): boolean => depth > 0.0015 && strain > 0.004;
// source: ESTIMATE, curl decay ~25 mm (m)
export const curl = (depth: number, strain: number): number => 1.2 * strain * crackSpacing(depth) * exp(-depth / 0.025);
// source: Lasser et al. 2023 (search); factor 60 fit (m)
export const saltPlate = (evap: number): number => clamp(60 * 0.4 * 1.3e-9 / Math.max(evap / YEAR, 1e-10), 0.8, 4);

/** Width of cooling columns: front speed x width / diffusivity = 0.3 (Goehring and Morris 2008, field best fit, SEARCH). */
export const columnWidth = (v: number, kappa = 6.5e-7): number => 0.3 * kappa / v;
// source: conduction fit; wet front 6e-7 m/s ESTIMATE
export const frontSpeed = (depth: number, wet: number, kappa = 6.5e-7): number => Math.max(0.98 * kappa / Math.max(depth, 0.02), 6e-7 * wet);
// source: ESTIMATE, cooling time 60 s basalt, 1e7 s rhyolite
export const glassDepth = (wait: number, kappa = 6.5e-7): number => Math.sqrt(kappa * wait);
// source: ideal gas law; 0.65 percolation ESTIMATE
export const bubbleShare = (gas: number, p: number, T = 1400): number => { const v = gas * 2700 / 0.018 * GAS * T / Math.max(p, 2e4); return Math.min(0.65, v / (1 + v)); };

/** Share of the year a rock face spends in the cracking range, 3 to 8 K below freezing (Walder and Hallet 1985, Anderson 1998, SEARCH; strong rock cracks colder, down to 15 K below, SEARCH). For other liquids the same span is scaled by freezing point / 273 (stretched). */
export function frostWindow(T: number, dT: number, yT: number, l: Liquid, tough = 0): number { const k = l.freeze / 273.15, hi = l.freeze - (3 + 2 * tough) * k, lo = l.freeze - (8 + 7 * tough) * k; let n = 0; for (let i = 0; i < 24; i++) for (let j = 0; j < 12; j++) { const t = T + yT * COS24[i]! + dT * COS12[j]!; if (t < hi && t > lo) n++; } return n / 288; }
export function crossings(T: number, dT: number, yT: number, l: Liquid, day: number, year: number): number { let n = 0; for (let i = 0; i < 48; i++) if (Math.abs(T + yT * COS48[i]! - l.freeze) < dT) n++; const days = n / 48 * (Number.isFinite(day) ? year / day : 0); return 2 * days + (Math.abs(T - l.freeze) < yT ? 2 : 0); }
// source: ESTIMATE, alpine frost 0.1-1 mm/yr (m/yr)
export const frostRate = (window: number, damp: number, strength: number): number => 2.4e-3 * window * Math.min(1, window / 0.2) * damp * (6 / strength);

// source: Delbo et al. 2014; Paris-Erdogan cube ESTIMATE (m/yr)
export const heatRate = (dT: number, day: number, strength: number): number => { if (!Number.isFinite(day)) return 0; const q = dT / 50; return 5e-7 * q * q * q * Math.sqrt(86400 / day) * (6 / strength); };

/** Friction speed that starts grains of width d moving (Shao and Lu 2000, SEARCH for the form and the cohesion near 3e-4 kg/s2). */
export const windThreshold = (d: number, rhoS: number, rho: number, g: number): number => 0.111 * Math.sqrt((rhoS - rho) / rho * g * d + 3e-4 / (rho * d));
// source: Kok et al. 2012 (search; fit by density ratio)
export const impactRatio = (rhoS: number, rho: number): number => clamp(0.8 * positivePower(2200 / (rhoS / rho), 0.42), 0.1, 1.0);
export const easyGrain = (rhoS: number, rho: number, g: number): number => Math.sqrt(3e-4 / ((rhoS - rho) * g));
// source: Bagnold flux, constant 2.6 ESTIMATE (kg/m/s)
export const sandFlux = (u: number, ut: number, rho: number, g: number): number => { if (u <= ut) return 0; const r = ut / u; return 2.6 * rho / g * u * u * u * (1 - r) * (1 + r) * (1 + r); };
// source: NTRS Mars abrasion 7.7-210 um/yr (search; m/yr)
export const windWear = (q: number, u: number, strength: number, share: number): number => { const v = 18 * u; return 1.3e-6 * q * v * v / (strength * 1e6) * share * YEAR; };
// source: ESTIMATE, saltation hop ~8 u^2/g (m)
export const wearHeight = (u: number, g: number): number => clamp(5 * u * u / g, 0.03, 2.5);
// source: Lapotre et al. 2016 (ESTIMATE; 0.1 m Earth, 1-3 m thin air)
export const rippleLength = (u: number, g: number): number => clamp(9 * u * u / g, 0.05, 0.4);
export const dragRipple = (rho: number, u: number, visc = 1.2e-5): number => { const nu = visc / Math.max(rho, 1e-4); return 2.5e3 * nu / Math.max(u, 0.05) ; };
// source: ESTIMATE, angle of repose 32-36 deg
export const repose = (round: number): number => 0.75 - 0.13 * round;

// source: Manning's law, n=0.035 at 9.81 m/s2 (q m2/s)
export const flowDepth = (q: number, S: number, g: number): number => positivePower(q * 0.035 * Math.sqrt(9.81 / g) / Math.sqrt(Math.max(S, 1e-5)), 0.6);
// source: Shields number 0.045 ESTIMATE (search)
export const moved = (depth: number, S: number, rhoS: number, rho: number): number => rho * depth * S / (0.045 * Math.max(rhoS - rho, 30));
/** Fall speed of a grain (Ferguson and Church 2004, PRIOR). */
export const fallSpeed = (d: number, rhoS: number, rho: number, visc: number, g: number): number => { const R = (rhoS - rho) / rho, nu = visc / rho; return R * g * d * d / (18 * nu + Math.sqrt(0.75 * R * g * d * d * d)); };
// source: Rouse number 2.5 (m)
export function floats(us: number, rhoS: number, rho: number, visc: number, g: number): number { let a = 1e-7, b = 0.1; for (let i = 0; i < 40; i++) { const m = Math.sqrt(a * b); if (fallSpeed(m, rhoS, rho, visc, g) > us) b = m; else a = m; } return a; }
/** Roundness 0..1 after x km (saturating; Sternberg-like wear). Range km for this rock strength: soft sandstone few, limestone ten, quartzite over a hundred (orders PRIOR; weak rock wears faster by up to two orders, Attal and Lave 2009, SEARCH). Water ice rounds within a few km (Titan tumbler, SEARCH). */
export const rounded = (km: number, strength: number): number => 1 - exp(-km / (0.12 * pow(strength, 1.7)));
/** Grain width after x km: exponential fining, 0.02 a km in the field, mostly by sorting (Sternberg 1875; field one to two orders faster than wear, SEARCH). */
export const fined = (d0: number, km: number, a = 0.02): number => d0 * exp(-a * km);

/** Speed of chemical decay over that at 10 C with 1 m a year of run-off: activation energy 60 kJ/mol (White and Blum 1995, SEARCH: 59 to 63), with run-off to the 0.65 (PRIOR). */
export const decay = (T: number, runoff: number, l: Liquid): number => (runoff > 0 ? l.solvent * exp(-60000 / GAS * (1 / T - 1 / 283)) * pow(runoff, 0.65) : 0);
// source: Sak et al. 2004; Guadeloupe 0.1-0.3 mm/kyr (search; m)
export const rind = (rate: number, years: number, react: number): number => { const x = 3.5e-8 * rate * react * years; return x < 0.02 ? x : 0.02 * Math.sqrt(2 * x / 0.02 - 1); };
// source: Heimsath et al. 1997 (search: 53 m/Myr bare, 7 at 1 m)
export const soilDepth = (P0: number, E: number, most = 4): number => clamp(0.5 * log(Math.max(P0 / Math.max(E, 1e-9), 1)), 0, most);
export const SOIL_P0 = 53e-6;

/** Black varnish, micron: 0.6 to 2 a thousand years over long times (Liu and Broecker 2000, SEARCH), full near 200. Needs dust, a little moisture, and a face that wears slower than it grows. */
export const varnish = (years: number, damp: number, dust: number, wear: number): number => Math.min(200, 1e-3 * years * damp * dust) / (1 + wear / 2e-9);
// source: ESTIMATE, desert basin salts 0.3 kg/m3 (m)
export const evaporite = (evap: number, years: number, salts: number): number => evap * years * 0.3 * salts / 2100;

/** Depth of broken soil after t years at this rate of hits: medians of 3 to 9 m over mare ages (2025 study, SEARCH), 5 m at 3.5e9; growth limits itself (Quaide and Oberbeck 1975, SEARCH), power 0.6 (OURS). */
export const regolith = (t: number, hits: number): number => 5 * positivePower(t * hits / 3.5e9, 0.6);
// source: Horz et al. 1975; Basilevsky et al. 2013 (search; yr)
export const stoneLife = (D: number, hits: number): number => { const m = 1500 * D * D * D * 1000, t = 1.9e6 * positivePower(m / 10, 0.354); return t / (D > 1 ? 5 : D > 0.2 ? 1 + 4 * (D - 0.2) / 0.8 : 1) / Math.max(hits, 1e-9); };
// source: ESTIMATE, crater ~12x impactor width (m)
export const leastCrater = (column: number): number => 12 * column / 3000;
// source: ESTIMATE, how ripe with glass and fine iron the grains are that lie open on top: full in some 1e8 yr (0..1)
export const mature = (t: number, hits: number): number => 1 - exp(-t * hits / 1e8);
// source: Elliott et al. 2018 after Grier et al. 2001 and Hiesinger et al. 2012, the soil thrown out by Tycho, 109 million years old, is of maturity .278, that of Copernicus, 782, of .178; ESTIMATE that ripe soil is of .15, which gives .44 Gyr for how much of its brightness a whole blanket of bared soil still has: impacts bring unripe soil up from under the ripe
export const blanketBright = (t: number, hits = 1): number => exp(-t * hits / BLANKET_YEARS);
export const BLANKET_YEARS = 4.4e8;
// source: ESTIMATE, how deep small impacts have turned the soil over, some decimetres in 1e8 yr and a metre in 1e9. The broken ground itself goes deeper: regolith
export const stirredM = (t: number, hits = 1): number => positivePower(t * hits / 1e9, 0.7);
// source: ESTIMATE, micrometeorite wear 0.5 mm/Myr
export const dustWear = (t: number, hits: number): number => 5e-10 * t * hits;
