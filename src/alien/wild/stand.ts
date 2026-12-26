/** Where the single plants of a wild land stand on the lattice of a world's causes: the same whoever asks, for whatever box. */
import { draw, inCell } from '../../core/chain';
import type { Causes, Here } from '../../photometric/body/living/causes';
import { mix } from '../../photometric/body/land/noise';
import { type Land, type Sort, clump, holdsAt, taken } from './claim';

/** The plants of one sort in a box of the world's lattice: one to a square of it, each with a seed of its own. */
export function* plants(land: Land, q: number, face: number, box: readonly [number, number, number, number], at: (x: number, y: number) => Here, dir: (x: number, y: number) => readonly number[], crowds: (x: number, y: number) => number): Iterable<{ x: number; y: number; seed: number; suits: number }> {
  const s = land.sorts[q]!, d = 1 / Math.sqrt(s.n);
  for (let j = Math.floor(box[1] / d); j <= box[3] / d; j++) for (let i = Math.floor(box[0] / d); i <= box[2] / d; i++) {
    const seed = inCell(s.seed, 'individual', face, 0, i, j), x = (i + draw(seed, 'wild.x')) * d, y = (j + draw(seed, 'wild.y')) * d, u = draw(seed, 'wild.stands');
    if (x < box[0] || x >= box[2] || y < box[1] || y >= box[3]) continue;
    // The cheap question first.
    const k = clump(s, x, y); if (u >= k) continue;
    const h = at(x, y), e = dir(x, y), c = k * taken(land, h, e) * holdsAt(land, q, h, e);
    if (u < c * crowds(x, y)) yield { x, y, seed, suits: c };
  }
}
/** Size over the plan's own of one of them. */
export function sizeOf(s: Sort, p: { seed: number; suits: number }): number { const [a, b] = s.size ?? [0.4, 1.2]; return mix(a!, b!, draw(p.seed, 'wild.size') ** (s.over ?? 1.2)) * mix(0.75, 1.1, Math.min(1, p.suits)); }
/** Those in a box that would stand in the way of an eye at `overM` over the ground, each with the radius it takes, m: for whoever looks for a clear spot. */
export function* inTheWay(land: Land, c: Causes, face: number, x0: number, y0: number, x1: number, y1: number, overM = 0.8): Iterable<{ x: number; y: number; R: number }> {
  for (const [q, s] of land.sorts.entries()) { if (s.g.size * (s.size ?? [0.4, 1.2])[1]! < overM) continue; for (const p of plants(land, q, face, [x0, y0, x1, y1], (x, y) => c.at(face, x, y), (x, y) => c.dir(face, x, y), (x, y) => c.crowds(face, x, y))) { const high = s.g.size * sizeOf(s, p); if (high > overM) yield { x: p.x, y: p.y, R: high > 5 ? Math.max(0.5, 0.12 * high) : 0.45 * high }; } }
}
