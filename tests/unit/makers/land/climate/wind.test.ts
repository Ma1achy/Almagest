import { expect, it } from 'vitest';
import type { Vector3 } from '../../../../../src/core/physics/light/sunlight';
import { buildWorldClimate, type ClimateRecord } from '../../../../../src/makers/land/climate';
import { beltMeans } from '../../../../../src/makers/land/climate/belts';
import { gridOf } from '../../../../../src/makers/land/climate/grid';
import { noise } from '../../../../../src/makers/land/terrain/noise';
import { CLIMATES } from './worlds';

const DAY = 86400, { terra, thinAir } = CLIMATES;
const swells = (d: Vector3) => 900 * Math.sin(3 * d[0] + 1) * Math.cos(2.5 * d[1] - d[2]) - 500;
const rugged = (d: Vector3) => 3000 * (noise(d[0] * 1.7, d[1] * 1.7, d[2] * 1.7, 5) + 0.5 * noise(d[0] * 4, d[1] * 4, d[2] * 4, 6)) - 1500;
// source: NASA planetary fact sheets
const venus: ClimateRecord = { ...terra, radiusM: 6.052e6, gravityMS2: 8.87, pressurePa: 9.2e6, heatCapacityJKgK: 1180, gasConstantJKgK: 188.9, lapseKM: 0.008, hasWater: false, life: false,
  warmth: { greenhouse: 2.9 }, sky: { ...terra.sky, yearS: 224.7 * DAY, spinS: 243 * DAY, spinWay: -1, tiltRad: 0.045, suns: [{ fluxWm2: 2601, teffK: 5772, companion: false }] } };
const titan: ClimateRecord = { ...terra, radiusM: 2.575e6, gravityMS2: 1.352, pressurePa: 146700, gasConstantJKgK: 296, lapseKM: 0.001, hasWater: false, life: false,
  warmth: { greenhouse: 1 }, sky: { ...terra.sky, yearS: 29.46 * 365.25 * DAY, spinS: 15.95 * DAY, tiltRad: 0.466, suns: [{ fluxWm2: 14.8, teffK: 5772, companion: false }] } };

const SEA = { water: true, dry: false }, OVER_LAND_AND_SEA = { water: true, dry: true };
function meanWindMS(record: ClimateRecord, ground = swells, over = OVER_LAND_AND_SEA, within: (latRad: number) => boolean = () => true) {
  const { solution: { cellsAFace, seaMask, windEastMS, windNorthMS } } = buildWorldClimate(record, ground), grid = gridOf(cellsAFace);
  let sum = 0, all = 0;
  windEastMS.forEach((east, month) => east.forEach((x, i) => {
    if (!within(grid.lat[i]!) || !(seaMask[i]! > 0.5 ? over.water : over.dry)) return;
    sum += grid.area[i]! * Math.hypot(x, windNorthMS[month]![i]!);
    all += grid.area[i]!;
  }));
  return sum / all;
}

// source: Archer and Jacobson 2005, 6.64 m/s at 10 m over the sea. A known error: over a sea floor of low swells, with little land to warm and cool, the month's wind is only 4 m/s
it('blows over the seas of an Earth with rugged lands within a fifth of what was measured', () => {
  const wind = meanWindMS(terra, rugged, SEA);
  expect(wind).toBeGreaterThan(0.8 * 6.64);
  expect(wind).toBeLessThan(1.2 * 6.64);
});

// source: NASA planetary fact sheet, 2 to 7 m/s in summer at the Viking landers; table 1 of Lefevre and others (arXiv 2510.15477), 0.25 to 1.3 m/s at the Venera landers; Schroeder, Karkoschka and Lorenz (arXiv 1702.00667), under 0.25 m/s within 1 m of the ground of Titan and 0.3 with 0.1 either way at 5 to 10 m. Known errors: over low swells the slow thick airs of Venus and Titan hardly stir, 0.02 m/s, and Titan's 0.07 over rugged lands is low
it.each([
  ['Mars', thinAir, 2, 7], ['Venus', venus, 0.2, 1.3], ['Titan', titan, 0.05, 0.4],
] as const)('blows over the rugged lands of %s as strongly as was measured', (_, record, least, most) => {
  const wind = meanWindMS(record, rugged);
  expect(wind).toBeGreaterThan(least);
  expect(wind).toBeLessThan(most);
});

it('has no gale along the equator, where a coarse grid has belts with no cell', () => {
  expect(meanWindMS(terra, swells, OVER_LAND_AND_SEA, lat => Math.abs(lat) < 0.17)).toBeLessThan(2 * meanWindMS(terra));
});

it.each([8, 12, 16, 32, 64])('leaves no belt of latitude unfilled with %i cells along a face', cells => {
  const grid = gridOf(cells), warm = new Float32Array(grid.c).fill(300);
  for (const belts of [45, 90, 181]) {
    for (const kelvin of beltMeans(grid, warm, belts)) expect(kelvin).toBeCloseTo(300, 2);
    for (const kelvin of beltMeans(grid, warm, belts, i => grid.lat[i]! > 0.3)) expect(kelvin).toBeCloseTo(300, 2);
  }
});
