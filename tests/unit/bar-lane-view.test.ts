/**
 * The bar's lanes in the plate (`barEnds`, ADR 0125): the hatches lie along the outer edge of the
 * gap the stars leave, not on it; edge-on, the midplane's own hatched band is the lane.
 */
import { describe, expect, it } from 'vitest';
import { barLenOf } from '../../src/core/params';
import { presetParams } from '../../src/core/presets';
import { dustLanes } from '../../src/model/lanes';
import { makeVariation } from '../../src/model/variation';
import type { VectorSheet } from '../../src/marks/vector';
import { META } from './support/vectors';

const PEN = { n: 4 } as unknown as VectorSheet;
const lanes = (incl: number, seed = 7) => {
  const P = presetParams('Barred spiral', seed, {
    barEnds: 1,
    barAuto: 1,
    incl,
    dustScribble: 0.9,
  });
  return { P, L: dustLanes(P, makeVariation(P, META), PEN, incl) };
};

/** the hatches on the bar lane's outer edge: those whose start is on that curve, within 1e-9 */
const onEdge = (hs: { a: readonly number[] }[], bl: number) =>
  hs.filter((h) => {
    const u = Math.abs(h.a[0] ?? 0) / bl;
    const sg = Math.sign(h.a[0] ?? 0);
    const lane = -sg * bl * (0.07 + 0.08 * u * u);
    return u >= 0.1 && u <= 0.95 && Math.abs((h.a[1] ?? 0) - lane + sg * 0.1 * bl) < 1e-9;
  });

describe('the bar lane in the plate', () => {
  it('lays the hatches on the outer edge of the gap, 0.1 of the bar out from the lane', () => {
    for (const seed of [3, 7, 11]) {
      const { P, L } = lanes(30, seed);
      const bl = barLenOf(P);
      const hs = onEdge(L.hatches, bl);
      expect(hs.length).toBeGreaterThan(8);
      for (const h of hs) {
        // the cull points stay on the lane itself, 0.1 of the bar in from the hatch
        const ax = h.a[0] ?? 0;
        const ay = h.a[1] ?? 0;
        const sg = Math.sign(ax);
        expect(
          L.pts.some(
            (p) => Math.abs(p[0] - ax) < 1e-9 && Math.abs(p[1] - (ay + sg * 0.1 * bl)) < 1e-9,
          ),
        ).toBe(true);
      }
    }
  });

  it('hatches the midplane for an edge-on bar: the lane is one dark band across the disc', () => {
    const { P, L } = lanes(82);
    expect(L.screenPts).toBe(true);
    expect(L.hatches.length).toBeGreaterThan(20);
    // no galaxy-frame bar lane beside the band
    expect(onEdge(L.hatches, barLenOf(P)).length).toBe(0);
  });
});
