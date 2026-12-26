/** Substances of small plants, from the shares of light that their makers give a leaf or petal in red, green and blue (paints.json, made by tools/flora/paints.ts). Typed there as likely values, not measured. */
import paints from '../../core/paints.json';
import { season, type Pigment } from '../../core/pigment';
import type { Substance } from '../../core/matter-types';
import { BARK, LEAF } from './bodies';

type Three = readonly number[];
/** Wavelengths, um, of blue, green and red; the red is held to 1.3 um, beyond it water in the tissue takes the light. */
const UM = [0.38, 0.46, 0.55, 0.61, 1.3, 1.45, 1.65, 1.94, 2.2, 8], WET = [0.75, 0.3, 2.2, 0.95, 9];
const over = (c: Three) => [c[2]! * 0.8, c[2]!, c[1]!, c[0]!, c[0]!];
/** Share sent back by one leaf of scatter `S` and loss `K` (Kubelka and Munk). */
export function back(S: number, K: number): number { const a = 1 + K / S, b = Math.sqrt(a * a - 1), x = b * S; return x < 1e-6 ? S / (1 + S) : x > 20 ? 1 / (a + b) : Math.sinh(x) / (a * Math.sinh(x) + b * Math.cosh(x)); }
/** Scatter and loss of a leaf that sends `refl` back and, in its brightest colour, lets `tran` through; no leaf gives more light than it gets. */
export function slabOf(refl: Three, tran: Three): { S: number; K: number[] } {
  const k = refl.indexOf(Math.max(...refl)), R = refl[k]!, T = Math.min(tran[k]!, 0.999 - R), a = (1 + R * R - T * T) / (2 * R), b = Math.sqrt(Math.max(a * a - 1, 1e-9)), S = Math.asinh(b * R / T) / b;
  return { S, K: refl.map(r => { let lo = 0, hi = 1e6; /* a petal may be all but black in one colour */ for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (back(S, m) > r) lo = m; else hi = m; } return lo; }) };
}
const SOURCE = 'living-ground/plants.ts and herbs.ts (cloud/living-places adea8756b): typed in as a likely value, not measured.';
export const opaque = (id: string, refl: Three): Substance => ({ id, um: [0.38, 0.46, 0.55, 0.61, 1.3, 1.94, 2.2, 8], sent: [...over(refl), 0.4 * refl[0]!, 0.6 * refl[0]!, 0.05], index: 1.45, inertia: 500, body: BARK, source: SOURCE, measured: false });
export const one = (id: string, refl: Three, tran: Three | undefined, leafM: number): Substance => {
  if (!tran) return opaque(id, refl);
  const { S, K } = slabOf(refl, tran), all = [...over(K), ...WET.map(w => K[0]! + w)];
  return { id, um: UM, sent: all.map(k => { const a = 1 + k / S; return a - Math.sqrt(a * a - 1); }), lossPerM: all.map(k => k / leafM), scatterPerM: S / leafM, index: 1.42, inertia: 600, body: LEAF, source: SOURCE, measured: false };
};
interface TreePaint { id: string; evergreen?: boolean; pigment: Pigment; red?: number; felt?: number; top: number[]; low: number[]; odd: number[]; twig: number[]; tip?: { refl: number[]; tran?: number[] } }
/** Leaves of all trees that shed them are also there as they turn, `tree <name> leaf, <k> of 8` of the way from summer to brown. */
export const TURNED = [1, 2, 3, 4, 5, 6, 7, 8] as const;
/** `tree <name> leaf`, `top`, `low`, `odd` (its bark), `twig` and, where its shoots bear something, `tip`. `leaf`: a leaf by its pigments. */
export const treeMatter = (leafM: number, leaf: (p: Pigment) => Pick<Substance, 'um' | 'sent' | 'lossPerM' | 'scatterPerM'>): Substance[] => (paints.trees as unknown as TreePaint[]).flatMap(t => {
  // Felt: pale hairs over the leaf, which send light back before it goes in.
  const l = leaf(t.pigment), sent = l.sent.map(x => x + (t.felt ?? 0) * (0.31 - x));
  const turned = !t.evergreen ? TURNED.map((k): Substance => ({ ...leaf(season(t.pigment, k / 8, t.red ?? 0)), id: `tree ${t.id} leaf, ${k} of 8`, index: 1.42, inertia: 600, body: LEAF, source: SOURCE, measured: false })) : [];
  return [...turned, { ...l, sent, id: `tree ${t.id} leaf`, index: 1.42, inertia: 600, body: LEAF, source: SOURCE, measured: false }, ...(['top', 'low', 'odd', 'twig'] as const).map(k => opaque(`tree ${t.id} ${k}`, t[k])), ...t.tip ? [one(`tree ${t.id} tip`, t.tip.refl, t.tip.tran, leafM)] : []];
});
export const growing = (leafM: number): Substance[] => (paints.substances as { id: string; refl: number[]; tran?: number[] }[]).map(x => one(x.id, x.refl, x.tran, leafM));
