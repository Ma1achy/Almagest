import { describe, expect, it } from 'vitest';
import { Things, type LifeId } from '../../../../../../src/kinds/life/microscopic/cell/life';
import { POND, pond } from '../../../../../../src/kinds/life/microscopic/ground/pond';
import { View, type Picture } from '../../../../../../src/kinds/life/microscopic/view/scope';
import gold from './pond.json';

/** pond.json: the old programs (cloud/inner-zoom, pond.py and small_life.py), run on 25 December 2026. The planes are kept in single precision here, so a count may fall the other way in a pixel. */
function held(p: Picture, g: { mean: number[]; pixels: number[][] }) {
  let off = 0; g.pixels.forEach((q, k) => { if (q.some((x, b) => Math.abs(p.a[3 * ((k * 37 % p.h) * p.w + k * 53 % p.w) + b]! - x) > 2e-5)) off++; });
  for (let b = 0; b < 3; b++) { let s = 0; for (let j = b; j < p.a.length; j += 3) s += p.a[j]!; expect(Math.abs(s / (p.w * p.h) - g.mean[b]!)).toBeLessThan(2e-5); }
  expect(off).toBe(0);
}
describe('small life by the old makers', () => {
  it.each(Object.entries(gold.kinds))('%s', (k, g) => {
    const v = new View({ field: k === 'thread' ? 200 : g.size * 1.4, w: 90, h: 70, cx: 0, cy: 0 }, 0.65, 3, 10);
    new Things(v, 5).put(k as LifeId, g.size * 0.02, 0, 0.4, g.size, 1, g.k); held(v.picture('dark', 500, 1.6), g);
  });
  it('the drop', () => { held(pond({ field: POND.field, w: gold.w, h: gold.h, cx: 0, cy: 0 }), gold.pond); });
});
