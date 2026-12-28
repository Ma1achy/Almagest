import { describe, expect, it } from 'vitest';
import { DRY } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { groundProbe, MARS, PATTERN } from './matter';
import { barePoints, far as farPoints, grassPoints, near as nearPoints, points, sandPoints, soils, stones } from './samples';

const { run, mean } = groundProbe(DRY, MARS);

describe('the pattern', () => {
  it.each(points)('keeps the colour the pages give: soils %j, pebbles %f, %f m a pixel', (s, pebbles, _fp, samples) => {
    const N = 700, out = run(N, samples, PATTERN(s, pebbles), 10), sum = [0, 0, 0]; for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) sum[c]! += out[10 * i + c]! / N;
    [.65, .55, .45].forEach((um, c) => expect(Math.abs(sum[c]! / mean(s, um) - 1), `${sum[c]} for ${mean(s, um)}`).toBeLessThan(.15));
  }, 240000);
  it('is no even sheet close by: grains tilt, and their colours differ; from afar it is one', () => {
    const N = 250, of = (at: number[]) => { const out = run(N, at, PATTERN(soils, .1), 10), r = Array.from({ length: N }, (_, i) => out[10 * i]!), m = r.reduce((a, x) => a + x / N, 0); return { spread: Math.sqrt(r.reduce((a, x) => a + (x - m) ** 2 / N, 0)) / m, tilt: Array.from({ length: N }, (_, i) => 1 - out[10 * i + 5]!).reduce((a, x) => a + x / N, 0) }; };
    const near = of(nearPoints), far = of(farPoints); expect(near.spread).toBeGreaterThan(.25); expect(near.tilt).toBeGreaterThan(.005);
     expect(far.spread).toBeLessThan(.02); expect(far.tilt).toBeLessThan(.002);
  }, 240000);
  it('has pebbles on as much of the ground as the pages say, and its soil between them', () => {
    const N = 900, at = stones, bare = run(N, at, PATTERN([0, 0, 0, 1, 0, 0, 0, 0], 0), 10);
    for (const share of [.02, .1, .3]) { const some = run(N, at, PATTERN([0, 0, 0, 1, 0, 0, 0, 0], share), 10); let other = 0; for (let i = 0; i < N; i++) if (Math.abs(some[10 * i]! / bare[10 * i]! - 1) > .02 || Math.abs(some[10 * i + 3]! - bare[10 * i + 3]!) > .02) other++;
      console.log(`pebbles ${share}: ${(other / N).toFixed(3)} of the places are other than bare soil`); expect(other / N).toBeGreaterThan(.6 * share); expect(other / N).toBeLessThan(1.4 * share + .01); }
  }, 240000);
  it('says by how much it changes the second soil, and leaves it alone under grass', () => {
    const N = 700, sand = run(N, sandPoints, PATTERN([.3, .7, 0, 0, 0, 0, 0, 0], 0), 10); let m = 0; for (let i = 0; i < N; i++) m += sand[10 * i + 6]! / N; expect(Math.abs(m - 1)).toBeLessThan(.18);
    const none = run(20, barePoints, PATTERN([1, 0, 0, 0, 0, 0, 0, 0], 0), 10); for (let i = 0; i < 20; i++) expect(none[10 * i + 6]).toBe(1);
    const grass = run(60, grassPoints, PATTERN([0, .5, 0, 0, 0, 0, .5, 0], 0), 10); for (let i = 0; i < 60; i++) expect(grass[10 * i + 6]).toBeCloseTo(1, 3);
  }, 240000);
});
