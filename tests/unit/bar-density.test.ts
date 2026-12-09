/**
 * The bar stays a dense stellar structure under `barEnds` (ADR 0125): its lanes are a thin slit, so
 * the stars in the bar's footprint stay at least twice the neighbouring disc's density and within
 * a tenth of what they are with the flag off.
 */
import { describe, expect, it } from 'vitest';
import { barLenOf } from '../../src/core/params';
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
  let ann = 0;
  for (let i = 0; i < n; i++) {
    if ((u32[i * 8 + 3] ?? 0) === Cls.none) continue;
    const x = f32[i * 8] ?? 0;
    const y = f32[i * 8 + 1] ?? 0;
    // the bar's footprint: the stadium along its axis, 0.2 of its length across
    if (Math.abs(x) <= bl && Math.abs(y) <= 0.1 * bl) bar++;
    // the annulus beside it: 1.1–1.7 bar lengths from the centre, off the bar's axis
    const r = Math.hypot(x, y);
    if (r >= 1.1 * bl && r <= 1.7 * bl && Math.abs(y) > 0.4 * bl) ann++;
  }
  const barArea = 2 * bl * 0.2 * bl;
  // the annulus less the two bands within 0.4 bl of the axis: area of the ring minus those strips
  const annArea =
    Math.PI * (1.7 ** 2 - 1.1 ** 2) * bl * bl * (1 - (2 * Math.asin(0.4 / 1.4)) / Math.PI);
  return { bar: bar / barArea, ann: ann / annArea };
}

describe('the bar under barEnds', () => {
  it('is at least twice as dense as the disc beside it, and nearly as dense as without the flag', () => {
    for (const seed of [3, 7, 11]) {
      const on = density(seed, 1);
      const off = density(seed, 0);
      expect(on.bar / on.ann).toBeGreaterThan(2);
      expect(on.bar / off.bar).toBeGreaterThan(0.9);
    }
  });
});
