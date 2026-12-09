/**
 * The bar's dust lanes are a thin slit (`barEnds`, ADR 0125): the stars in a band 0.024 of the bar's
 * length wide along either lane are thinned to about half of what they are without the flag, and
 * the stars beside the slit are not.
 */
import { describe, expect, it } from 'vitest';
import { barLenOf } from '../../src/core/params';
import { presetParams } from '../../src/core/presets';
import { Cls, runStipple } from '../../src/fallback/kernels/stipple';
import { buildScene } from '../../src/model/scene';
import { META } from './support/vectors';

/** the stars in the lane band, and in the bands beside it (0.05–0.062 off the lane, same width) */
function counts(seed: number, barEnds: number) {
  const P = presetParams('Barred spiral', seed, { barEnds, barAuto: 1 });
  const G = buildScene(P, META).galaxy;
  const bl = barLenOf(P);
  const { f32, u32, n } = runStipple(G);
  let lane = 0;
  let beside = 0;
  for (let i = 0; i < n; i++) {
    if ((u32[i * 8 + 3] ?? 0) === Cls.none) continue;
    const x = f32[i * 8] ?? 0;
    const y = f32[i * 8 + 1] ?? 0;
    const z = f32[i * 8 + 2] ?? 0;
    const u = Math.abs(x) / bl;
    if (u < 0.2 || u > 0.8 || Math.abs(z) > 0.15 * bl) continue;
    const s = x < 0 ? -1 : 1;
    const d = Math.abs((y - -s * bl * (0.07 + 0.08 * u * u)) / bl);
    if (d < 0.012) lane++;
    else if (d >= 0.05 && d < 0.062) beside++;
  }
  return { lane, beside };
}

describe('the bar lane carve', () => {
  it('thins the lane band to about half or less, and leaves the stars beside it', () => {
    for (const seed of [3, 7, 11]) {
      const on = counts(seed, 1);
      const off = counts(seed, 0);
      expect(off.lane).toBeGreaterThan(20);
      expect(on.lane / off.lane).toBeLessThan(0.55);
      expect(on.beside / off.beside).toBeGreaterThan(0.8);
    }
  });
});
