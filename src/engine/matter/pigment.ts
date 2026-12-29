/* What a leaf sends back, from what is in it: two streams of light in a slab (Kubelka and Munk) with pigments. From living-ground/light.ts (cloud/living-places adea8756b). */
// Pigment curves are smooth fits from memory of the PROSPECT tables (PRIOR): peaks and rough strengths, not the tables themselves.
const sat = (x: number) => Math.min(1, Math.max(0, x));
export interface Pigment { /** micrograms per square centimetre */ chl: number; car: number; ant: number; /** 0..1 dead brown matter */ brown: number; /** scattering of one leaf; thick leaves let less through */ body?: number; /** pigment of dark plants under red stars, 0..1 */ dusk?: number }
const G = (l: number, m: number, s: number) => Math.exp(-0.5 * ((l - m) / s) ** 2);
export function absorb(p: Pigment, l: number): number {
  const chl = 0.055 * G(l, 432, 30) + 0.034 * G(l, 478, 20) + 0.0105 + 0.019 * sat((l - 562) / 60) * sat((702 - l) / 22) + 0.010 * G(l, 645, 12) + 0.026 * G(l, 676, 12) - 0.0100 * sat((l - 688) / 26), car = 0.110 * G(l, 448, 28) + 0.070 * G(l, 484, 15), ant = 0.045 * G(l, 540, 32) + 0.012 * G(l, 470, 40);
  return Math.max(0, p.chl * chl) + p.car * car + p.ant * ant + p.brown * 5.2 * Math.exp(-(l - 400) / 115) + 0.02 + (p.dusk ?? 0) * (1.1 - 0.25 * G(l, 700, 40));
}
/** Share thrown back and let through at one wavelength, nm. Together never above one. */
export function slab(p: Pigment, l: number): [number, number] { const S = p.body ?? 0.6, K = absorb(p, l) * 2.85, a = 1 + K / S, b = Math.sqrt(a * a - 1), x = b * S; if (x < 1e-6) return [S / (1 + S), 1 / (1 + S)]; const sh = Math.sinh(x), ch = Math.cosh(x), q = a * sh + b * ch; return [sh / q, b / q]; }
