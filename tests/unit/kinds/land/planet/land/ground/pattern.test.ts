import { describe, expect, it } from 'vitest';
import { DRY } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { groundProbe, MARS, PATTERN } from './matter';
import { barePoints, far as farPoints, grassPoints, near as nearPoints, points, sandPoints, soils, stones } from './samples';

const { run, mean } = groundProbe(DRY, MARS);

describe('the pattern', () => {
  it.each(points)('keeps the colour the pages give: soils %j, pebbles %f, %f m a pixel', (s, pebbles, _fp, samples) => {
    const N = 700, out = run(N, samples, PATTERN(s, pebbles), 10), sum = [0, 0, 0]; for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) sum[c]! += out[10 * i + c]! / N;
    [.65, .55, .45].forEach((um, c) => expect(Math.abs(sum[c]! / mean(s, um) - 1), `${sum[c]} for ${mean(s, um)}`).toBeLessThan(.15));
  });
  it('is no even sheet close by: grains tilt, and their colours differ; from afar it is one', () => {
    const N = 250, of = (at: number[]) => { const out = run(N, at, PATTERN(soils, .1), 10), r = Array.from({ length: N }, (_, i) => out[10 * i]!), m = r.reduce((a, x) => a + x / N, 0); return { spread: Math.sqrt(r.reduce((a, x) => a + (x - m) ** 2 / N, 0)) / m, tilt: Array.from({ length: N }, (_, i) => 1 - out[10 * i + 5]!).reduce((a, x) => a + x / N, 0) }; };
    const near = of(nearPoints), far = of(farPoints); expect(near.spread).toBeGreaterThan(.25); expect(near.tilt).toBeGreaterThan(.005);
     expect(far.spread).toBeLessThan(.02); expect(far.tilt).toBeLessThan(.002);
  });
  it('has pebbles on as much of the ground as the pages say, and its soil between them', () => {
    const N = 900, soil = [0, 0, 0, 1, 0, 0, 0, 0], bare = run(N, stones, PATTERN(soil, 0), 10);
    for (const share of [.02, .1, .3]) {
      const probe = `${PATTERN(soil, share)}
        let layer = pebble_layer(${share.toFixed(4)}, 5u);
        let pebbles = ground_soil(PEBBLES, layer, g.xyz, vec3f(0.0, 0.0, 1.0), g.w);
        out[o + 10u] = 1.0 - pebbles.between;`;
      const some = run(N, stones, probe, 11);
      let coverage = 0, visible = 0, changedSoil = 0;
      for (let i = 0; i < N; i++) {
        const area = some[11 * i + 10]!;
        coverage += area;
        const changed = Math.abs(some[11 * i]! / bare[10 * i]! - 1) > .02 || Math.abs(some[11 * i + 3]! - bare[10 * i + 3]!) > .02;
        visible += Number(changed);
        changedSoil += Number(changed && area === 0);
      }
      expect(coverage / N).toBeGreaterThan(.6 * share);
      expect(coverage / N).toBeLessThan(1.4 * share + .01);
      expect(visible / N).toBeGreaterThan(.6 * share);
      expect(changedSoil).toBe(0);
    }
  });
  it('says by how much it changes the second soil, and leaves it alone under grass', () => {
    const N = 700, sand = run(N, sandPoints, PATTERN([.3, .7, 0, 0, 0, 0, 0, 0], 0), 10); let m = 0; for (let i = 0; i < N; i++) m += sand[10 * i + 6]! / N; expect(Math.abs(m - 1)).toBeLessThan(.18);
    const none = run(20, barePoints, PATTERN([1, 0, 0, 0, 0, 0, 0, 0], 0), 10); for (let i = 0; i < 20; i++) expect(none[10 * i + 6]).toBe(1);
    const grass = run(60, grassPoints, PATTERN([0, .5, 0, 0, 0, 0, .5, 0], 0), 10); for (let i = 0; i < 60; i++) expect(grass[10 * i + 6]).toBeCloseTo(1, 3);
  });
});
