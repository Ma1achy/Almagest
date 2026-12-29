// Minerals: exact formulas, and optical and mechanical numbers. Composition is always kept as mass shares of these,
// and elements are derived from the formulas, so every place adds up to 100 %.
//
// Formulas and atomic masses are exact. Absorption numbers are typed from memory of laboratory spectra (PRIOR):
// band positions are well known, strengths were set so that mixtures match the calibration targets in tests.

export const EL = ['H', 'C', 'N', 'O', 'Na', 'Mg', 'Al', 'Si', 'S', 'Cl', 'K', 'Ca', 'Ti', 'Fe', 'Ni', 'Th', 'U'] as const;
export type Element = typeof EL[number];
export const MASS: Record<Element, number> = { H: 1.008, C: 12.011, N: 14.007, O: 15.999, Na: 22.990, Mg: 24.305, Al: 26.982, Si: 28.085, S: 32.06, Cl: 35.45, K: 39.098, Ca: 40.078, Ti: 47.867, Fe: 55.845, Ni: 58.693, Th: 232.04, U: 238.03 };
export const Z: Record<Element, number> = { H: 1, C: 6, N: 7, O: 8, Na: 11, Mg: 12, Al: 13, Si: 14, S: 16, Cl: 17, K: 19, Ca: 20, Ti: 22, Fe: 26, Ni: 28, Th: 90, U: 92 };

/** Absorption coefficient in 1/cm: [centre um, half width um, strength] bands on a grey level, an edge [um, softness um, strength], a slope to the violet [strength at 0.35 um, e-fold um]. */
interface Optic { n: number; grey: number; band?: [number, number, number][]; edge?: [number, number, number][]; uv?: [number, number]; metal?: boolean }
export interface Mineral {
  formula: string; rho: number;            // g/cm3
  phase: string;                           // end members of one crystal share a phase and absorb together
  d: number;                               // grain size relative to its host soil's
  mohs: number; melt: number;              // hardness; melting point, K
  cf: number;                              // Christiansen feature, um (0: none)
  o: Optic;
}
const M = (formula: string, rho: number, phase: string, d: number, mohs: number, melt: number, cf: number, o: Optic): Mineral => ({ formula, rho, phase, d, mohs, melt, cf, o });
export const MINERALS = {
  // feldspars
  anorthite: M('Ca Al2 Si2 O8', 2.75, 'plagioclase', 1, 6.2, 1830, 8.05, { n: 1.58, grey: 3.5, uv: [55, 0.075], band: [[1.25, 0.14, 2.5]] }),
  albite: M('Na Al Si3 O8', 2.62, 'plagioclase', 1, 6.2, 1390, 7.75, { n: 1.53, grey: 3, uv: [45, 0.075] }),
  orthoclase: M('K Al Si3 O8', 2.56, 'plagioclase', 1, 6, 1420, 7.8, { n: 1.52, grey: 3, uv: [70, 0.08], band: [[0.86, 0.08, 1.5]] }),
  // pyroxenes and olivine: the iron member carries the bands
  enstatite: M('Mg Si O3', 3.2, 'orthopyroxene', 1, 5.5, 1830, 8.3, { n: 1.66, grey: 4, uv: [35, 0.07] }),
  ferrosilite: M('Fe Si O3', 3.95, 'orthopyroxene', 1, 5.5, 1410, 8.5, { n: 1.77, grey: 45, uv: [900, 0.085], band: [[0.925, 0.075, 330], [1.88, 0.23, 300], [1.2, 0.12, 25]] }),
  diopside: M('Ca Mg Si2 O6', 3.25, 'clinopyroxene', 1, 6, 1665, 8.35, { n: 1.68, grey: 5, uv: [50, 0.07] }),
  hedenbergite: M('Ca Fe Si2 O6', 3.6, 'clinopyroxene', 1, 6, 1240, 8.45, { n: 1.74, grey: 55, uv: [1000, 0.09], band: [[1.01, 0.095, 260], [2.22, 0.26, 200], [1.2, 0.13, 50]] }),
  forsterite: M('Mg2 Si O4', 3.27, 'olivine', 1, 7, 2160, 8.85, { n: 1.65, grey: 4, uv: [25, 0.06] }),
  fayalite: M('Fe2 Si O4', 4.39, 'olivine', 1, 6.7, 1490, 9.2, { n: 1.85, grey: 35, uv: [650, 0.075], band: [[1.06, 0.16, 190], [0.86, 0.09, 60], [1.26, 0.13, 100]] }),
  spinel: M('Mg Al2 O4', 3.6, 'spinel', 1, 8, 2400, 9.5, { n: 1.72, grey: 6, uv: [60, 0.08], band: [[2.0, 0.35, 160]] }),
  quartz: M('Si O2', 2.65, 'silica', 1, 7, 1980, 7.35, { n: 1.54, grey: 1.5, uv: [8, 0.07] }),
  // opaques
  ilmenite: M('Fe Ti O3', 4.72, 'ilmenite', 0.171, 5.5, 1640, 0, { n: 2.504, grey: 9000 }),
  magnetite: M('Fe3 O4', 5.18, 'magnetite', 0.4, 6, 1870, 0, { n: 2.42, grey: 9000 }),
  troilite: M('Fe S', 4.7, 'troilite', 0.5, 4, 1460, 0, { n: 2.0, grey: 8000, uv: [9000, 0.15] }),
  kamacite: M('Fe13 Ni', 7.87, 'metal', 1, 4, 1800, 0, { n: 0, grey: 0, metal: true }),
  graphite: M('C', 2.2, 'graphite', 0.12, 1.5, 3900, 0, { n: 2.15, grey: 30000 }),
  diamond: M('C', 3.51, 'diamond', 1, 10, 3900, 0, { n: 2.41, grey: 12, uv: [60, 0.1] }),
  carbide: M('Si C', 3.21, 'carbide', 1, 9.3, 3000, 10.2, { n: 2.63, grey: 180, uv: [420, 0.1], band: [[0.68, 0.12, 110]] }),
  // reduced sulphides
  oldhamite: M('Ca S', 2.59, 'sulphide', 0.7, 4, 2700, 0, { n: 2.1, grey: 60, uv: [900, 0.11] }),
  niningerite: M('Mg S', 2.68, 'sulphide', 0.7, 4, 2300, 0, { n: 2.1, grey: 90, uv: [900, 0.11] }),
  // iron oxides
  haematite: M('Fe2 O3', 5.26, 'haematite', 0.25, 6, 1840, 0, { n: 2.9, grey: 60, edge: [[0.565, 0.022, 26000]], band: [[0.86, 0.07, 1500], [0.65, 0.05, 700]] }),
  rust: M('Fe2 O3', 4.3, 'rust', 0.02, 3, 1800, 0, { n: 2.2, grey: 12, edge: [[0.545, 0.028, 2600]], uv: [5200, 0.07], band: [[0.86, 0.12, 150]] }),   // poorly crystalline, in grains far below a micron: coats everything
  // water-made
  nontronite: M('Fe2 Si4 O12 H2', 2.3, 'clay', 0.6, 1.8, 1300, 8.0, { n: 1.6, grey: 25, uv: [1500, 0.06], band: [[0.95, 0.12, 70], [0.65, 0.05, 25], [1.41, 0.03, 60], [1.91, 0.05, 160], [2.29, 0.03, 120]] }),
  saponite: M('Mg3 Si4 O12 H2', 2.3, 'clay', 0.6, 1.5, 1600, 8.1, { n: 1.54, grey: 14, uv: [120, 0.08], band: [[1.4, 0.03, 60], [1.91, 0.05, 160], [2.31, 0.03, 120]] }),
  serpentine: M('Mg3 Si2 O9 H4', 2.55, 'phyllosilicate', 0.6, 3, 1100, 8.6, { n: 1.56, grey: 25, uv: [160, 0.09], band: [[1.4, 0.03, 60], [2.32, 0.04, 120]] }),
  cronstedtite: M('Fe4 Si O9 H4', 3.5, 'phyllosilicate', 0.6, 3.5, 1000, 9.0, { n: 1.75, grey: 1400, uv: [1500, 0.09], band: [[0.72, 0.07, 420], [0.92, 0.1, 350], [1.13, 0.12, 300]] }),
  gypsum: M('Ca S O6 H4', 2.31, 'sulphate', 1, 2, 1730, 8.6, { n: 1.52, grey: 2, uv: [6, 0.06], band: [[1.45, 0.04, 35], [1.75, 0.04, 25], [1.94, 0.05, 90], [2.21, 0.05, 40]] }),
  kieserite: M('Mg S O5 H2', 2.57, 'sulphate', 1, 3.5, 1400, 8.5, { n: 1.55, grey: 3, uv: [8, 0.06], band: [[1.6, 0.12, 25], [2.1, 0.1, 80], [2.4, 0.05, 90]] }),
  epsomite: M('Mg S O11 H14', 1.68, 'sulphate', 1, 2.2, 1400, 8.7, { n: 1.45, grey: 1, uv: [4, 0.06], band: [[0.98, 0.04, 1.5], [1.21, 0.05, 6], [1.45, 0.08, 45], [1.95, 0.1, 130]] }),
  calcite: M('Ca C O3', 2.71, 'carbonate', 1, 3, 1610, 6.3, { n: 1.59, grey: 2, uv: [10, 0.07], band: [[2.34, 0.05, 30]] }),
  magnesite: M('Mg C O3', 3.0, 'carbonate', 1, 4, 1300, 6.3, { n: 1.6, grey: 3, uv: [12, 0.07], band: [[2.3, 0.05, 30]] }),
  natrite: M('Na2 C O3', 2.54, 'carbonate', 1, 1.5, 1124, 6.5, { n: 1.5, grey: 1.5, uv: [8, 0.07] }),
  halite: M('Na Cl', 2.17, 'halite', 1, 2.5, 1074, 0, { n: 1.54, grey: 1, uv: [6, 0.06], edge: [[0.0, 0.01, 0]], band: [[0.45, 0.05, 6]] }),   // band: colour centres made by radiation
  acidHydrate: M('H18 S O12', 1.4, 'acid', 1, 1.5, 220, 0, { n: 1.42, grey: 2, uv: [20, 0.09], band: [[1.02, 0.05, 2], [1.24, 0.06, 7], [1.5, 0.12, 50], [2.0, 0.14, 130]] }),
  // ices
  waterIce: M('H2 O', 0.92, 'waterIce', 1, 1.8, 273, 0, { n: 1.31, grey: 0.04, uv: [0.05, 0.05], band: [[0.9, 0.03, 0.07], [1.03, 0.04, 0.35], [1.25, 0.05, 1.3], [1.5, 0.1, 45], [2.02, 0.12, 90]] }),
  co2Ice: M('C O2', 1.56, 'co2Ice', 1, 2, 195, 0, { n: 1.41, grey: 0.05, uv: [0.1, 0.05], band: [[1.43, 0.01, 3], [2.01, 0.03, 12]] }),
  so2Ice: M('S O2', 1.9, 'so2Ice', 1, 2, 198, 0, { n: 1.43, grey: 0.3, uv: [900, 0.022], band: [[2.13, 0.02, 4]] }),
  ch4Ice: M('C H4', 0.5, 'ch4Ice', 1, 1, 91, 0, { n: 1.33, grey: 0.08, uv: [0.4, 0.06], band: [[0.89, 0.01, 0.6], [1.17, 0.03, 4], [1.38, 0.05, 12], [1.7, 0.08, 25], [2.3, 0.15, 60]] }),
  n2Ice: M('N2', 1.0, 'n2Ice', 1, 1, 63, 0, { n: 1.23, grey: 0.01 }),
  // sulphur and carbon chemistry
  sulphur: M('S', 2.07, 'sulphur', 1, 2, 388, 0, { n: 1.95, grey: 2.5, edge: [[0.427, 0.016, 9000]] }),
  redSulphur: M('S', 2.05, 'redSulphur', 0.6, 2, 388, 0, { n: 1.95, grey: 12, edge: [[0.518, 0.021, 9000]], uv: [500, 0.09] }),    // short chains, S3 and S4, trapped cold
  tar: M('C100 H75 N3 O20 S3', 1.35, 'tar', 0.1, 1.5, 700, 0, { n: 1.75, grey: 1200, uv: [36000, 0.13] }),               // insoluble organic matter of meteorites
  tholin: M('C10 H14 N4 O', 1.35, 'tholin', 0.35, 1.5, 700, 0, { n: 1.6, grey: 15, uv: [9500, 0.066] }),
  // carriers of the heat-producing metals, always traces
  thoria: M('Th O2', 10, 'silica', 1, 6, 3600, 0, { n: 2.1, grey: 10 }),
  urania: M('U O2', 10.9, 'silica', 1, 6, 3100, 0, { n: 2.2, grey: 10 }),
} satisfies Record<string, Mineral>;
export type Name = keyof typeof MINERALS;
export const NAMES = Object.keys(MINERALS) as Name[];
export type Mix = Partial<Record<Name, number>>;       // mass shares

export function parse(f: string): Partial<Record<Element, number>> {
  const o: Partial<Record<Element, number>> = {};
  for (const t of f.trim().split(/\s+/)) { const m = /^([A-Z][a-z]?)(\d*)$/.exec(t); if (!m || !(m[1]! in MASS)) throw new Error('bad formula ' + f); const e = m[1] as Element; o[e] = (o[e] ?? 0) + (m[2] ? +m[2] : 1); }
  return o;
}
/** Grams of each element in one gram of the mineral. */
export const CONTENT = Object.fromEntries(NAMES.map(k => {
  const f = parse(MINERALS[k].formula), a = new Float64Array(EL.length); let s = 0;
  EL.forEach((e, i) => { a[i] = (f[e] ?? 0) * MASS[e]; s += a[i]!; }); for (let i = 0; i < a.length; i++) a[i]! /= s;
  return [k, a];
})) as Record<Name, Float64Array>;
export const total = (m: Mix) => { let s = 0; for (const k in m) s += m[k as Name]!; return s; };
export function normal(m: Mix): Mix { const s = total(m), o: Mix = {}; for (const k in m) { const v = m[k as Name]! / s; if (v > 0) o[k as Name] = v; } return o; }
/** a parts of x and b parts of y, by mass. */
export function blend(...parts: [Mix, number][]): Mix { const o: Mix = {}; for (const [m, q] of parts) { const s = total(m); for (const k in m) o[k as Name] = (o[k as Name] ?? 0) + q * m[k as Name]! / s; } return normal(o); }
export function elements(m: Mix, out = new Float64Array(EL.length)): Float64Array { out.fill(0); const s = total(m); for (const k in m) { const c = CONTENT[k as Name], q = m[k as Name]! / s; for (let i = 0; i < EL.length; i++) out[i]! += q * c[i]!; } return out; }
export const el = (m: Mix, e: Element) => elements(m)[EL.indexOf(e)]!;

// ---- what other jobs read from the same numbers
/** Resistance to wear, 1 for basalt: volume mean of hardness to the power 2.5 (OURS; hardness itself is PRIOR). */
export function strength(m: Mix): number { let v = 0, s = 0; for (const k in m) { const q = m[k as Name]! / MINERALS[k as Name].rho; v += q; s += q * MINERALS[k as Name].mohs ** 2.5; } return s / v / 97; }
/** Position of the Christiansen feature, um: mean of the silicates by volume. 0 where there are none. */
export function christiansen(m: Mix): number { let v = 0, s = 0; for (const k in m) { const q = MINERALS[k as Name]; if (!q.cf) continue; const w = m[k as Name]! / q.rho; v += w; s += w * q.cf; } return v > 0 ? s / v : 0; }
/** Mean density of solid material, g/cm3. */
export function density(m: Mix): number { let v = 0; for (const k in m) v += m[k as Name]! / MINERALS[k as Name].rho; return total(m) / v; }
