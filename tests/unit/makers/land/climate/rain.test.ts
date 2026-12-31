import { expect, it } from 'vitest';
import type { Vector3 } from '../../../../../src/core/physics/light/sunlight';
import { gridOf, type ClimateRecord } from '../../../../../src/makers/land/climate';
import { solveClimate } from '../../../../../src/makers/land/climate/solve';
import { noise } from '../../../../../src/makers/land/terrain/noise';
import { CLIMATES } from './worlds';

const hills = (d: Vector3) => 1500 * (noise(d[0] * 1.7, d[1] * 1.7, d[2] * 1.7, 5) + 0.5 * noise(d[0] * 3, d[1] * 3, d[2] * 3, 6)) - 300;
const rugged = (d: Vector3) => 3000 * (noise(d[0] * 1.7, d[1] * 1.7, d[2] * 1.7, 5) + 0.5 * noise(d[0] * 4, d[1] * 4, d[2] * 4, 6)) - 1500;
const light: ClimateRecord = { ...CLIMATES.terra, radiusM: 3.6e6, gravityMS2: 4.1, pressurePa: 33000 };

it.each([['the Earth', CLIMATES.terra], ['a small light world', light]] as const)('piles no rain into single cells as the grid of %s gets finer', (_, record) => {
  const most = [16, 32].map(n => Math.max(...solveClimate(record, hills, { n }).annualRainMYr));
  expect(most[1]! / most[0]!).toBeLessThan(1.3);
  expect(most[1]!).toBeLessThan(12);
});

// source: Rodell and others 2015, 403,500 km3 of rain and 449,400 of evaporation a year over 361 million km2 of sea
it('gives the seas of an Earth the rain and the evaporation that were measured, within a fifth', () => {
  const { cellsAFace, seaMask, rainKgM2S, evapKgM2S } = solveClimate(CLIMATES.terra, rugged), grid = gridOf(cellsAFace);
  const metres = (months: readonly Float32Array[]) => {
    let sum = 0, area = 0;
    for (const month of months) month.forEach((x, i) => { if (seaMask[i]! > 0.5) { sum += x * 31557.6 * grid.area[i]!; area += grid.area[i]!; } });
    return sum / area;
  };
  for (const [ours, measured] of [[metres(rainKgM2S), 1.118], [metres(evapKgM2S), 1.245]] as const) expect(Math.abs(ours / measured - 1)).toBeLessThan(0.2);
});
