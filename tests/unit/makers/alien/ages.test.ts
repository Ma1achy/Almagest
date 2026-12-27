import '../../../../src/makers/alien/ossar/code';
import { expect, it } from 'vitest';
import { CASTS } from '../../../../src/makers/fauna/cast/casts';
import { castAt, heightAt, landOf, middleOf, placeOf } from '../../../../src/makers/fauna/cast/land';
import { AGE_PLANTS } from '../../../../src/makers/flora/growth/ages';
import { CAST_PLACES as AGES } from '../../../../src/makers/flora/forest/elsewhere';
import { WANTS } from '../../../../src/makers/flora/places/place';
import { livingPlace, type LivingId } from '../../../../src/makers/flora/sites/all';
import { country } from '../../../../src/makers/flora/sites/causes/land';
import { wood } from '../../../../src/makers/flora/sites/causes/stand';
import { INVENTED, TREES } from '../../../../src/makers/flora/trees/all';
import old from './ages.reference.json';

/** Written by the old program (cloud/dinosaurs, ages.ts with its own copy of living-places): of each kind of plant within 60 m number and sums of place and age, the fallen trunks, and the height at six points. */
type Then = { stems: Record<string, [number, number, number, number]>; fallen: number; high: number[] };
const POINTS = [[0, 0], [12, 30], [-25, 40], [60, -14], [14, 3], [7, -2.6]] as const;
it.each(Object.entries(old as unknown as Record<string, Then>))('%s has its wood and its ground as in the old program', (id, was) => {
  const P = AGES[id]!(), L = country(P.ground), [x, y] = P.eye, W = P.wood ? wood(L, P.wood, x - 60, y - 60, x + 60, y + 60) : { stems: [], fallen: [] }, now: Record<string, number[]> = {};
  for (const s of W.stems) { const b = now[s.S.name + (s.bush ? ' bush' : '')] ??= [0, 0, 0, 0]; b[0]!++; b[1]! += s.x; b[2]! += s.y; b[3]! += s.age; }
  expect(Object.keys(now).sort()).toEqual(Object.keys(was.stems).sort()); for (const [k, v] of Object.entries(was.stems)) v.forEach((q, i) => expect(now[k]![i], k).toBeCloseTo(q, 2)); expect(W.fallen.length).toBe(was.fallen);
  POINTS.forEach(([a, b], i) => expect(L.high(a, b, 0.1)).toBeCloseTo(was.high[i]!, 4));
}, 300_000);
it('keeps the plants of those ages out of the woods of today, and the wants of its ferns to itself', () => {
  expect(AGE_PLANTS.length).toBe(18); for (const n of AGE_PLANTS) { expect(TREES[n], n).toBeDefined(); expect(INVENTED.has(n), n).toBe(true); }
  const own = AGES['hell-creek']!().wants!; expect(own.fern!.light).toEqual([0.7, 0.7]); expect(WANTS.fern!.light).not.toEqual([0.7, 0.7]);
});
it('stands the casts on the heights of their place, and sees them from where the old pictures were taken', () => {
  const placed = Object.keys(CASTS).filter(placeOf); expect(placed.sort()).toEqual(['fern-coast', 'flier', 'hell-creek', 'inland-sea', 'jehol-lake', 'jurassic-plain', 'last-day', 'nest', 'nest-film', 'old-rock', 'ossar-hall', 'ossar-town', 'w30-kilnback', 'w34-reedhorn', 'w34-spanneck', 'w34-tallwalker', 'w34-twintail']);
  for (const c of placed) {
    const p = placeOf(c)!, h = landOf(p), n = h[3]!, i = 100, j = 77; expect(castAt(`l-${c}`)).toBe(c); expect(heightAt(p, h[0]! + i * h[2]!, h[1]! + j * h[2]!)).toBeCloseTo(h[4 + j * n + i]!, 3);
    const v = livingPlace(`l-${c}` as LivingId).view; expect([...v.eye, ...v.look, v.fov].every(Number.isFinite), c).toBe(true);
  }
  // The flier's picture was taken by hand from the spot that the place finds by itself.
  expect(Math.hypot(middleOf('hell-creek')[0] + 3.2, middleOf('hell-creek')[1] - 37.7)).toBeLessThan(0.05);
}, 300_000);
