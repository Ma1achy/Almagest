/**
 * The pages a picture reads, coarse ones first, each after its coarser one. A stand-in for the scene's tree, which already walks the
 * same six roots by the same rule (`reads` as VtContent.reads, scratch/planet-u1): it keeps nothing, so it can go when the tree asks.
 */
import { patchOf, reads, texelKm, type GroundView } from './ask';
import type { Page } from './page';
import { finestLevel } from './cube';
import type { PageName, PageTable } from './table';

/** Heights of the pages here, km over the ball's radius: by slot. */
export interface Heights { low: Float32Array; high: Float32Array }
export const boundsKm = (p: Pick<Page, 'lowM' | 'highM'>) => ({ low: p.lowM / 1e3 - 1e-6, high: p.highM / 1e3 + 1e-6 });

export function choose(table: PageTable, heights: Heights, ball: number, radiusKm: number, v: GroundView, texelPx: number, most: number, finest = finestLevel(radiusKm * 1e3)): { name: PageName; slot: number }[] {
  const out: { name: PageName; slot: number }[] = [], width = texelKm(radiusKm);
  let floor = Infinity;
  for (let face = 0; face < 6; face++) { const s = table.find({ ball, face, level: 0, i: 0, j: 0 }); floor = Math.min(floor, s < 0 ? -30 : heights.low[s]!); }
  // Level by level, so that what does not fit is the finest.
  let row: { name: PageName; slot: number; from: number }[] = Array.from({ length: 6 }, (_, face) => { const name = { ball, face, level: 0, i: 0, j: 0 }, slot = table.find(name); return { name, slot, from: slot }; });
  while (row.length && out.length + row.length <= most) {
    const next: typeof row = [];
    for (const { name, slot, from } of row) {
      out.push({ name, slot });
      const { face, level, i, j } = name;
      // A page not made yet is as high and low as the nearest coarser one that is.
      if (from < 0 || level >= finest) continue;
      if (!reads(v, radiusKm, floor, texelPx, { ...patchOf(radiusKm, face, level, i, j), low: heights.low[from]!, high: heights.high[from]! }, width(level + 1))) continue;
      for (let q = 0; q < 4; q++) { const child = { ball, face, level: level + 1, i: 2 * i + (q & 1), j: 2 * j + (q >> 1) }, s = table.find(child); next.push({ name: child, slot: s, from: s < 0 ? from : s }); }
    }
    row = next;
  }
  return out;
}
