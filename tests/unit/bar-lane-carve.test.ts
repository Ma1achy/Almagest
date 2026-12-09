/**
 * The bar's dust lanes are a thin slit (`barEnds`, ADR 0125): the stars in a band 0.024 of the bar's
 * length wide along either lane are thinned to about half of what they are without the flag, and
 * the stars beside the slit are not. Each band is counted against a control band in the same render
 * (0.1–0.112 off the lane), so the measure is the carve's alone: `barEnds` also moves the disc's
 * stars round the bar (the arms' roots, ADR 0129), which changes all three bands alike. The lane
 * follows the bar's hooked end, as the carve does; the counts are pooled over the seeds.
 */
import { describe, expect, it } from 'vitest';
import { barHook, barLenOf } from '../../src/core/params';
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
  let far = 0;
  for (let i = 0; i < n; i++) {
    if ((u32[i * 8 + 3] ?? 0) === Cls.none) continue;
    const x = f32[i * 8] ?? 0;
    const y = f32[i * 8 + 1] ?? 0;
    const z = f32[i * 8 + 2] ?? 0;
    const u = Math.abs(x) / bl;
    if (u < 0.2 || u > 0.8 || Math.abs(z) > 0.15 * bl) continue;
    const s = x < 0 ? -1 : 1;
    const yl = -s * bl * (0.07 + 0.08 * u * u) + (barEnds > 0 ? s * barHook(u) * bl : 0);
    const d = Math.abs((y - yl) / bl);
    if (d < 0.012) lane++;
    else if (d >= 0.05 && d < 0.062) beside++;
    else if (d >= 0.1 && d < 0.112) far++;
  }
  return { lane, beside, far };
}

describe('the bar lane carve', () => {
  it('thins the lane band to about half or less, and leaves the stars beside it', () => {
    const sum = (barEnds: number) =>
      [3, 7, 11]
        .map((seed) => counts(seed, barEnds))
        .reduce((a, b) => ({
          lane: a.lane + b.lane,
          beside: a.beside + b.beside,
          far: a.far + b.far,
        }));
    const on = sum(1);
    const off = sum(0);
    expect(off.lane).toBeGreaterThan(60);
    expect(on.lane / on.far / (off.lane / off.far)).toBeLessThan(0.55);
    expect(on.beside / on.far / (off.beside / off.far)).toBeGreaterThan(0.8);
  });
});
