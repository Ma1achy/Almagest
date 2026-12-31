import { expect, it } from 'vitest';
import type { Vector3 } from '../../../../../src/core/physics/light/sunlight';
import { buildWorldClimate, type ClimateRecord } from '../../../../../src/makers/land/climate';
import { gridOf } from '../../../../../src/makers/land/climate/grid';
import { CLIMATES } from './worlds';

const DAY = 86400, { terra, thinAir } = CLIMATES;
const lands = (d: Vector3) => 900 * Math.sin(3 * d[0] + 1) * Math.cos(2.5 * d[1] - d[2]) - 500;
// source: NASA planetary fact sheets
const venus: ClimateRecord = { ...terra, radiusM: 6.052e6, gravityMS2: 8.87, pressurePa: 9.2e6, heatCapacityJKgK: 1180, gasConstantJKgK: 188.9, lapseKM: 0.008, hasWater: false, life: false,
  warmth: { greenhouse: 2.9 }, sky: { ...terra.sky, yearS: 224.7 * DAY, spinS: 243 * DAY, spinWay: -1, tiltRad: 0.045, suns: [{ fluxWm2: 2601, teffK: 5772, companion: false }] } };
const titan: ClimateRecord = { ...terra, radiusM: 2.575e6, gravityMS2: 1.352, pressurePa: 146700, gasConstantJKgK: 296, lapseKM: 0.001, hasWater: false, life: false,
  warmth: { greenhouse: 1 }, sky: { ...terra.sky, yearS: 29.46 * 365.25 * DAY, spinS: 15.95 * DAY, tiltRad: 0.466, suns: [{ fluxWm2: 14.8, teffK: 5772, companion: false }] } };

function meanWindMS(record: ClimateRecord, within: (latRad: number) => boolean = () => true) {
  const { solution: { cellsAFace, windEastMS, windNorthMS } } = buildWorldClimate(record, lands), grid = gridOf(cellsAFace);
  let sum = 0, all = 0;
  windEastMS.forEach((east, month) => east.forEach((x, i) => {
    if (!within(grid.lat[i]!)) return;
    sum += grid.area[i]! * Math.hypot(x, windNorthMS[month]![i]!);
    all += grid.area[i]!;
  }));
  return sum / all;
}

// source: Archer and Jacobson 2005, 6.6 m/s over the sea and 3.3 over land at 10 m; Hess and others 1977, 2 to 7 m/s at the Viking landers; Marov and others 1973, 0.3 to 1.3 m/s at the ground of Venus; Bird and others 2005, under 1 m/s low over Titan
it.each([['the Earth', terra, 4, 9], ['Mars', thinAir, 2, 9], ['Venus', venus, 0.1, 2], ['Titan', titan, 0.02, 1]] as const)('blows over %s as strongly as was measured', (_, record, least, most) => {
  const wind = meanWindMS(record);
  expect(wind).toBeGreaterThan(least);
  expect(wind).toBeLessThan(most);
});

it('has no gale along the equator, where a coarse grid has belts with no cell', () => {
  expect(meanWindMS(terra, lat => Math.abs(lat) < 0.17)).toBeLessThan(2 * meanWindMS(terra));
});
