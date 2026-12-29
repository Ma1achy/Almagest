// From minerals, grain size and exposure to colour. Hapke's slab grains and intimate mixing; metallic iron made by
// exposure coats every grain (Hapke 2001); glass made by small impacts hides the crystals.
import { hapke, hapkeW } from '../planet-surfaces/materials.ts';
import { EL, MINERALS, type Mineral, type Mix, type Name, el, elements, normal } from './minerals.ts';

/** Fitted against returned lunar soils (tests): violet slopes of silicates, of glass, of titanium in glass, and grey loss in glass. */
export const FIT = { uv: 0.352, glass: 0.133, ti: 0.104, grey: 20.95 };
const near = (t: readonly (readonly number[])[], x: number, k: number) => { let i = 0; while (i < t.length - 2 && x > t[i + 1]![0]!) i++; const a = t[i]!, b = t[i + 1]!, f = Math.min(Math.max((x - a[0]!) / (b[0]! - a[0]!), 0), 1); return a[k]! + (b[k]! - a[k]!) * f; };
/** Iron metal: wavelength um, n, k. After Johnson and Christy 1974 and Palik (PRIOR). */
const IRON = [[0.35, 2.0, 2.45], [0.42, 2.45, 2.75], [0.5, 2.75, 2.9], [0.6, 2.9, 3.05], [0.7, 2.95, 3.25], [0.8, 3.0, 3.5], [1.0, 3.2, 4.1], [1.3, 3.4, 5.0], [1.7, 3.6, 6.1], [2.5, 4.1, 8.2]] as const;

/** Absorption coefficient, 1/cm. */
export function alpha(m: Mineral, um: number): number {
  const o = m.o; let a = o.grey;
  for (const [c, w, s] of o.band ?? []) a += s * Math.exp(-(((um - c) / w) ** 2));
  for (const [c, w, s] of o.edge ?? []) a += s / (1 + Math.exp((um - c) / w));
  if (o.uv) a += (m.cf ? FIT.uv : 1) * o.uv[0] * Math.exp((0.35 - um) / o.uv[1]);
  return a;
}
/** Absorption by a share of iron spheres far smaller than light, by mass of the host, 1/cm. Hapke 2001 (form ABSTRACT, constants PRIOR). */
export function ironAlpha(um: number, share: number, hostRho: number, nh = 1.6): number {
  const n = near(IRON, um, 1), k = near(IRON, um, 2), a = n * n - k * k + 2 * nh * nh, b = 2 * n * k, z = nh ** 3 * n * k / (a * a + b * b);
  return 36 * Math.PI * z * share * hostRho / 7.87 / (um * 1e-4);
}
/** Glass of any rock: broad iron bands and a violet slope that titanium steepens. iron and titanium as mass shares of FeO, TiO2. */
const glassAlpha = (um: number, fe: number, ti: number) => 6 + fe * (30 * FIT.grey + 130 * Math.exp(-(((um - 1.07) / 0.24) ** 2)) + 60 * Math.exp(-(((um - 1.9) / 0.35) ** 2)) + 330 * FIT.glass * Math.exp((0.35 - um) / 0.1)) + fe * ti * 9000 * FIT.ti * Math.exp((0.35 - um) / 0.12);

/** Scattering share of a grain: outer mirror, inner mirror, loss inside. d in um. */
function slab(n: number, a: number, um: number, d: number): number {
  const k = a * um * 1e-4 / (4 * Math.PI), r = ((n - 1) ** 2 + k * k) / ((n + 1) ** 2 + k * k), Se = r + 0.05, Si = 1 - 4 / (n * (n + 1) ** 2), T = Math.exp(-a * d * 1e-4);
  return Se + (1 - Se) * (1 - Si) * T / (1 - Si * T);
}
export interface Soil {
  /** Grain size that light meets, um. */ d: number;
  /** Iron metal made by exposure at saturation, as a share of the FeO present. */ iron: number;
  /** Glass share at saturation. */ glass: number;
  /** Iron metal added whatever the rock holds (brought by dust), mass share at saturation. */ dust?: number;
}
export const LUNAR: Soil = { d: 46.3, iron: 0.00908, glass: 0.552, dust: 0.00033 };
/** Single scattering at one wavelength for a mix at an exposure state from 0 (fresh) to 1 (saturated), and its share of the cross-section per gram. */
export function scatter(mix: Mix, s: Soil, age: number, um: number): { w: number; q: number } {
  const m = normal(mix), E = elements(m), iFe = EL.indexOf('Fe'), iTi = EL.indexOf('Ti'), metal = m.kamacite ?? 0, feo = Math.max(0, E[iFe]! - metal * 0.93 - 1.3 * (m.rust ?? 0) - (m.haematite ?? 0) * 0.7 - (m.magnetite ?? 0) * 0.72 - (m.troilite ?? 0) * 0.635) * 1.286, tio = E[iTi]! * 1.668;
  const np = age * (s.iron * feo + (s.dust ?? 0)), gl = age * s.glass, phases = new Map<string, { v: number; a: number; n: number; d: number; metal: boolean }>();
  for (const k in m) {
    if (k === 'rust') continue;
    const q = MINERALS[k as Name], v = m[k as Name]! / q.rho, p = phases.get(q.phase) ?? { v: 0, a: 0, n: 0, d: 0, metal: !!q.o.metal };
    p.v += v; p.a += v * alpha(q, um); p.n += v * q.o.n; p.d += v * q.d; phases.set(q.phase, p);
  }
  // rust is finer than light: it coats all grains rather than scattering for itself
  const rust = m.rust ?? 0; let coat = rust > 0 ? rust * alpha(MINERALS.rust, um) * 1.0 : 0; coat += np > 0 ? ironAlpha(um, np, 2.9) : 0;
  let S = 0, W = 0;
  const crystals = ['plagioclase', 'orthopyroxene', 'clinopyroxene', 'olivine', 'silica', 'spinel', 'ilmenite']; let melted = 0;
  for (const [name, p] of phases) {
    const n = p.n / p.v, d = p.d / p.v * s.d, take = crystals.includes(name) ? gl : 0; melted += p.v * take;
    const q = p.v * (1 - take) / d;
    let w: number;
    if (p.metal) { const N = near(IRON, um, 1), K = near(IRON, um, 2); w = Math.min(1, ((N - 1) ** 2 + K * K) / ((N + 1) ** 2 + K * K) * 0.92) * Math.exp(-coat * 4e-4); }
    else w = slab(n, p.a / p.v + coat, um, d);
    S += q; W += q * w;
  }
  if (melted > 0) { const q = melted / s.d; S += q; W += q * slab(1.62, glassAlpha(um, feo, tio) + coat * 1.15, um, s.d); }
  return { w: W / S, q: S };
}
/** Reflectance at the laboratory's standard angles (light at 30 degrees, seen from above) relative to a white plate. */
export const reflectance = (w: number) => hapke(w, 0.8660254, 1, 0.5235988) / 0.8660254;
export const reflect = (mix: Mix, s: Soil, age: number, um: number) => reflectance(scatter(mix, s, age, um).w);
export { hapkeW };

export const NODES = 9;
/** Tables for one component: cross-section per gram and single scattering at each exposure node and band. */
export interface Table { q: Float64Array; w: Float64Array }
export function table(mix: Mix, s: Soil, um: number[]): Table {
  const q = new Float64Array(NODES * um.length), w = new Float64Array(NODES * um.length);
  for (let a = 0; a < NODES; a++) um.forEach((x, i) => { const r = scatter(mix, s, (a / (NODES - 1)) ** 1.5, x); q[a * um.length + i] = r.q; w[a * um.length + i] = r.w; });
  return { q, w };
}
void el;
