import { expect, it } from 'vitest';
import march from '../../../../../src/kinds/land/weather/march/integrate.wgsl?raw';
import toward from '../../../../../src/kinds/land/weather/march/toward.wgsl?raw';
import { FILL_TILE, volBytes } from '../../../../../src/kinds/land/weather/march/fill';
import { SETS } from '../../../../../src/kinds/land/weather/place';
import { half, whole } from '../../../../../src/kinds/land/planet/data';

it('keeps the depth toward the star in halves without a visible loss', () => {
  // Rounding adds up from the top level down: each level is the one above, read back, and a little more. The light that is left, exp(-depth), is what a picture shows.
  let state = 5; const rnd = () => (state = (state * 48271) % 2147483647) / 2147483647; let worst = 0;
  for (let n = 0; n < 4000; n++) { let exact = 0, kept = 0; const thick = 10 ** (-3 + 4 * rnd()); for (let k = 0; k < 50; k++) { const more = rnd() < 0.4 ? 0 : thick * rnd(); exact += more; kept = whole(half(kept + more)); worst = Math.max(worst, Math.abs(Math.exp(-exact) - Math.exp(-kept))); } }
  expect(worst).toBeLessThan(0.002); expect(whole(half(300))).toBe(300);
});
it('writes each word once: neighbours in one invocation, tiles and rows on even cells', () => {
  expect(FILL_TILE % 2).toBe(0); for (const s of SETS) for (const [, cells, levels] of s.vols) { expect(cells % 2).toBe(0); expect(volBytes({ c: [1, 0, 0], half: 1, cells, levels, top: 1 })).toBe(2 * cells * cells * levels); }
  expect(() => volBytes({ c: [1, 0, 0], half: 1, cells: 9, levels: 2, top: 1 })).toThrow('even'); expect([...toward.matchAll(/toward\[[^\]]+\] = /g)]).toHaveLength(1);
  expect(toward).toContain('@workgroup_size(4, 8) fn stars'); for (const text of [march, toward]) expect(text).not.toMatch(/toward(_1)?: array<f32>/);
});
