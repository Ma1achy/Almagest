import { describe, expect, it } from 'vitest';
import { LF_DM, LF_M0, LF_N, LF_TOP, STAR_FIELD_HEADER, starCountTables, starFieldHeader } from '../../src/photometric/scene/star-counts';

describe('resolved stars of the diffuse population', () => {
  const { brighter, light, square } = starCountTables;
  it('cumulative tables rise from zero above the catalogue to all of the light', () => {
    for (let i = 0; i < LF_N; i++) {
      if (LF_M0 + i * LF_DM <= LF_TOP) expect(brighter[i]).toBe(0);
      if (i) {
        expect(brighter[i]!).toBeGreaterThanOrEqual(brighter[i - 1]!);
        expect(light[i]!).toBeGreaterThanOrEqual(light[i - 1]!);
        expect(square[i]!).toBeGreaterThanOrEqual(square[i - 1]!);
      }
    }
    expect(light[LF_N - 1]).toBeCloseTo(1, 2);
  });
  it('the solar-neighbourhood LF holds a few stars per Lsun of G light', () => {
    // 10^(-0.4 (4.67 - 0)) Lsun per M = 0 star: stars per Lsun of G light.
    const perLsun = starCountTables.starsPerM0Light / 10 ** (.4 * 4.67);
    expect(perLsun).toBeGreaterThan(1);
    expect(perLsun).toBeLessThan(10);
  });
  it('packs the header the shaders read', () => {
    const h = starFieldHeader(true, 4727);
    expect(h.length).toBe(STAR_FIELD_HEADER);
    expect([h[0], h[1], h[3], h[4], h[5]]).toEqual([1, 4727, LF_M0, LF_DM, LF_N]);
    expect(h[8 + 2 * LF_N + LF_N - 1]).toBeCloseTo(square[LF_N - 1]!, 5);
    expect(8 + 3 * LF_N).toBeLessThanOrEqual(STAR_FIELD_HEADER);
  });
});
