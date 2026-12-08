/**
 * The bar's dust lanes carve the bar and the bulge (`barEnds`, ADR 0125): the stars in a narrow band
 * along either lane are thinned, so the lane reads as a gap with its hatch rather than as ink on ink.
 */
import { describe, expect, it } from 'vitest';
import { barLenOf } from '../../src/core/params';
import { presetParams } from '../../src/core/presets';
import { Cls, runStipple } from '../../src/fallback/kernels/stipple';
import { buildScene } from '../../src/model/scene';
import { META } from './support/vectors';

/** star density in the lane band over the mean of the two flanking bands of equal width */
function contrast(seed: number, barEnds: number) {
  const P = presetParams('Barred spiral', seed, { barEnds, barAuto: 1 });
  const G = buildScene(P, META).galaxy;
  const bl = barLenOf(P);
  const { f32, u32, n } = runStipple(G);
  let lane = 0;
  let flank = 0;
  for (let i = 0; i < n; i++) {
    if ((u32[i * 8 + 3] ?? 0) === Cls.none) continue;
    const x = f32[i * 8] ?? 0;
    const y = f32[i * 8 + 1] ?? 0;
    const z = f32[i * 8 + 2] ?? 0;
    const u = Math.abs(x) / bl;
    if (u < 0.2 || u > 0.8 || Math.abs(z) > 0.15 * bl) continue;
    const s = x < 0 ? -1 : 1;
    const d = (y - -s * bl * (0.07 + 0.08 * u * u)) / bl;
    if (Math.abs(d) < 0.03) lane++;
    // the flanks start past the gap's flat core (0.09) and its shoulder (0.09 more)
    else if ((d >= 0.18 && d < 0.26) || (d <= -0.18 && d > -0.26)) flank += 1;
  }
  // per unit width: the lane band is 0.06 wide, the two flanks 0.16 together
  return { lane, flank, ratio: lane / 0.06 / Math.max(1, flank / 0.16) };
}

describe('the bar lane carve', () => {
  it('thins the stars in the lane band against its flanks, and is off with the flag', () => {
    const got = [3, 7, 11].map((seed) => ({ on: contrast(seed, 1), off: contrast(seed, 0) }));
    for (const { on, off } of got) {
      expect(off.ratio).toBeGreaterThan(0.8);
      expect(on.ratio).toBeLessThan(0.5);
    }
  });
});
