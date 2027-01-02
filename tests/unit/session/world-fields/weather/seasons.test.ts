import { expect, it } from 'vitest';
import { summerAt, sunElevationRad } from '../../../../../src/makers/land/weather/sun';
import type { WeatherWorld } from '../../../../../src/makers/land/weather';
import { WATER_VAPOUR } from '../../../../../src/makers/land/weather';

it('keeps the same solstice phase while solar elevation follows a world’s own tilt', () => {
  const world: WeatherWorld = {
    seed: 7, radiusM: 6_371_000, gravityMS2: 9.81, lapseKM: 0.0065,
    surfacePressurePa: 101325, meanTemperatureK: 288, molarMassKg: 0.02897, heatCapacityJKgK: 1004,
    waterShare: 0.7, dustSupply: 0, landRoughnessM: 0.03, vapour: WATER_VAPOUR,
    sky: { yearS: 31_557_600, spinS: 86_164, spinWay: 1, eccentricity: 0, locked: false, tiltRad: 0, perihelionTurn: 0, yearTurn0: 0.25, noonTurn0: 0, suns: [] },
  };
  for (const tiltDeg of [0, 3, 60, 120]) {
    const tiltRad = tiltDeg * Math.PI / 180;
    const tilted = { ...world, sky: { ...world.sky, tiltRad } };
    expect(summerAt(tilted, 0n)).toBeCloseTo(1, 6);
    expect(sunElevationRad(tilted, [0, 0, 1], 0n)).toBeCloseTo(Math.asin(Math.sin(tiltRad)), 6);
  }
});
