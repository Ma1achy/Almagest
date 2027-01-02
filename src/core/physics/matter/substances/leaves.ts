import { dearly } from '../../../tape/dear';
import * as det from '../../../math/det';
import { pile } from './pile';
import { RGB_EDGES_UM } from '../../light/colour/crossing';
import { absorb, type Pigment } from '../../light/colour/pigment';

type Three = readonly number[];
export interface ThinLight { readonly wavelengthUm: readonly number[]; readonly sent: readonly number[]; readonly lossPerM: readonly number[]; readonly scatterPerM: number; readonly sheetM: number }

export const LEAF_M = 2e-4;
export const TURNED = [1, 2, 3, 4, 5, 6, 7, 8] as const;

const EDGE_STEPS = [0, 0.25, 0.5, 0.75, 1] as const;
const RGB_UM = [0.38, ...RGB_EDGES_UM.flatMap(([from, to]) => EDGE_STEPS.map(t => from + t * (to - from))), 1.3, 1.45, 1.65, 1.94, 2.2, 8], RGB_WET = [0.75, 0.3, 2.2, 0.95, 9];
const BARK_UM = [0.38, ...RGB_EDGES_UM.flat(), 1.3, 1.94, 2.2, 8];
// source: PRIOR, water in a leaf beyond 0.75 um, where pigments take nothing, from memory of leaf spectra.
const LEAF_UM = [...Array.from({ length: 19 }, (_, i) => 0.39 + 0.02 * i), 0.8, 1.3, 1.45, 1.65, 1.94, 2.2, 2.7, 8], LEAF_WET = [0.01, 0.03, 0.75, 0.3, 2.2, 0.95, 6, 9];
const over = (c: Three) => [c[2]! * 0.8, c[2]!, c[1]!, c[1]!, c[0]!, c[0]!];

// source: Kubelka and Munk 1931, a layer of scatter S and loss K, and a pile of such layers without end.
export function back(S: number, K: number): number {
  const a = 1 + K / S, b = Math.sqrt(a * a - 1), x = b * S;
  return x < 1e-6 ? S / (1 + S) : x > 20 ? 1 / (a + b) : det.sinh(x) / (a * det.sinh(x) + b * det.cosh(x));
}
export function through(S: number, K: number): number {
  const a = 1 + K / S, b = Math.sqrt(a * a - 1), x = b * S;
  return x < 1e-6 ? 1 / (1 + S) : x > 20 ? 0 : b / (a * det.sinh(x) + b * det.cosh(x));
}

function lossOf(law: (S: number, K: number) => number, S: number, wanted: number): number {
  let lo = -14, hi = 14;
  for (let i = 0; i < 50; i++) {
    const m = (lo + hi) / 2;
    if (law(S, det.exp(m)) > wanted) lo = m; else hi = m;
  }
  return lo;
}

// source: a sheet reflects and passes the mean of its light over a band, and not the light of its mean loss
// source: one loss stands for both sides, that which misses the two lights by the least squares
export function sheetLossPerM(mean: (of: (um: number) => number) => number, lossPerMAt: (um: number) => number, scatterPerM: number, sheetM: number): number {
  return dearly('loss in a leaf', scatterPerM + '/' + sheetM, () => lossOfSheet(mean, lossPerMAt, scatterPerM, sheetM));
}

function lossOfSheet(mean: (of: (um: number) => number) => number, lossPerMAt: (um: number) => number, scatterPerM: number, sheetM: number): number {
  const S = scatterPerM * sheetM;
  const sides = [back, through].map(law => ({ law, light: mean(um => law(S, lossPerMAt(um) * sheetM)) }));
  const losses = sides.map(({ law, light }) => lossOf(law, S, light));
  const off = (at: number) =>
    sides.reduce((sum, { law, light }) => sum + det.whole((law(S, det.exp(at)) - light), 2), 0);
  let lo = Math.min(...losses), hi = Math.max(...losses);
  for (let i = 0; i < 40; i++) {
    const third = (hi - lo) / 3;
    if (off(lo + third) < off(hi - third)) hi -= third; else lo += third;
  }
  return det.exp((lo + hi) / 2) / sheetM;
}
const layer = (wavelengthUm: readonly number[], S: number, K: readonly number[]): ThinLight => ({ wavelengthUm,
  sent: K.map(k => pile(1 + k / S)), lossPerM: K.map(k => k / LEAF_M), scatterPerM: S / LEAF_M, sheetM: LEAF_M });

export function slabOf(refl: Three, tran: Three): { S: number; K: number[] } {
  const k = refl.indexOf(Math.max(...refl)),
    R = refl[k]!,
    T = Math.min(tran[k]!, 0.999 - R),
    a = (1 + R * R - T * T) / (2 * R),
    b = Math.sqrt(Math.max(a * a - 1, 1e-9)),
    S = det.asinh(b * R / T) / b;
  return { S, K: fittedLoss(S, refl) };
}

function fittedLoss(S: number, refl: Three) {
  return refl.map(r => {
    let lo = 0, hi = 1e6;
    for (let i = 0; i < 60; i++) {
      const m = (lo + hi) / 2;
      if (back(S, m) > r) lo = m;
      else hi = m;
    }
    return lo;
  });
}

// source: leafLight pigment body prior for oak and fern
const LEAF_SCATTER = 0.6;

export function tissueLight(wavelengthUm: Three, sent: Three, infraredLossPerM: Three): ThinLight {
  const visible = sent.slice(0, sent.length - infraredLossPerM.length);
  const lossPerM = fittedLoss(LEAF_SCATTER, visible).map(k => k / LEAF_M);
  return { wavelengthUm, sent, lossPerM: [...lossPerM, ...infraredLossPerM], scatterPerM: LEAF_SCATTER / LEAF_M, sheetM: LEAF_M };
}

export const leafLight = (p: Pigment): ThinLight => layer(LEAF_UM, p.body ?? LEAF_SCATTER, LEAF_UM.map((um, i) => um < 0.76 ? absorb(p, 1000 * um) * 2.85 : LEAF_WET[i - 19]!));
export const thinLight = (refl: Three, tran: Three): ThinLight => {
  const { S, K } = slabOf(refl, tran), across = ([from, to]: readonly [number, number]) => fittedLoss(S, EDGE_STEPS.map(t => refl[from]! + t * (refl[to]! - refl[from]!)));
  return layer(RGB_UM, S, [0.8 * K[2]!, ...across([2, 1]), ...across([1, 0]), K[0]!, ...RGB_WET.map(w => K[0]! + w)]);
};
export const barkLight = (refl: Three) => ({ wavelengthUm: BARK_UM, sent: [...over(refl), 0.4 * refl[0]!, 0.6 * refl[0]!, 0.05] });
