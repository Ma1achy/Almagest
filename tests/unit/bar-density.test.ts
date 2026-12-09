/**
 * The bar stays a dense stellar structure under `barEnds` (ADR 0125): its lanes are a thin slit, so
 * the stars in the bar's footprint stay at least twice the neighbouring disc's density, and the bar
 * itself (0.3 of its length out to its tip) within a tenth of what it is with the flag off. The
 * footprint follows the bar's hooked end (ADR 0129); the centre is left out of the second check,
 * as `barEnds` grows the bulge to a fifth of the bar there and spreads its stars wider on purpose.
 */
import { describe, expect, it } from 'vitest';
import { barHook, barLenOf } from '../../src/core/params';
import { presetParams } from '../../src/core/presets';
import { Cls, runStipple } from '../../src/fallback/kernels/stipple';
import { buildScene } from '../../src/model/scene';
import { META } from './support/vectors';

/** samples per unit area in the bar's footprint and in the disc annulus beside it */
function density(seed: number, barEnds: number) {
  const P = presetParams('Barred spiral', seed, { barEnds, barAuto: 1 });
  const G = buildScene(P, META).galaxy;
  const bl = barLenOf(P);
  const { f32, u32, n } = runStipple(G);
  let bar = 0;
  let proper = 0;
  let ann = 0;
  for (let i = 0; i < n; i++) {
    if ((u32[i * 8 + 3] ?? 0) === Cls.none) continue;
    const x = f32[i * 8] ?? 0;
    const y = f32[i * 8 + 1] ?? 0;
    // the bar's footprint: the stadium along its axis, 0.2 of its length across, following the hook
    // of its end when it has one
    const u = Math.abs(x) / bl;
    const yc = barEnds > 0 ? Math.sign(x) * barHook(u) * bl : 0;
    if (u <= 1 && Math.abs(y - yc) <= 0.1 * bl) {
      bar++;
      if (u >= 0.3) proper++;
    }
    // the annulus beside it: 1.1–1.7 bar lengths from the centre, off the bar's axis
    const r = Math.hypot(x, y);
    if (r >= 1.1 * bl && r <= 1.7 * bl && Math.abs(y) > 0.4 * bl) ann++;
  }
  const barArea = 2 * bl * 0.2 * bl;
  // the annulus less the two bands within 0.4 bl of the axis: area of the ring minus those strips
  const annArea =
    Math.PI * (1.7 ** 2 - 1.1 ** 2) * bl * bl * (1 - (2 * Math.asin(0.4 / 1.4)) / Math.PI);
  return { bar: bar / barArea, proper, ann: ann / annArea };
}

describe('the bar under barEnds', () => {
  it('is at least twice as dense as the disc beside it, and nearly as dense as without the flag', () => {
    for (const seed of [3, 7, 11]) {
      const on = density(seed, 1);
      const off = density(seed, 0);
      expect(on.bar / on.ann).toBeGreaterThan(2);
      expect(on.proper / off.proper).toBeGreaterThan(0.9);
    }
  });
});
