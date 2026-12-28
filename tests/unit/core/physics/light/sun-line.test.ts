import { expect, it } from 'vitest';
import type { Bands } from '../../../../../src/core/physics/light/emission/bands';
import { SUN_RADIUS_M, type Sphere } from '../../../../../src/engine/simulate/worlds/scene';
import { H_ALPHA, LINE_WIDTH, lineShare } from '../../../../../src/kinds/cosmos/star/sun/hydrogen';
import { prominences, PROMS } from '../../../../../src/kinds/cosmos/star/corona/prominences';
import { SunRows, sunPart } from '../../../../../src/kinds/cosmos/star/sun';
import { LAYER_TEXELS } from '../../../../../src/engine/render/worlds/layers';
import { steps } from '../../../../../src/universe/time/clock';
const bands = (um: number, width: number | null, z = 0): Bands => ({ channels: [[[um, 1]], [[.55, 1]], [[.45, 1]]], z, widths: [width, null, null] });
it('shows the line through a filter as narrow as it, the surface through a broad one, and fades between', () => {
  expect(lineShare(bands(H_ALPHA, 7.6e-5), 0)).toBe(1);
  expect(lineShare(bands(H_ALPHA, null), 0)).toBe(0);
  expect(lineShare({ channels: bands(H_ALPHA, null).channels, z: 0 }, 0)).toBe(0);
  expect(lineShare(bands(H_ALPHA, .1), 0)).toBe(0);
  let last = 1;
  for (const k of [1, 2, 5, 20, 49]) { const s = lineShare(bands(H_ALPHA, k * LINE_WIDTH), 0);
  expect(s).toBeLessThanOrEqual(last);
  expect(s).toBeGreaterThan(0);
  last = s; }
  expect(lineShare(bands(.66, 7.6e-5), 0)).toBe(0);
  expect(lineShare(bands(H_ALPHA * 1.01, 7.6e-5, .01), 0)).toBe(1);
  expect(lineShare(bands(H_ALPHA, 7.6e-5), 1)).toBe(0);
});
it('keeps its prominences for a month, on the star and along it, as large as the study has them', () => {
  // source: IAU 2015 Resolution B3, nominal solar radius and temperature
  const s: Sphere = { id: 'sun', position: [0, 0, 0], radiusM: SUN_RADIUS_M, temperatureK: 5772, star: { seed: 7, gravity: 274, day: 2.2e6, axes: [1, 0, 0, 0, 1, 0, 0, 0, 1] } };
  const all = prominences(s, steps(1000));
  expect(all).toHaveLength(PROMS);
  expect(prominences(s, steps(86400 * 5))).toEqual(all);
  expect(prominences(s, steps(86400 * 40))).not.toEqual(all);
  for (const p of all) {
    expect(Math.hypot(...p.mid)).toBeCloseTo(1, 9);
    expect(Math.hypot(...p.ax)).toBeCloseTo(1, 9);
    expect(p.mid[0] * p.ax[0] + p.mid[1] * p.ax[1] + p.mid[2] * p.ax[2]).toBeCloseTo(0, 9);
    expect(p.high).toBeGreaterThan(.045);
    expect(p.high).toBeLessThan(.11);
    expect(p.long).toBeLessThan(.5);
  }
});
it(
  'has its rows where the shader reads them, in one layer',
  () => {
    expect([SunRows.at.line, SunRows.at.share, SunRows.at.middle, SunRows.at.prom]).toEqual([1722, 1723, 1724, 1725]);
    expect(SunRows.rows).toBeLessThan(LAYER_TEXELS);
    expect(sunPart.module).toContain('const SUN_LINE = 1722u;');
    expect(sunPart.module).not.toContain('sun_proms[');
  }
);
