import { expect, it } from 'vitest';
import { gridOf } from '../../../../../src/makers/land/climate/grid';
import { emptyBudget, makeState, SOIL_CAPACITY_KGM2 } from '../../../../../src/makers/land/climate/solve/state';
import { waterMonth } from '../../../../../src/makers/land/climate/solve/water';
import { CLIMATES } from './worlds';

it('debits heat entering the ground and credits heat released from it in the land evaporation budget', () => {
  const n = 4;
  const { c } = gridOf(n);
  const sea = new Float32Array(c);
  sea[3] = 1;
  const record = CLIMATES.terra;
  const state = makeState(record, 1, n, new Float32Array(c), new Float32Array(c), sea);
  state.t[0]!.fill(290);
  state.cloud[0]!.fill(0);
  state.sunMu[0]!.fill(0.5);
  state.sunF[0]!.fill(500);
  const soil = new Float32Array(c).fill(SOIL_CAPACITY_KGM2);
  const groundHeatWm2 = new Float32Array(c);
  groundHeatWm2.set([0, 30, -30]);

  waterMonth(state, 0, record.sky.yearS / 12, new Float32Array(c), soil, new Float32Array(c),
    emptyBudget(), record.radiusM ** 2, true, groundHeatWm2);

  // source: Priestley–Taylor (1972), potential evaporation linear in net radiation less ground heat flux.
  const pet = state.pet[0]!;
  expect(pet[1]).toBeLessThan(pet[0]!);
  expect(pet[2]).toBeGreaterThan(pet[0]!);
  expect((pet[2]! - pet[0]!) / (pet[0]! - pet[1]!)).toBeCloseTo(1, 5);
});
