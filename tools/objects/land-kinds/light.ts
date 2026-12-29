// Colour from spectra, light through water, and the light of the sky. Everything is worked out in ten visible bands and kept as linear RGB tables.
import { VISIBLE, SPECTRA, sample as lib } from '../planet-surfaces/materials.ts';
import { Air, AIR, type AirKind } from '../planet-surfaces/air.ts';
import { sat } from './lib.ts';
import { type Mineral, type RGB, MINERAL, NB, M, at7, toRgb } from '../../../src/photometric/body/land/history/minerals.ts';
export { type Mineral, type RGB, MINERAL, blend, toRgb } from '../../../src/photometric/body/land/history/minerals.ts';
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
export interface Sky { sun: RGB; sunDir: [number, number, number]; /** light of the whole sky on level ground */ amb: RGB; dome: Float64Array; /** haze, 1/m at the ground */ beta: RGB; hazeH: number; stars: boolean; size: number }
export interface SkyKind { kind: 'air' | 'none' | 'glow'; air?: Partial<AirKind> & { base?: string }; /** glow: light from cloud all over the sky: zenith and horizon colours, share of light that still comes as a beam */ top?: RGB; low?: RGB; beam?: number; beta?: RGB; hazeH?: number; /** starlight here over Earth's; only its colour matters, exposure follows */ star?: (um: number) => number; size?: number; /** light from a planet overhead */ fill?: RGB }
export function sky(k: SkyKind, el: number, az: number, R: number): Sky {
  const e = el * Math.PI / 180, a = az * Math.PI / 180, sunDir: [number, number, number] = [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)], ms = Math.sin(e), dome = new Float64Array(SE * SA * 3), st = k.star ?? (() => 1), out: Sky = { sun: [1, 1, 1], sunDir, amb: [0, 0, 0], dome, beta: k.beta ?? [0, 0, 0], hazeH: k.hazeH ?? 8000, stars: k.kind === 'none', size: k.size ?? 0.0047 };
  const put = (v: Float64Array): RGB => { const o: RGB = [0, 0, 0]; for (let j = 0; j < 3; j++) for (let i = 0; i < NB; i++) o[j]! += M[j * NB + i]! * v[i]! * st(VISIBLE[i]!); return o; };
  if (k.kind === 'air') {
    const A = new Air({ ...AIR[k.air?.base ?? 'earth']!, ...k.air } as AirKind, R, VISIBLE.slice()), v = new Float64Array(NB); A.sun(R + 2, ms, v); out.sun = put(v); A.skyE(ms, v); out.amb = put(v);
    for (let i = 0; i < SE; i++) for (let j = 0; j < SA; j++) { A.sky(ms, (i / (SE - 1)) ** 2, Math.cos(Math.PI * j / (SA - 1)), v); const c = put(v); for (let q = 0; q < 3; q++) dome[(i * SA + j) * 3 + q] = Math.max(0, c[q]!); }
    for (let l = 0; l < NB; l++) v[l] = A.br[l]! + A.bm[l]!; out.beta = [0, 1, 2].map(j => { let s = 0; for (let i = 0; i < NB; i++) s += M[j * NB + i]! * v[i]!; return s; }) as RGB; out.hazeH = A.k.hm * 2;
  } else if (k.kind === 'glow') { const b = k.beam ?? 0; out.sun = k.low!.map(v => v * b * 3) as RGB; for (let i = 0; i < SE; i++) for (let j = 0; j < SA; j++) { const z = (i / (SE - 1)) ** 2, g = 1 + 0.9 * Math.exp(-((Math.PI * j / (SA - 1)) ** 2 + (Math.asin(z) - e) ** 2) * 3); for (let q = 0; q < 3; q++) dome[(i * SA + j) * 3 + q] = (k.low![q]! + (k.top![q]! - k.low![q]!) * Math.sqrt(z)) * g; } out.amb = k.top!.map((v, q) => (v * 0.7 + k.low![q]! * 0.3) * Math.PI) as RGB; }
  else { out.sun = toRgb(st); out.amb = k.fill ?? [0.004, 0.004, 0.005]; }
  return out;
}
export function skyAt(s: Sky, x: number, y: number, z: number, o: Float64Array): void {
  if (s.stars) { o[0] = o[1] = o[2] = 0; return; } const h = Math.hypot(x, y) || 1e-9, l = Math.hypot(s.sunDir[0], s.sunDir[1]) || 1e-9, c = Math.max(-1, Math.min(1, (x * s.sunDir[0] + y * s.sunDir[1]) / (h * l))), u = Math.sqrt(sat(z)) * (SE - 1.001), v = Math.acos(c) / Math.PI * (SA - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, D = s.dome, p = (i * SA + j) * 3; for (let q = 0; q < 3; q++) o[q] = (D[p + q]! * (1 - b) + D[p + 3 + q]! * b) * (1 - a) + (D[p + SA * 3 + q]! * (1 - b) + D[p + SA * 3 + 3 + q]! * b) * a;
}
