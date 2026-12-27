// The old maker's own text (cloud/living-places adea8756b, photoreal/tools/objects/living-ground/light.ts): only where it imports from is changed. Do not edit; ask it from outside.
// Colour of a leaf from what is in it. Two streams of light in a slab (Kubelka and Munk) with pigments; then three colours as the eye would weigh them under a star.
// Pigment curves are smooth fits from memory of the PROSPECT tables (PRIOR): peaks and rough strengths, not the tables themselves.
import { type V3, sat } from '../growth/kit';
export interface Pigment { /** micrograms per square centimetre */ chl: number; car: number; ant: number; /** 0..1 dead brown matter */ brown: number; /** scattering of one leaf; thick leaves let less through */ body?: number; /** pigment of dark plants under red stars, 0..1 */ dusk?: number }
const G = (l: number, m: number, s: number) => Math.exp(-0.5 * ((l - m) / s) ** 2);
export function absorb(p: Pigment, l: number): number {
  const chl = 0.055 * G(l, 432, 30) + 0.034 * G(l, 478, 20) + 0.0105 + 0.019 * sat((l - 562) / 60) * sat((702 - l) / 22) + 0.010 * G(l, 645, 12) + 0.026 * G(l, 676, 12) - 0.0100 * sat((l - 688) / 26), car = 0.110 * G(l, 448, 28) + 0.070 * G(l, 484, 15), ant = 0.045 * G(l, 540, 32) + 0.012 * G(l, 470, 40);
  return Math.max(0, p.chl * chl) + p.car * car + p.ant * ant + p.brown * 5.2 * Math.exp(-(l - 400) / 115) + 0.02 + (p.dusk ?? 0) * (1.1 - 0.25 * G(l, 700, 40));
}
/** Share thrown back and let through at one wavelength, nm. Together never above one. */
export function slab(p: Pigment, l: number): [number, number] { const S = p.body ?? 0.6, K = absorb(p, l) * 2.85, a = 1 + K / S, b = Math.sqrt(a * a - 1), x = b * S; if (x < 1e-6) return [S / (1 + S), 1 / (1 + S)]; const sh = Math.sinh(x), ch = Math.cosh(x), q = a * sh + b * ch; return [sh / q, b / q]; }
const g2 = (l: number, m: number, a: number, b: number) => Math.exp(-0.5 * ((l - m) / (l < m ? a : b)) ** 2);
/** Eye response, fits by Wyman, Sloan and Shirley 2013 (PRIOR). */
export const eye = (l: number): V3 => [1.056 * g2(l, 599.8, 37.9, 31.0) + 0.362 * g2(l, 442, 16, 26.7) - 0.065 * g2(l, 501.1, 20.4, 26.2), 0.821 * g2(l, 568.8, 46.9, 40.5) + 0.286 * g2(l, 530.9, 16.3, 31.1), 1.217 * g2(l, 437, 11.8, 36) + 0.681 * g2(l, 459, 26, 13.8)];
const planck = (l: number, T: number) => 1 / (l ** 5 * (Math.exp(1.4388e7 / (l * T)) - 1)), rgb = (x: V3): V3 => [3.2406 * x[0] - 1.5372 * x[1] - 0.4986 * x[2], -0.9689 * x[0] + 1.8758 * x[1] + 0.0415 * x[2], 0.0557 * x[0] - 0.2040 * x[1] + 1.0570 * x[2]];
/** Linear colour of a spectrum f under a star of temperature T, a white card being 1, 1, 1. */
export function colour(f: (l: number) => number, T = 5800): V3 { const a: V3 = [0, 0, 0], w: V3 = [0, 0, 0]; for (let l = 395; l <= 720; l += 5) { const e = eye(l), s = planck(l, T), v = f(l); for (let i = 0; i < 3; i++) { a[i]! += e[i]! * s * v; w[i]! += e[i]! * s; } } const c = rgb(a), d = rgb(w); return [Math.max(c[0] / d[0], 0.002), Math.max(c[1] / d[1], 0.002), Math.max(c[2] / d[2], 0.002)]; }
export const leafColour = (p: Pigment, T = 5800): { refl: V3; tran: V3 } => ({ refl: colour(l => slab(p, l)[0] + 0.012, T), tran: colour(l => slab(p, l)[1], T) });
/** Colour of the star itself above the air, scaled to the given brightness, daylight at 5800 K being white. */
export function starColour(T: number, bright = 20): V3 { const s: V3 = [0, 0, 0], w: V3 = [0, 0, 0]; for (let l = 395; l <= 720; l += 5) { const e = eye(l); for (let i = 0; i < 3; i++) { s[i]! += e[i]! * planck(l, T); w[i]! += e[i]! * planck(l, 5800); } } const a = rgb(s), b = rgb(w), q = [a[0] / b[0], a[1] / b[1], a[2] / b[2]], y = 0.2126 * q[0]! + 0.7152 * q[1]! + 0.0722 * q[2]!; return [bright * Math.max(q[0]! / y, 0.01), bright * Math.max(q[1]! / y, 0.01), bright * Math.max(q[2]! / y, 0.01)]; }
/** The year of one leaf. autumn 0 summer .. 1 brown and falling; red: how much red pigment this kind makes. */
export function season(p: Pigment, autumn: number, red: number): Pigment { const a = sat(autumn), g = (1 - sat(a * 1.5)) ** 1.6; return { ...p, chl: p.chl * g + 0.4, car: p.car * (1 - 0.45 * a), ant: p.ant + red * 26 * sat(a * 2.2) * (1 - 0.5 * sat(a * 2 - 1)), brown: p.brown + 0.75 * sat(a * 2 - 0.9) ** 1.5 }; }
