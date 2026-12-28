// Three parts: spheroid, disc (stars over 100 Myr) and young disc. A disc is an
// exponential, a spheroid a de Vaucouleurs profile, each as Gaussians (Hogg & Lang
// 2013 give the idea; fitted here, 2 % between 0.2 (0.1) and 4 half-light radii).
import * as det from '../../core/math/det';
import type { Galaxy } from './galaxy';
import { BAND_NAMES, BAND_COUNT, REDDENING as RED, type Band } from './starlight';

export const EXPONENTIAL = [[0.0680, 0.2647], [0.3700, 0.6246], [0.4609, 1.1217], [0.1011, 1.8256]] as const;
export const VAUCOULEURS = [[0.0385, 0.0491], [0.0795, 0.1262], [0.1535, 0.2905], [0.2204, 0.6327], [0.2545, 1.3504], [0.2536, 3.3807]] as const;

export interface SpritePart {   light: Float64Array; /** Half-light radius along the long axis, kpc. */ half: number;   axis: number; round: boolean }
export interface Sprite { parts: [SpritePart, SpritePart, SpritePart] }

export function sprite(g: Galaxy, cosTilt: number): Sprite {
  const ball = new Float64Array(BAND_COUNT), disc = new Float64Array(BAND_COUNT), young = new Float64Array(BAND_COUNT), L = g.byAge;
  for (let q = 0; q < BAND_COUNT; q++) {
    const first = L[q]!, second = L[BAND_COUNT + q]!, rest = second + L[2 * BAND_COUNT + q]! + L[3 * BAND_COUNT + q]!, seen = g.seen[BAND_NAMES[q]!];
    const buried = Math.min(seen, first * det.exp(-0.4 * Math.LN10 * g.birthAv * RED[q]!)), open = rest > 0 ? (seen - buried) / rest : 0;
    const old = L[3 * BAND_COUNT + q]! * g.bulge;
    ball[q] = old * open; young[q] = buried + second * open; disc[q] = (rest - second - old) * open;
  }
  const flat = Math.sqrt(cosTilt * cosTilt + (1 - cosTilt * cosTilt) * det.whole(1.2 * g.thickness, 2)), s = g.spheroidAxis;
  return { parts: [
    { light: ball, half: g.bulgeRadius, axis: g.bulge > 0.5 ? Math.sqrt(s * s + (1 - s * s) * cosTilt * cosTilt) : 0.85, round: true },
    { light: disc, half: 1.678 * g.discScale, axis: flat, round: false },
    { light: young, half: 1.678 * 1.1 * g.discScale, axis: flat, round: false },
  ] };
}

/** Light of one band per kpc^2 at (x along the long axis, y), seen with a round blur of width `blur` (sigma, kpc). */
export function spriteLight(s: Sprite, band: Band, x: number, y: number, blur = 0) {
  const q = BAND_NAMES.indexOf(band);
  let sum = 0;
  for (const p of s.parts) for (const [share, width] of p.round ? VAUCOULEURS : EXPONENTIAL) {
    const a = det.whole(width * p.half, 2) + blur * blur, b = det.whole(width * p.half * p.axis, 2) + blur * blur;
    sum += p.light[q]! * share / (2 * Math.PI * Math.sqrt(a * b)) * det.exp(-0.5 * (x * x / a + y * y / b));
  }
  return sum;
}

export const SPRITE_FLOATS = 16;
export function packSprite(s: Sprite, bands: readonly [Band, Band, Band], out: Float32Array, at = 0) {
  const k = bands.map(b => BAND_NAMES.indexOf(b));
  s.parts.forEach((p, i) => { const o = at + 5 * i; out[o] = p.half; out[o + 1] = p.axis; for (let c = 0; c < 3; c++) out[o + 2 + c] = p.light[k[c]!]!; });
  out[at + 15] = 0;
}
