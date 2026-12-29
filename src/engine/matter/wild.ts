/**
 * What trees are painted with that no list holds (makers/flora/trees/wild.ts). A substance has a row of its own in the table, and the table is made once: so a species does not get new ones but a mixture, up to
 * four of a few that lie at the ends of what leaves, barks and petals can be. All its shares are of the surface.
 */
import { slab, type Pigment } from '../../core/pigment';

type Three = readonly [number, number, number];
/** Chlorophyll of the four steps, and what else is in a leaf of each sort. */
const CHL = [1.5, 9, 26, 62] as const;
const SORTS = { green: { car: 9, ant: 0.5 }, gold: { car: 34, ant: 0.5 }, red: { car: 8, ant: 24 }, dark: { car: 10, ant: 3, dusk: 1 }, brown: { car: 6, ant: 2, brown: 0.8 } } as const;
type Sort = keyof typeof SORTS;
export const WILD_LEAVES: readonly { id: string; pigment: Pigment }[] = [...(['green', 'gold', 'red', 'dark'] as const).flatMap(s => CHL.map((chl, i) => ({ id: `wild leaf ${s} ${i}`, pigment: { chl, brown: 0.02, ...SORTS[s] } as Pigment }))), { id: 'wild leaf brown 0', pigment: { chl: CHL[0], ...SORTS.brown } }];
export const WILD_PAINTS: readonly { id: string; refl: Three; petal?: true }[] = [
  { id: 'wild bark black', refl: [0.03, 0.024, 0.019] }, { id: 'wild bark pale', refl: [0.66, 0.64, 0.59] }, { id: 'wild bark red', refl: [0.36, 0.14, 0.07] }, { id: 'wild bark ochre', refl: [0.44, 0.32, 0.13] },
  { id: 'wild petal white', refl: [0.74, 0.72, 0.68], petal: true }, { id: 'wild petal yellow', refl: [0.74, 0.55, 0.02], petal: true }, { id: 'wild petal red', refl: [0.62, 0.05, 0.08], petal: true }, { id: 'wild petal violet', refl: [0.30, 0.15, 0.62], petal: true },
];
export interface Mixed { ids: string[]; share: number[] }
const sat = (x: number) => Math.min(1, Math.max(0, x)), WAVES = [460, 550, 610, 680];
const pigmentOf = (sort: Sort, i: number) => WILD_LEAVES.find(l => l.id === `wild leaf ${sort} ${i}`)!.pigment, look = (p: Pigment) => WAVES.map(l => slab(p, l)[0]);
/** Of the sorts beside green the one that is most in it; between two steps of chlorophyll; the shares by what light comes back. */
export function leafMix(p: Pigment): Mixed {
  const much: [Sort, number][] = [['gold', sat((p.car - 9) / 25)], ['red', sat(p.ant / 24)], ['dark', sat(p.dusk ?? 0)], ['brown', sat((p.brown - 0.02) / 0.78)]], [sort, k] = much.reduce((a, b) => b[1] > a[1] ? b : a);
  let i = 0; while (i < 2 && p.chl > CHL[i + 1]!) i++;
  const to = look(p), a = sort === 'brown' ? 0 : i, ends = [look(pigmentOf('green', i)), look(pigmentOf('green', i + 1))], other = look(pigmentOf(sort, a)), next = sort === 'brown' ? other : look(pigmentOf(sort, i + 1));
  // The step that comes nearest in all four colours, by trying: a leaf is mixed once.
  let best = [Infinity, 0]; for (let q = 0; q <= 40; q++) { const f = q / 40, d = to.reduce((s, t, w) => { const g = ends[0]![w]! * (1 - f) + ends[1]![w]! * f, o = other[w]! * (1 - f) + next[w]! * f; return s + ((g * (1 - k) + o * k - t) / (t + 0.02)) ** 2; }, 0); if (d < best[0]!) best = [d, f]; }
  const f = best[1]!, all: [string, number][] = [[`wild leaf green ${i}`, (1 - k) * (1 - f)], [`wild leaf green ${i + 1}`, (1 - k) * f], ...(sort === 'brown' ? [['wild leaf brown 0', k]] : [[`wild leaf ${sort} ${i}`, k * (1 - f)], [`wild leaf ${sort} ${i + 1}`, k * f]]) as [string, number][]], kept = all.filter(x => x[1] > 0.01), sum = kept.reduce((s, x) => s + x[1], 0);
  return { ids: kept.map(x => x[0]), share: kept.map(x => x[1] / sum) };
}
/** Shares of the four ends of barks, or of petals, that come nearest to a colour: small steps downhill from equal parts, kept at a sum of one. */
export function paintMix(to: Three, petal = false): Mixed {
  const ends = WILD_PAINTS.filter(p => !!p.petal === petal), w = [0.25, 0.25, 0.25, 0.25];
  for (let n = 0; n < 400; n++) { const now = [0, 1, 2].map(c => ends.reduce((s, e, i) => s + w[i]! * e.refl[c]!, 0) - to[c]!); ends.forEach((e, i) => { w[i] = w[i]! * Math.exp(-6 * now.reduce((s, d, c) => s + d * e.refl[c]! / (to[c]! + 0.05), 0)); }); const sum = w.reduce((a, b) => a + b, 0); w.forEach((x, i) => { w[i] = x / sum; }); }
  const kept = ends.map((e, i) => [e.id, w[i]!] as const).filter(x => x[1] > 0.01), sum = kept.reduce((s, x) => s + x[1], 0);
  return { ids: kept.map(x => x[0]), share: kept.map(x => x[1] / sum) };
}
