import { buoyantRadiusM } from '../../../../core/physics/dynamics/buoyancy';
import { gasScaleM } from '../../../../core/physics/matter/gas-scale';
import { boltzmannJK, gasConstantJMolK, stefanWm2K4 } from '../../../../core/physics/constants';
type MetresPerS2 = number;
type WattsPerM2 = number;
type Kelvin = number;
type Metres2PerS = number;
type MetresPerS = number;
type PerSecond = number;
type UnitShare = number;
type PascalSeconds = number;
type WattsPerMK = number;
type Metres = number;
type Metres2 = number;
type Kilograms = number;
type KilogramsPerM2 = number;
type KilogramsPerM3 = number;
type GramsPerM2 = number;
type Bar = number;
type Days = number;
export const R = gasConstantJMolK, SIGMA = stefanWm2K4, KB = boltzmannJK;
export interface Air {
  name: string;
  g: MetresPerS2;
  mu: number;
  cp: number;
  p0: Bar;
  T0: Kelvin;
  nabla: number;
  at: Bar[];
  flux: WattsPerM2;
  star: Kelvin;
  depth: number;
  more: number;
  mix: Metres2PerS;
  rise: MetresPerS;
  shear: PerSecond;
  convect: WattsPerM2;
  bolts: WattsPerM2;
  drop: string;
  rhoDrop: KilogramsPerM3;
  wet: UnitShare;
  eta: PascalSeconds;
  k: WattsPerMK;
}
export const bar = 1e5;
export const heat = (a: Air, p: number): number => Math.max(a.T0 * (p / a.p0) ** a.nabla, 60);
export const rho = (a: Air, p: number, mu = a.mu, T = heat(a, p)): number => (p * bar * mu * 1e-3) / (R * T);
export const eta = (a: Air, T: number): number => a.eta * (T / 300) ** 0.7;
export const scaleHeight = (a: Air, p: number): number => gasScaleM({ temperatureK: heat(a, p), molarKg: a.mu * 1e-3 }, a.g);
export const light = (a: Air, pBar: Bar): WattsPerM2 => {
  const t = Math.max(0, a.depth + a.more * Math.log(pBar));
  return a.flux / (1 + 0.75 * 0.18 * t) * Math.exp(-0.02 * t);
};

export const lift = (a: Air, pBar: Bar, molarMass = a.mu, dTK: Kelvin = 0): KilogramsPerM3 =>
  rho(a, pBar) - rho(a, pBar, molarMass, heat(a, pBar) + dTK);
export const floatRadius = (skinKgM2: KilogramsPerM2, upKgM3: KilogramsPerM3, loadRatio = 1): Metres =>
  buoyantRadiusM(skinKgM2, upKgM3, loadRatio);
export function warming(a: Air, pBar: Bar, absorb = 0.9): Kelvin {
  const T = heat(a, pBar), q = light(a, pBar) * absorb / 4, r = rho(a, pBar);
  const nu = eta(a, T) / r, k = a.k * (T / 300) ** 0.7, al = k / (r * a.cp * R / (a.mu * 1e-3));
  let d = 1;
  for (let i = 0; i < 60; i++) {
    const h = 0.5 * 0.1 * k * ((a.g * d) / (T * nu * al)) ** (1 / 3) + 4 * 0.5 * SIGMA * T ** 3;
    d = 0.5 * d + 0.5 * q / h;
  }
  return d;
}
export function holdWarm(a: Air, pBar: Bar, dTK: Kelvin): WattsPerM2 {
  const T = heat(a, pBar), r = rho(a, pBar), nu = eta(a, T) / r;
  const k = a.k * (T / 300) ** 0.7, al = k / (r * a.cp * R / (a.mu * 1e-3));
  return dTK * (0.05 * k * ((a.g * dTK) / (T * nu * al)) ** (1 / 3) + 2 * SIGMA * T ** 3);
}
export const refine = (T: Kelvin, share: UnitShare): number => -R * T * Math.log(share);
export const vacuum = (a: Air, pBar: Bar, youngPa: number, densityKgM3: KilogramsPerM3, knock: UnitShare = 1): number => {
  const t = rho(a, pBar) / (3 * densityKgM3);
  return (pBar * bar) / (knock * 2 * youngPa * t * t / Math.sqrt(3 * (1 - 0.2 ** 2)));
};
// source: Akhmeteli & Gavrilin vacuum sandwich, ESTIMATE (numbers)
export const vacuumSandwich = (a: Air, p: number, E: number, s: number, knock = 1): number => { const m = rho(a, p) / 3, tf = m / 3 / s, h = m / 3 / (0.02 * s); return (p * bar) / (knock * 2 * E * tf * h * 2 / Math.sqrt(1 - 0.2 ** 2)); };
export const STUFF = { diamond: [1.05e12, 3520], 'boron carbide': [4.6e11, 2520], 'silicon carbide': [4.3e11, 3210], silica: [7.2e10, 2200], nacre: [7e10, 2700], chitin: [7e9, 1400], cellulose: [1.3e11, 1500] } as const;

export function fall(a: Air, pBar: Bar, radiusM: Metres, densityKgM3: KilogramsPerM3): MetresPerS {
  const T = heat(a, pBar), d = rho(a, pBar), e = eta(a, T);
  const free = (e / (pBar * bar)) * Math.sqrt(Math.PI * R * T / (2 * a.mu * 1e-3));
  const slip = 1 + 1.26 * free / radiusM;
  let v = (2 * (densityKgM3 - d) * a.g * radiusM * radiusM * slip) / (9 * e);
  for (let i = 0; i < 80; i++) {
    const Re = Math.max(2 * radiusM * v * d / e, 1e-9);
    const cd = 24 / Re * (1 + 0.15 * Re ** 0.687) + 0.42 / (1 + 42500 * Re ** -1.16);
    v = 0.5 * v + 0.5 * Math.sqrt((8 * radiusM * (densityKgM3 - d) * a.g * slip) / (3 * d * cd));
  }
  return v;
}
export function aloft(a: Air, pBar: Bar, radiusM: Metres, densityKgM3: KilogramsPerM3, layerM: Metres = 0.5 * scaleHeight(a, pBar)): Days {
  const v = fall(a, pBar, radiusM, densityKgM3), Pe = v * layerM / a.mix;
  return (Pe < 1e-3 ? layerM * layerM / (2 * a.mix) : (layerM / v) * (1 - (1 - Math.exp(-Pe)) / Pe)) / 86400;
}
export function lofted(a: Air, pBar: Bar, densityKgM3: KilogramsPerM3, upMS: MetresPerS = a.rise): Metres {
  let lo = 1e-7, hi = 10;
  for (let i = 0; i < 60; i++) {
    const m = Math.sqrt(lo * hi);
    if (fall(a, pBar, m, densityKgM3) < upMS) lo = m;
    else hi = m;
  }
  return lo;
}

export interface Flyer {
  mass: Kilograms;
  wing: Metres2;
  cl?: number;
  ld?: number;
}
export function fly(a: Air, p: number, f: Flyer) { const w = f.mass * a.g, v = Math.sqrt((2 * w) / (rho(a, p) * f.wing * (f.cl ?? 1))), power = w * v / (f.ld ?? 12); return { speed: v, power, perKg: power / f.mass, sink: v / (f.ld ?? 12) }; }
// source: ESTIMATE, 12 W/kg at 1 kg after birds
export function heaviest(a: Air, p: number, ld = 14): number { let m = 1e-6; while (m < 1e7) { const f = fly(a, p, { mass: m, wing: 0.18 * m ** (2 / 3), ld }); if (f.perKg > 12 * m ** -0.25) break; m *= 1.05; } return m; }

export const KEEP = { light: 0.5 * 0.01, bolts: 0.01 * 0.5, shear: 1e-4, step: 0.1 }, DRY = 17e6;
export interface Larder {
  light: WattsPerM2;
  bolts: WattsPerM2;
  wind: WattsPerM2;
  made: WattsPerM2;
  makers: GramsPerM2;
  grazers: GramsPerM2;
  hunters: GramsPerM2;
}
export function larder(a: Air, pBar: Bar, days: Days = 10): Larder {
  const l = light(a, pBar) * KEEP.light, b = a.bolts * KEEP.bolts, w = a.convect * KEEP.shear;
  const made = l + b + w, s = made * 86400 / DRY * 1e3;
  return { light: l, bolts: b, wind: w, made, makers: s * days, grazers: s * KEEP.step * 40, hunters: s * KEEP.step ** 2 * 60 };
}
export const shearPower = (a: Air, pBar: Bar, spanM: Metres): WattsPerM2 => {
  const v = Math.min(a.shear * spanM, 60);
  return (2 / 27) * rho(a, pBar) * v ** 3 * 1.2;
};

export interface Verdict { ok: boolean; why: string; p: Bar; T: Kelvin }
export function live(a: Air, pBar: Bar): Verdict {
  const T = heat(a, pBar), m = larder(a, pBar).made;
  const no = (why: string): Verdict => ({ ok: false, why, p: pBar, T });
  if (!a.drop) return no('no liquid ever forms');
  if (a.drop === 'water' && T > 395) return no('too hot');
  if (a.drop === 'water' && T < 253) return no('frozen');
  if (a.drop === 'acid' && (T > 395 || T < 263)) return no('too hot or too cold for the drops');
  if (a.drop === 'methane' && (T > 115 || T < 80)) return no('methane boils or freezes');
  if (a.wet < 0.585 && a.drop !== 'methane') return no('too dry: water activity ' + a.wet);
  if (m < 1e-7) return no('nothing to live on');
  return { ok: true, why: a.drop === 'methane' ? 'only if life can use methane' : 'mild, wet, fed', p: pBar, T };
}
const H2 = { eta: 8.9e-6, k: 0.17, cp: 3.4 }, CO2 = { eta: 1.5e-5, k: 0.017, cp: 4.5 }, N2 = { eta: 1.8e-5, k: 0.026, cp: 3.5 };
// source: docs/objects/cloud-life.md section 3
export const AIRS: Record<string, Air> = {
  venus: { name: 'Venus as it is', g: 8.87, mu: 43.4, ...CO2, p0: 1, T0: 348, nabla: 0.18, at: [0.5, 1, 2], flux: 650, star: 5772, depth: 25, more: 8, mix: 30, rise: 3, shear: 3e-3, convect: 40, bolts: 1e-6, drop: 'acid', rhoDrop: 1800, wet: 0.004 },
  wetVenus: { name: 'Venus-like, wetter', g: 8.6, mu: 40.5, ...CO2, p0: 1, T0: 318, nabla: 0.18, at: [0.5, 1, 2], flux: 520, star: 5772, depth: 22, more: 8, mix: 30, rise: 6, shear: 3e-3, convect: 60, bolts: 3e-4, drop: 'acid', rhoDrop: 1300, wet: 0.72 },
  jovian: { name: 'Jupiter-like', g: 24.8, mu: 2.3, ...H2, p0: 1, T0: 166, nabla: 0.3, at: [1, 5, 8], flux: 12.6, star: 5772, depth: 16, more: 24, mix: 1000, rise: 100, shear: 1e-3, convect: 7.5, bolts: 3e-4, drop: 'water', rhoDrop: 1000, wet: 0.9 },
  neptunian: { name: 'warm sub-Neptune', g: 12, mu: 3.1, ...H2, p0: 1, T0: 288, nabla: 0.27, at: [0.5, 1, 3], flux: 340, star: 3500, depth: 14, more: 18, mix: 300, rise: 40, shear: 2e-3, convect: 60, bolts: 3e-4, drop: 'water', rhoDrop: 1000, wet: 0.95 },
  titanian: { name: 'Titan-like', g: 1.352, mu: 27.6, ...N2, p0: 1.45, T0: 94, nabla: 0.2, at: [0.5, 1, 1.45], flux: 2.6, star: 5772, depth: 6, more: 2, mix: 0.5, rise: 5, shear: 1e-3, convect: 0.05, bolts: 0, drop: 'methane', rhoDrop: 450, wet: 0 },
  thick: { name: 'thick-aired small rock', g: 4.4, mu: 30, ...N2, p0: 4, T0: 300, nabla: 0.24, at: [1, 2, 3], flux: 300, star: 5400, depth: 8, more: 3, mix: 30, rise: 12, shear: 2e-3, convect: 60, bolts: 5e-4, drop: 'water', rhoDrop: 1000, wet: 0.98 },
  moon: { name: 'low-gravity moon with air', g: 1.8, mu: 29, ...N2, p0: 1.2, T0: 289, nabla: 0.24, at: [0.3, 0.7, 1.2], flux: 240, star: 5772, depth: 6, more: 2, mix: 60, rise: 8, shear: 1e-3, convect: 50, bolts: 2e-4, drop: 'water', rhoDrop: 1000, wet: 0.97 },
  dwarf: { name: 'cold brown dwarf', g: 100, mu: 2.3, ...H2, p0: 1, T0: 200, nabla: 0.3, at: [1, 4, 8], flux: 0, star: 0, depth: 10, more: 20, mix: 1000, rise: 120, shear: 1e-3, convect: 220, bolts: 1e-2, drop: 'water', rhoDrop: 1000, wet: 0.9 },
};
export function table(): string[] {
  const n = (x: number, d = 2) => !isFinite(x) ? '-' : x >= 1000 ? x.toExponential(1) : +x.toPrecision(d) + ''; const o: string[] = [];
  for (const a of Object.values(AIRS)) for (const p of a.at) { const T = heat(a, p), v = live(a, p), L = larder(a, p), pure = lift(a, p, 2.016), dT = warming(a, p), man = fly(a, p, { mass: 90, wing: 6 }), air = a.mu > 20 ? lift(a, p, 28.8) : NaN;
    o.push([a.name, n(p), n(T, 3), n(rho(a, p)), n(light(a, p)), n(pure), n(air), n(dT), n(floatRadius(0.1, pure)), n(floatRadius(5, pure)), n(man.speed), n(man.power), n(heaviest(a, p)), n(aloft(a, p, 1e-6, a.rhoDrop)), n(1e3 * lofted(a, p, a.rhoDrop)), n(L.makers), n(L.grazers), v.ok ? 'yes: ' + v.why : 'no: ' + v.why].join(' | ')); } return o;
}
