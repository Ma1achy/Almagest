import { expect, it } from 'vitest';
import { lakeRelease, type LakeBasin } from '../../../../../src/makers/land/waters/rivers/storage';
import { valueOf } from '../../../names/value';

const basin: LakeBasin = {
  survey: [{ levelM: 10, storedM3: 0 }, { levelM: 11, storedM3: 500 }, { levelM: 12, storedM3: 1500 }],
  spillLevelM: 11, outletWidthM: 2, dischargeCoefficient: 0.6, gravityMS2: 9.8,
};

it('fills the surveyed lake to its crest and then spills by head, conserving volume', () => {
  const filling = valueOf(lakeRelease(basin, { storedM3: 0, inflowM3: 400, evaporationDemandM3: 20, durationS: 120 }));
  expect(filling).toMatchObject({ storedM3: 380, releasedM3: 0, levelM: 10.76 });
  const rising = valueOf(lakeRelease(basin, {
    storedM3: filling.storedM3, inflowM3: 650, evaporationDemandM3: 10, durationS: 120,
  }));
  expect(rising.levelM).toBeGreaterThan(basin.spillLevelM);
  expect(rising.releaseM3S).toBeCloseTo(2 / 3 * 0.6 * 2 * Math.sqrt(2 * 9.8) * (rising.levelM - 11) ** 1.5, 10);
  expect(rising.storedM3 + rising.releasedM3 + rising.evaporatedM3).toBe(1030);
  const draining = valueOf(lakeRelease(basin, {
    storedM3: rising.storedM3, inflowM3: 0, evaporationDemandM3: 5, durationS: 120,
  }));
  expect(draining.releaseM3S).toBeGreaterThan(0);
  expect(draining.releaseM3S).toBeLessThan(rising.releaseM3S);
});

it('reports how far the water balance exceeds the surveyed lake', () => {
  expect(lakeRelease({ ...basin, outletWidthM: 0 }, {
    storedM3: 1200, inflowM3: 565, evaporationDemandM3: 15, durationS: 120,
  })).toEqual({ ok: false, error: { kind: 'above-basin-survey', maxLevelM: 12, excessM3: 250 } });
});
