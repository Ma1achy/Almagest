import { expect, it } from 'vitest';
import type { Vector3 } from '../../../../../../src/core/math/vec';
import { scaleHeightM } from '../../../../../../src/makers/land/weather/math';
import type { ClimateMeanSample } from '../../../../../../src/makers/land/weather/records';
import { weatherAt } from '../../../../../../src/makers/land/weather/sky/column';
import { EARTH, MARS } from '../../../../kinds/land/weather/worlds';
import { valueOf } from '../../../../names/value';

const dir: Vector3 = [.8, .36, .48], moment = 0n;
const mean = (elevationM: number, seaShare = 0, seaLevelTemperatureK = 288): ClimateMeanSample => ({ seaLevelTemperatureK, dayWaveK: 0, elevationM, seaShare, precipitationMYr: .6, relativeHumidity: .6, meanWindEastMS: 4, meanWindNorthMS: 1,
  inlandShare: 1, upwindSlope: 0, ridgeHeightM: 0, ridgeHalfWidthM: 12000, leeDistanceM: -8000, meanHeapsCover: .3, meanDecksCover: .2, meanHighCover: .2 });
const at = (world: typeof EARTH, sample: ClimateMeanSample) => valueOf(weatherAt(world, { sampleAt: () => sample }, dir, 0, moment, { storms: [], rainShare: .2 }));

it.each([['an Earth', EARTH, 288], ['Mars', MARS, 215]] as const)('tells the pressure of the barometric law at the ground of %s, over the zero level and in a dry basin under it', (_, world, kelvin) => {
  for (const heightM of [4000, 800, 0, -800, -4000]) {
    const { surfacePressurePa, surfaceTemperatureK } = at(world, mean(heightM, 0, kelvin));
    expect(surfacePressurePa, `${heightM} m`).toBe(world.surfacePressurePa * Math.exp(-heightM / scaleHeightM(world, surfaceTemperatureK)));
  }
});

it('takes the face of a sea and not its bed', () => {
  expect(at(EARTH, mean(-4000, 1)).surfacePressurePa).toBe(at(EARTH, mean(0, 1)).surfacePressurePa);
});

it('changes the weather of a basin by its pressure alone: the same warmth, wind, cover and foot of the clouds, less vapour in each kilogram and lower heaps', () => {
  for (const [world, kelvin] of [[EARTH, 288], [MARS, 215]] as const) for (const heightM of [-1000, -4000]) {
    // before this law a basin had the weather of the zero level
    const before = at(world, mean(0, 0, kelvin)), after = at(world, mean(heightM, 0, kelvin));
    expect(after.surfaceTemperatureK).toBe(before.surfaceTemperatureK);
    expect(after.wind.velocityMS).toEqual(before.wind.velocityMS);
    expect(after.surfacePressurePa).toBeGreaterThan(before.surfacePressurePa);
    expect(after.mixingRatioKgKg).toBeLessThan(before.mixingRatioKgKg);
    expect([after.sky.heaps.cover, after.sky.heaps.baseM]).toEqual([before.sky.heaps.cover, before.sky.heaps.baseM]);
    expect(after.sky.heaps.depthM).toBeLessThanOrEqual(before.sky.heaps.depthM);
    expect(after.sky.sheets.map(({ baseM, topM, cover }) => [baseM, topM, cover])).toEqual(before.sky.sheets.map(({ baseM, topM, cover }) => [baseM, topM, cover]));
  }
});
