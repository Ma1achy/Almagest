import { absorb, type Pigment } from '../../../core/physics/light/pigment';

type Three = readonly number[];
export interface ThinLight { readonly wavelengthUm: readonly number[]; readonly sent: readonly number[]; readonly lossPerM: readonly number[]; readonly scatterPerM: number }

export const LEAF_M = 2e-4;
export const TURNED = [1, 2, 3, 4, 5, 6, 7, 8] as const;

const RGB_UM = [0.38, 0.46, 0.55, 0.61, 1.3, 1.45, 1.65, 1.94, 2.2, 8], RGB_WET = [0.75, 0.3, 2.2, 0.95, 9];
const BARK_UM = [0.38, 0.46, 0.55, 0.61, 1.3, 1.94, 2.2, 8];
// source: PRIOR, water in a leaf beyond 0.75 um, where pigments take nothing, from memory of leaf spectra.
const LEAF_UM = [...Array.from({ length: 19 }, (_, i) => 0.39 + 0.02 * i), 0.8, 1.3, 1.45, 1.65, 1.94, 2.2, 2.7, 8], LEAF_WET = [0.01, 0.03, 0.75, 0.3, 2.2, 0.95, 6, 9];
const over = (c: Three) => [c[2]! * 0.8, c[2]!, c[1]!, c[0]!, c[0]!];

// source: Kubelka and Munk 1931, a layer of scatter S and loss K, and a pile of such layers without end.
export function back(S: number, K: number): number {
  const a = 1 + K / S, b = Math.sqrt(a * a - 1), x = b * S;
  return x < 1e-6 ? S / (1 + S) : x > 20 ? 1 / (a + b) : Math.sinh(x) / (a * Math.sinh(x) + b * Math.cosh(x));
}
const pile = (S: number, K: number): number => { const a = 1 + K / S; return a - Math.sqrt(a * a - 1); };
const layer = (wavelengthUm: readonly number[], S: number, K: readonly number[]): ThinLight => ({ wavelengthUm,
  sent: K.map(k => pile(S, k)), lossPerM: K.map(k => k / LEAF_M), scatterPerM: S / LEAF_M });

export function slabOf(refl: Three, tran: Three): { S: number; K: number[] } {
  const k = refl.indexOf(Math.max(...refl)),
    R = refl[k]!,
    T = Math.min(tran[k]!, 0.999 - R),
    a = (1 + R * R - T * T) / (2 * R),
    b = Math.sqrt(Math.max(a * a - 1, 1e-9)),
    S = Math.asinh(b * R / T) / b;
  return { S, K: refl.map(r => {
    let lo = 0, hi = 1e6;
    for (let i = 0; i < 60; i++) {
      const m = (lo + hi) / 2;
      if (back(S, m) > r) lo = m;
      else hi = m;
    }
    return lo;
  }) };
}

export const leafLight = (p: Pigment): ThinLight => layer(LEAF_UM, p.body ?? 0.6, LEAF_UM.map((um, i) => um < 0.76 ? absorb(p, 1000 * um) * 2.85 : LEAF_WET[i - 19]!));
export const thinLight = (refl: Three, tran: Three): ThinLight => {
  const { S, K } = slabOf(refl, tran);
  return layer(RGB_UM, S, [...over(K), ...RGB_WET.map(w => K[0]! + w)]);
};
export const barkLight = (refl: Three) => ({ wavelengthUm: BARK_UM, sent: [...over(refl), 0.4 * refl[0]!, 0.6 * refl[0]!, 0.05] });
