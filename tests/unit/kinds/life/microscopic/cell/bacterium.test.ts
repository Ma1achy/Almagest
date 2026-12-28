import { expect, it } from 'vitest';
import { inIce } from '../../../../../../src/kinds/life/microscopic/cell/bacterium';
import gold from './bacterium.json';

// bacterium.json: cloud/inner-zoom, sea.py, in_ice, run on 25 December 2026.
it.each(gold.at.map(g => [g.field, g] as const))('the bacterium by the old maker, %d nm across', (field, g) => {
  const { w, h } = gold, { a } = inIce({ field, w, h, cx: 0, cy: 0 });
  expect(g.pixels.filter((x, k) => Math.abs(a[3 * ((k * 37 % h) * w + k * 53 % w)]! - x) > 1e-6).length).toBe(0);
  let s = 0; for (let i = 0; i < a.length; i += 3) s += a[i]!; expect(Math.abs(s / (w * h) - g.mean)).toBeLessThan(1e-6);
});
