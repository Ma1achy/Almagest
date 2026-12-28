import { describe, expect, it } from 'vitest';
import { LF_DM, LF_M0, LF_N, LF_TOP, faintCeiling, starCountTables, sampleLocalStar } from '../../../../../../../src/makers/cosmos/galaxy/scene/stellar/star-counts';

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
    // source: 10^(-0.4 (4.67 - 0)) Lsun per M = 0 star: stars per Lsun of G light.
    const perLsun = starCountTables.starsPerM0Light / 10 ** (.4 * 4.67);
    expect(perLsun).toBeGreaterThan(1);
    expect(perLsun).toBeLessThan(10);
  });
  it('samples ordered world-space ranks below the catalogue cutoff', () => {
    const faint = 1e-7;
    let previous = 0;
    for (let rank = 0; rank <= 100; rank++) {
      const lum = sampleLocalStar(rank / 100, faint);
      expect(lum).toBeGreaterThanOrEqual(previous);
      expect(lum).toBeLessThanOrEqual(faintCeiling);
      previous = lum;
    }
    expect(sampleLocalStar(0, faint)).toBeCloseTo(faint, 12);
    expect(previous).toBe(faintCeiling);
  });
});
