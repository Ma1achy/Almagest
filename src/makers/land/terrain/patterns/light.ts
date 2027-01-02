import { VISIBLE, SPECTRA, sample as lib } from '../../surfaces/materials.ts';
import { Air, type AirKind } from '../../../../core/physics/light/ball/air';
import { AIR } from '../../surfaces/air.ts';
import { MIXTURES, type Mixture } from '../../../../core/physics/matter/substances/tables/mixtures';
import { mineralSent, type Mineral } from '../../../../core/physics/matter/substances/tables/minerals/light';
import { EYE_WEIGHTS, VISIBLE_BANDS, blend, toRgb, type RGB } from '../history/minerals.ts';
import { sat } from './lib.ts';
import type { Film } from './tiles.ts';

export { blend, toRgb, type Mineral, type RGB };
export const mixed = (name: Mixture): RGB => blend(MIXTURES[name].of);
const NB = VISIBLE_BANDS, M = EYE_WEIGHTS;
export const spectrum = (n: keyof typeof SPECTRA): RGB => toRgb(um => lib(SPECTRA[n], um));
export function coat(n: Mineral): Film {
  const of = blend({ [n]: 1 });
  return { of, loss: toRgb(um => mineralSent(n, um)).map(v => -Math.log(v)) };
}
// source: Angstrom 1925, wet darkening R / (n^2 (1 - R) + R)
export const wetter = (r: number) => r / (1.777 * (1 - r) + r);

// source: Pope and Fry 1997 (PRIOR) pure-water absorption 1/m, Morel (PRIOR) scattering
const WA: [number, number][] = [[0.40, 0.0066], [0.43, 0.0050], [0.46, 0.0098], [0.49, 0.0150], [0.52, 0.0409], [0.55, 0.0565], [0.58, 0.0896], [0.61, 0.2644], [0.645, 0.325], [0.69, 0.516], [0.73, 1.8]];
const wa = (um: number) => { let i = 0; while (i < WA.length - 2 && um > WA[i + 1]![0]) i++; const [a, b] = [WA[i]!, WA[i + 1]!]; return b[1] * sat((um - a[0]) / (b[0] - a[0])) + a[1] * (1 - sat((um - a[0]) / (b[0] - a[0]))); };
export interface Water {    milk: number;   fine: number;    tea: number;   rough: number }
export const LENGTH_SAMPLES = 64, WMAX = 60;
export function waterTable(w: Water): { T: Float64Array; S: Float64Array } {
  const T = new Float64Array(LENGTH_SAMPLES * 3), S = new Float64Array(LENGTH_SAMPLES * 3); for (let i = 0; i < LENGTH_SAMPLES; i++) { const L = WMAX * (i / (LENGTH_SAMPLES - 1)) ** 2, k = (um: number) => wa(um) + w.tea * Math.exp(-15 * (um - 0.44)), b = (um: number) => 0.0005 * (0.55 / um) ** 4.3 + w.milk * (0.55 / um) ** w.fine; const t = toRgb(um => Math.exp(-(k(um) + b(um)) * L)), s = toRgb(um => b(um) / (k(um) + b(um)) * 0.5 * (1 - Math.exp(-2 * (k(um) + b(um)) * L))); for (let j = 0; j < 3; j++) { T[i * 3 + j] = t[j]!; S[i * 3 + j] = s[j]!; } } return { T, S };
}
export const lengthIndex = (L: number) => Math.sqrt(Math.min(L, WMAX) / WMAX) * (LENGTH_SAMPLES - 1.001);

export const ELEVATION_SAMPLES = 40, AZIMUTH_SAMPLES = 40;
export interface Sun { dir: [number, number, number]; light: RGB; size: number }
export interface Sky {   sun: RGB; sunDir: [number, number, number];   suns: Sun[];   more: Sky[];   amb: RGB; dome: Float64Array;    beta: RGB; hazeH: number; stars: boolean; size: number }
export interface SkyKind { kind: 'air' | 'none' | 'glow'; air?: Partial<AirKind> & { base?: string };   top?: RGB; low?: RGB; beam?: number; beta?: RGB; hazeH?: number;   star?: (um: number) => number; size?: number;   fill?: RGB;    suns?: { el: number; az: number; power: number; star?: (um: number) => number; size?: number }[] }
export function sky(k: SkyKind, el: number, az: number, R: number): Sky { const S = skyOf(k, el, az, R); for (const u of k.suns ?? []) { const { suns, ...one } = k; void suns; const Z = skyOf({ ...one, ...(u.star ? { star: u.star } : {}), size: u.size ?? k.size ?? 0.0047 }, u.el, u.az, R), p = u.power; Z.sun = Z.sun.map(v => v * p) as RGB; Z.amb = Z.amb.map(v => v * p) as RGB; for (let i = 0; i < Z.dome.length; i++) Z.dome[i]! *= p; S.more.push(Z); S.suns.push({ dir: Z.sunDir, light: Z.sun, size: Z.size }); for (let i = 0; i < 3; i++) S.amb[i]! += Z.amb[i]!; } return S; }
function skyOf(k: SkyKind, el: number, az: number, R: number): Sky {
  const e = el * Math.PI / 180, a = az * Math.PI / 180, sunDir: [number, number, number] = [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)], ms = Math.sin(e), dome = new Float64Array(ELEVATION_SAMPLES * AZIMUTH_SAMPLES * 3), st = k.star ?? (() => 1), out: Sky = { sun: [1, 1, 1], suns: [], more: [], sunDir, amb: [0, 0, 0], dome, beta: k.beta ?? [0, 0, 0], hazeH: k.hazeH ?? 8000, stars: k.kind === 'none', size: k.size ?? 0.0047 };
  const put = (v: Float64Array): RGB => { const o: RGB = [0, 0, 0]; for (let j = 0; j < 3; j++) for (let i = 0; i < NB; i++) o[j]! += M[j * NB + i]! * v[i]! * st(VISIBLE[i]!); return o; };
  if (k.kind === 'air') {
    const A = new Air({ ...AIR[k.air?.base ?? 'earth']!, ...k.air } as AirKind, R, VISIBLE.slice()), v = new Float64Array(NB); A.sun(R + 2, ms, v); out.sun = put(v); A.skyE(ms, v); out.amb = put(v);
    for (let i = 0; i < ELEVATION_SAMPLES; i++) for (let j = 0; j < AZIMUTH_SAMPLES; j++) { A.sky(ms, (i / (ELEVATION_SAMPLES - 1)) ** 2, Math.cos(Math.PI * j / (AZIMUTH_SAMPLES - 1)), v); const c = put(v); for (let q = 0; q < 3; q++) dome[(i * AZIMUTH_SAMPLES + j) * 3 + q] = Math.max(0, c[q]!); }
    for (let l = 0; l < NB; l++) v[l] = A.br[l]! + A.bm[l]!; out.beta = [0, 1, 2].map(j => { let s = 0; for (let i = 0; i < NB; i++) s += M[j * NB + i]! * v[i]!; return s; }) as RGB; out.hazeH = A.k.hm * 2;
  } else if (k.kind === 'glow') { const b = k.beam ?? 0; out.sun = k.low!.map(v => v * b * 3) as RGB; for (let i = 0; i < ELEVATION_SAMPLES; i++) for (let j = 0; j < AZIMUTH_SAMPLES; j++) { const z = (i / (ELEVATION_SAMPLES - 1)) ** 2, g = 1 + 0.9 * Math.exp(-((Math.PI * j / (AZIMUTH_SAMPLES - 1)) ** 2 + (Math.asin(z) - e) ** 2) * 3); for (let q = 0; q < 3; q++) dome[(i * AZIMUTH_SAMPLES + j) * 3 + q] = (k.low![q]! + (k.top![q]! - k.low![q]!) * Math.sqrt(z)) * g; } out.amb = k.top!.map((v, q) => (v * 0.7 + k.low![q]! * 0.3) * Math.PI) as RGB; }
  else { out.sun = toRgb(st); out.amb = k.fill ?? [0.004, 0.004, 0.005]; }
  out.suns.push({ dir: sunDir, light: out.sun, size: out.size }); return out;
}
const ADD = new Float64Array(3);
export function skyAt(s: Sky, x: number, y: number, z: number, o: Float64Array): void { domeAt(s, x, y, z, o); for (const m of s.more) { domeAt(m, x, y, z, ADD); for (let q = 0; q < 3; q++) o[q]! += ADD[q]!; } }
function domeAt(s: Sky, x: number, y: number, z: number, o: Float64Array): void {
  if (s.stars) { o[0] = o[1] = o[2] = 0; return; } const h = Math.hypot(x, y) || 1e-9, l = Math.hypot(s.sunDir[0], s.sunDir[1]) || 1e-9, c = Math.max(-1, Math.min(1, (x * s.sunDir[0] + y * s.sunDir[1]) / (h * l))), u = Math.sqrt(sat(z)) * (ELEVATION_SAMPLES - 1.001), v = Math.acos(c) / Math.PI * (AZIMUTH_SAMPLES - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, D = s.dome, p = (i * AZIMUTH_SAMPLES + j) * 3; for (let q = 0; q < 3; q++) o[q] = (D[p + q]! * (1 - b) + D[p + 3 + q]! * b) * (1 - a) + (D[p + AZIMUTH_SAMPLES * 3 + q]! * (1 - b) + D[p + AZIMUTH_SAMPLES * 3 + 3 + q]! * b) * a;
}
