/** Substances of small plants, from the shares of light that their makers give a leaf or petal in red, green and blue (paints.json, made by tools/flora/paints.ts). Typed there as likely values, not measured. */
import paints from './paints.json';
import type { Substance } from './types';

type Three = readonly number[];
/** Wavelengths, um, of blue, green and red; the red is held to 1.3 um, beyond it water in the tissue takes the light. */
const UM = [0.38, 0.46, 0.55, 0.61, 1.3, 1.45, 1.65, 1.94, 2.2, 8], WET = [0.75, 0.3, 2.2, 0.95, 9];
const over = (c: Three) => [c[2]! * 0.8, c[2]!, c[1]!, c[0]!, c[0]!];
/** Share sent back by one leaf of scatter `S` and loss `K` (Kubelka and Munk). */
export function back(S: number, K: number): number { const a = 1 + K / S, b = Math.sqrt(a * a - 1), x = b * S; return x < 1e-6 ? S / (1 + S) : Math.sinh(x) / (a * Math.sinh(x) + b * Math.cosh(x)); }
/** Scatter and loss of a leaf that sends `refl` back and, in its brightest colour, lets `tran` through; no leaf gives more light than it gets. */
export function slabOf(refl: Three, tran: Three): { S: number; K: number[] } {
  const k = refl.indexOf(Math.max(...refl)), R = refl[k]!, T = Math.min(tran[k]!, 0.999 - R), a = (1 + R * R - T * T) / (2 * R), b = Math.sqrt(Math.max(a * a - 1, 1e-9)), S = Math.asinh(b * R / T) / b;
  return { S, K: refl.map(r => { let lo = 0, hi = 1e4; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (back(S, m) > r) lo = m; else hi = m; } return lo; }) };
}
const SOURCE = 'living-ground/plants.ts and herbs.ts (cloud/living-places adea8756b): typed in as a likely value, not measured.';
export const growing = (leafM: number): Substance[] => (paints.substances as { id: string; refl: number[]; tran?: number[] }[]).map(({ id, refl, tran }) => {
  if (!tran) return { id, um: [0.38, 0.46, 0.55, 0.61, 1.3, 1.94, 2.2, 8], sent: [...over(refl), 0.4 * refl[0]!, 0.6 * refl[0]!, 0.05], index: 1.45, inertia: 500, source: SOURCE, measured: false };
  const { S, K } = slabOf(refl, tran), all = [...over(K), ...WET.map(w => K[0]! + w)];
  return { id, um: UM, sent: all.map(k => { const a = 1 + k / S; return a - Math.sqrt(a * a - 1); }), lossPerM: all.map(k => k / leafM), scatterPerM: S / leafM, index: 1.42, inertia: 600, source: SOURCE, measured: false };
});
