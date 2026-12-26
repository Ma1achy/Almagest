// Colour from spectra, light through water, and the light of the sky. Everything is worked out in ten visible bands and kept as linear RGB tables.
import { VISIBLE, eye, SPECTRA, sample as lib } from '../planet-surfaces/materials.ts';
import { Air, AIR, type AirKind } from '../planet-surfaces/air.ts';
import { sat } from './lib.ts';
export type RGB = [number, number, number];
const NB = VISIBLE.length, M = eye(() => 1);
export const toRgb = (f: (um: number) => number): RGB => { const o: RGB = [0, 0, 0]; for (let j = 0; j < 3; j++) for (let i = 0; i < NB; i++) o[j]! += M[j * NB + i]! * f(VISIBLE[i]!); return o.map(v => Math.max(v, 0.0005)) as RGB; };
const at7 = (t: readonly number[], um: number) => { const x = Math.min(5.999, Math.max(0, (um - 0.4) / 0.05)), i = x | 0; return t[i]! + (t[i + 1]! - t[i]!) * (x - i); };
/** Reflectance of a clean surface of medium grains, 400 to 700 nm in steps of 50. Typed from memory of library spectra (PRIOR); names follow planet-elements/minerals.ts where it has them. */
export const MINERAL = {
  quartz: [0.40, 0.42, 0.43, 0.44, 0.45, 0.45, 0.46], orthoclase: [0.36, 0.42, 0.47, 0.52, 0.58, 0.60, 0.61], albite: [0.56, 0.60, 0.62, 0.64, 0.65, 0.65, 0.66], biotite: [0.035, 0.037, 0.040, 0.044, 0.048, 0.050, 0.052], muscovite: [0.42, 0.48, 0.52, 0.55, 0.56, 0.56, 0.56],
  augite: [0.055, 0.060, 0.070, 0.080, 0.078, 0.072, 0.072], forsterite: [0.16, 0.20, 0.27, 0.34, 0.31, 0.27, 0.26], magnetite: [0.04, 0.04, 0.042, 0.042, 0.043, 0.044, 0.045], volcanicGlass: [0.030, 0.031, 0.032, 0.033, 0.034, 0.034, 0.035],
  haematite: [0.030, 0.032, 0.038, 0.060, 0.155, 0.215, 0.240], goethite: [0.040, 0.055, 0.100, 0.200, 0.300, 0.330, 0.370], clay: [0.42, 0.50, 0.56, 0.61, 0.64, 0.66, 0.67], illite: [0.20, 0.25, 0.30, 0.35, 0.385, 0.40, 0.41], chlorite: [0.10, 0.13, 0.165, 0.185, 0.175, 0.165, 0.165],
  calcite: [0.68, 0.74, 0.78, 0.80, 0.82, 0.83, 0.83], dolomite: [0.55, 0.60, 0.64, 0.67, 0.69, 0.70, 0.70], chalk: [0.76, 0.81, 0.84, 0.86, 0.875, 0.88, 0.885], halite: [0.72, 0.76, 0.78, 0.80, 0.81, 0.81, 0.81], gypsum: [0.80, 0.83, 0.85, 0.86, 0.865, 0.87, 0.87], graphite: [0.05, 0.05, 0.051, 0.052, 0.053, 0.054, 0.055],
  opal: [0.62, 0.68, 0.72, 0.745, 0.76, 0.77, 0.775], sulphur: [0.075, 0.13, 0.52, 0.74, 0.80, 0.82, 0.83], pyrite: [0.05, 0.055, 0.065, 0.075, 0.08, 0.085, 0.09], humus: [0.018, 0.021, 0.025, 0.031, 0.040, 0.050, 0.062], manganese: [0.030, 0.031, 0.032, 0.034, 0.037, 0.040, 0.043],
  snow: [0.965, 0.975, 0.975, 0.97, 0.96, 0.945, 0.92], ice: [0.55, 0.62, 0.62, 0.57, 0.47, 0.40, 0.32], tholin: [0.03, 0.05, 0.10, 0.20, 0.32, 0.41, 0.47], redSulphur: [0.03, 0.04, 0.08, 0.24, 0.50, 0.58, 0.60], so2Ice: [0.60, 0.78, 0.84, 0.86, 0.87, 0.87, 0.87], n2Ice: [0.80, 0.86, 0.89, 0.91, 0.92, 0.92, 0.92],
  // living mats: reflectance shaped by what each pigment takes out. Carotenoid 450-510; chlorophyll 430 and 675; phycocyanin 620; bacteriochlorophyll 740 lies outside.
  matYellow: [0.10, 0.12, 0.24, 0.42, 0.50, 0.50, 0.49], matOrange: [0.050, 0.055, 0.085, 0.180, 0.335, 0.37, 0.35], matRust: [0.035, 0.040, 0.055, 0.085, 0.155, 0.185, 0.18], matBrown: [0.030, 0.034, 0.044, 0.060, 0.082, 0.092, 0.095], matGreen: [0.030, 0.036, 0.060, 0.105, 0.080, 0.060, 0.072],
  moss: [0.018, 0.022, 0.032, 0.072, 0.056, 0.040, 0.10], sphagnumRed: [0.030, 0.034, 0.040, 0.058, 0.120, 0.14, 0.18], dryGrass: [0.07, 0.10, 0.145, 0.20, 0.25, 0.28, 0.31], grass: [0.024, 0.030, 0.042, 0.088, 0.062, 0.045, 0.13], lichenGrey: [0.17, 0.21, 0.26, 0.31, 0.32, 0.31, 0.33], lichenOrange: [0.035, 0.045, 0.10, 0.26, 0.45, 0.48, 0.50], lichenBlack: [0.03, 0.032, 0.036, 0.040, 0.043, 0.046, 0.055], lichenGreen: [0.10, 0.17, 0.30, 0.37, 0.36, 0.32, 0.33],
  wood: [0.22, 0.26, 0.30, 0.34, 0.37, 0.39, 0.41],
} as const;
export type Mineral = keyof typeof MINERAL;
const ks = (r: number) => (1 - r) ** 2 / (2 * r), unks = (k: number) => 1 + k - Math.sqrt(k * k + 2 * k);
/** Colour of a mixture of fine grains (Kubelka-Munk, absorption adds by share). size: grain width over that of the library sample; large grains drink more light (absorption as its square root, a usual rule). */
export const blend = (m: Partial<Record<Mineral, number>>, size = 1): RGB => { const k = Object.entries(m) as [Mineral, number][], sum = k.reduce((a, b) => a + b[1], 0); return toRgb(um => unks(k.reduce((a, [n, w]) => a + w / sum * ks(at7(MINERAL[n], um)), 0) * Math.sqrt(size))); };
/** A library spectrum of planet-surfaces. */
export const spectrum = (n: keyof typeof SPECTRA): RGB => toRgb(um => lib(SPECTRA[n], um));
/** Absorption by a thin coat of iron oxide or other pigment, per unit amount: a surface of colour c under a coat t shows c exp(-t k). */
export const coat = (n: Mineral): RGB => toRgb(um => at7(MINERAL[n], um)).map(v => -Math.log(v)) as RGB;
/** Wet ground: light is caught under the film of water (Angstrom 1925): R / (n2 (1 - R) + R). */
export const wetter = (r: number) => r / (1.777 * (1 - r) + r);

// ---- water. Pure-water absorption, 1/m (Pope and Fry 1997, PRIOR) and Rayleigh-like scattering (Morel, PRIOR)
const WA: [number, number][] = [[0.40, 0.0066], [0.43, 0.0050], [0.46, 0.0098], [0.49, 0.0150], [0.52, 0.0409], [0.55, 0.0565], [0.58, 0.0896], [0.61, 0.2644], [0.645, 0.325], [0.69, 0.516], [0.73, 1.8]];
const wa = (um: number) => { let i = 0; while (i < WA.length - 2 && um > WA[i + 1]![0]) i++; const [a, b] = [WA[i]!, WA[i + 1]!]; return b[1] * sat((um - a[0]) / (b[0] - a[0])) + a[1] * (1 - sat((um - a[0]) / (b[0] - a[0]))); };
export interface Water { /** fine silica or rock flour: back-scatter, 1/m, at 0.55 um */ milk: number; /** slope of that scattering: 4 finest, 0 coarse */ fine: number; /** dissolved brown matter, 1/m at 0.44 um */ tea: number; /** how rough the face is */ rough: number }
export const WL = 64, WMAX = 60;
/** Tables against path length: what is left of white light (T), and what the water itself sends back per unit light from above (S). */
export function waterTable(w: Water): { T: Float64Array; S: Float64Array } {
  const T = new Float64Array(WL * 3), S = new Float64Array(WL * 3); for (let i = 0; i < WL; i++) { const L = WMAX * (i / (WL - 1)) ** 2, k = (um: number) => wa(um) + w.tea * Math.exp(-15 * (um - 0.44)), b = (um: number) => 0.0005 * (0.55 / um) ** 4.3 + w.milk * (0.55 / um) ** w.fine; const t = toRgb(um => Math.exp(-(k(um) + b(um)) * L)), s = toRgb(um => b(um) / (k(um) + b(um)) * 0.5 * (1 - Math.exp(-2 * (k(um) + b(um)) * L))); for (let j = 0; j < 3; j++) { T[i * 3 + j] = t[j]!; S[i * 3 + j] = s[j]!; } } return { T, S };
}
export const wx = (L: number) => Math.sqrt(Math.min(L, WMAX) / WMAX) * (WL - 1.001);

// ---- sky
export const SE = 40, SA = 40;
export interface Sun { dir: [number, number, number]; light: RGB; size: number }
export interface Sky { /** first sun, for metering */ sun: RGB; sunDir: [number, number, number]; /** every sun; the picture never asks which is first */ suns: Sun[]; /** skies lit by the other suns, added to this one */ more: Sky[]; /** light of the whole sky on level ground */ amb: RGB; dome: Float64Array; /** haze, 1/m at the ground */ beta: RGB; hazeH: number; stars: boolean; size: number }
export interface SkyKind { kind: 'air' | 'none' | 'glow'; air?: Partial<AirKind> & { base?: string }; /** glow: light from cloud all over the sky: zenith and horizon colours, share of light that still comes as a beam */ top?: RGB; low?: RGB; beam?: number; beta?: RGB; hazeH?: number; /** starlight here over Earth's; only its colour matters, exposure follows */ star?: (um: number) => number; size?: number; /** light from a planet overhead */ fill?: RGB; /** further suns: degrees, light over the first one's, spectrum over our Sun's */ suns?: { el: number; az: number; power: number; star?: (um: number) => number; size?: number }[] }
/** The sky under all its suns: the light of each is worked out alone and added. */
export function sky(k: SkyKind, el: number, az: number, R: number): Sky { const S = skyOf(k, el, az, R); for (const u of k.suns ?? []) { const { suns, ...one } = k; void suns; const Z = skyOf({ ...one, ...(u.star ? { star: u.star } : {}), size: u.size ?? k.size ?? 0.0047 }, u.el, u.az, R), p = u.power; Z.sun = Z.sun.map(v => v * p) as RGB; Z.amb = Z.amb.map(v => v * p) as RGB; for (let i = 0; i < Z.dome.length; i++) Z.dome[i]! *= p; S.more.push(Z); S.suns.push({ dir: Z.sunDir, light: Z.sun, size: Z.size }); for (let i = 0; i < 3; i++) S.amb[i]! += Z.amb[i]!; } return S; }
function skyOf(k: SkyKind, el: number, az: number, R: number): Sky {
  const e = el * Math.PI / 180, a = az * Math.PI / 180, sunDir: [number, number, number] = [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)], ms = Math.sin(e), dome = new Float64Array(SE * SA * 3), st = k.star ?? (() => 1), out: Sky = { sun: [1, 1, 1], suns: [], more: [], sunDir, amb: [0, 0, 0], dome, beta: k.beta ?? [0, 0, 0], hazeH: k.hazeH ?? 8000, stars: k.kind === 'none', size: k.size ?? 0.0047 };
  const put = (v: Float64Array): RGB => { const o: RGB = [0, 0, 0]; for (let j = 0; j < 3; j++) for (let i = 0; i < NB; i++) o[j]! += M[j * NB + i]! * v[i]! * st(VISIBLE[i]!); return o; };
  if (k.kind === 'air') {
    const A = new Air({ ...AIR[k.air?.base ?? 'earth']!, ...k.air } as AirKind, R, VISIBLE.slice()), v = new Float64Array(NB); A.sun(R + 2, ms, v); out.sun = put(v); A.skyE(ms, v); out.amb = put(v);
    for (let i = 0; i < SE; i++) for (let j = 0; j < SA; j++) { A.sky(ms, (i / (SE - 1)) ** 2, Math.cos(Math.PI * j / (SA - 1)), v); const c = put(v); for (let q = 0; q < 3; q++) dome[(i * SA + j) * 3 + q] = Math.max(0, c[q]!); }
    for (let l = 0; l < NB; l++) v[l] = A.br[l]! + A.bm[l]!; out.beta = [0, 1, 2].map(j => { let s = 0; for (let i = 0; i < NB; i++) s += M[j * NB + i]! * v[i]!; return s; }) as RGB; out.hazeH = A.k.hm * 2;
  } else if (k.kind === 'glow') { const b = k.beam ?? 0; out.sun = k.low!.map(v => v * b * 3) as RGB; for (let i = 0; i < SE; i++) for (let j = 0; j < SA; j++) { const z = (i / (SE - 1)) ** 2, g = 1 + 0.9 * Math.exp(-((Math.PI * j / (SA - 1)) ** 2 + (Math.asin(z) - e) ** 2) * 3); for (let q = 0; q < 3; q++) dome[(i * SA + j) * 3 + q] = (k.low![q]! + (k.top![q]! - k.low![q]!) * Math.sqrt(z)) * g; } out.amb = k.top!.map((v, q) => (v * 0.7 + k.low![q]! * 0.3) * Math.PI) as RGB; }
  else { out.sun = toRgb(st); out.amb = k.fill ?? [0.004, 0.004, 0.005]; }
  out.suns.push({ dir: sunDir, light: out.sun, size: out.size }); return out;
}
const ADD = new Float64Array(3);
export function skyAt(s: Sky, x: number, y: number, z: number, o: Float64Array): void { domeAt(s, x, y, z, o); for (const m of s.more) { domeAt(m, x, y, z, ADD); for (let q = 0; q < 3; q++) o[q]! += ADD[q]!; } }
function domeAt(s: Sky, x: number, y: number, z: number, o: Float64Array): void {
  if (s.stars) { o[0] = o[1] = o[2] = 0; return; } const h = Math.hypot(x, y) || 1e-9, l = Math.hypot(s.sunDir[0], s.sunDir[1]) || 1e-9, c = Math.max(-1, Math.min(1, (x * s.sunDir[0] + y * s.sunDir[1]) / (h * l))), u = Math.sqrt(sat(z)) * (SE - 1.001), v = Math.acos(c) / Math.PI * (SA - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, D = s.dome, p = (i * SA + j) * 3; for (let q = 0; q < 3; q++) o[q] = (D[p + q]! * (1 - b) + D[p + 3 + q]! * b) * (1 - a) + (D[p + SA * 3 + q]! * (1 - b) + D[p + SA * 3 + 3 + q]! * b) * a;
}
