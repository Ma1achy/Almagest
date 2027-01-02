import { expect, it } from 'vitest';
import type { Vector3 } from '../../../../../src/core/math/vec';
import { LIQUID_RECORDS } from '../../../../../src/makers/land/waters/liquids';
import { stormSwellsAt, type StormSwellTrack } from '../../../../../src/makers/land/waters/sea/storm-swell';
import { swellTrain } from '../../../../../src/makers/land/waters/sea/swell';
import { steps } from '../../../../../src/universe/time/clock';

it('carries a dated storm across wet ground after its group travel time and blocks it behind an island', () => {
  const radiusM = 1_000_000, turnRad = 0.1, windMS = 20, gravityMS2 = 9.8, airDensityKgM3 = 1.22;
  const from: Vector3 = [Math.cos(turnRad), Math.sin(turnRad), 0], dir: Vector3 = [1, 0, 0];
  const wind = { from, windMS };
  const liquid = LIQUID_RECORDS.water;
  const source = swellTrain(dir, wind, 0, 1, gravityMS2, airDensityKgM3, liquid);
  const groupMS = Math.sqrt(gravityMS2 * source.wavelengthM / (2 * Math.PI)) / 2;
  const arrivalS = radiusM * turnRad / groupMS;
  const tracks: StormSwellTrack[] = [{
    radiusM: 20_000, wind: [{ ...wind, moment: 0n }, { ...wind, moment: steps(1000) }],
  }];
  const probe = { radiusM, dir, liquid, gravityMS2, airDensityKgM3, waterShare: 0.8, inlandShare: 0, levelM: 0, bedHeightM: () => -200 };
  expect(stormSwellsAt({ ...probe, moment: steps(arrivalS - 1) }, tracks)).toEqual([]);
  const wet = stormSwellsAt({ ...probe, moment: steps(arrivalS + 500) }, tracks);
  expect(wet).toHaveLength(1);
  expect(wet[0]?.significantHeightM).toBeGreaterThan(0);
  expect(wet[0]?.significantHeightM).toBeLessThan(source.significantHeightM);
  expect(Math.abs(wet[0]!.directionRad)).toBeCloseTo(Math.PI);
  expect(stormSwellsAt({ ...probe, moment: steps(arrivalS + 1001) }, tracks)).toEqual([]);
  const island = ([x, y]: Vector3) => Math.abs(Math.atan2(y, x) - 0.05) < 0.01 ? 25 : -200;
  expect(stormSwellsAt({ ...probe, moment: steps(arrivalS + 500), bedHeightM: island }, tracks)).toEqual([]);
});
