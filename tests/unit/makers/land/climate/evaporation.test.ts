import { expect, it } from 'vitest';
import { gridOf } from '../../../../../src/makers/land/climate/grid';
import { emptyBudget, makeState, SOIL_CAPACITY_KGM2 } from '../../../../../src/makers/land/climate/solve/state';
import { waterMonth } from '../../../../../src/makers/land/climate/solve/water';
import { CLIMATES } from './worlds';

it('evaporates wet land only when net radiation supplies energy', () => {
  const n = 4;
  const { c } = gridOf(n);
  const sea = new Float32Array(c);
  sea[2] = 1;
  const record = CLIMATES.terra;
  const state = makeState(record, 1, n, new Float32Array(c), new Float32Array(c), sea);
  state.t[0]!.fill(290);
  state.cloud[0]!.fill(0);
  state.sunMu[0]!.fill(0.5);
  state.sunF[0]!.set([100, 300]);
  const soil = new Float32Array(c).fill(SOIL_CAPACITY_KGM2);

  waterMonth(state, 0, record.sky.yearS / 12, new Float32Array(c), soil, new Float32Array(c),
    emptyBudget(), record.radiusM ** 2, true, new Float32Array(c));

  expect(state.pet[0]![0]).toBe(0);
  expect(state.evap[0]![0]).toBe(0);
  expect(state.pet[0]![1]).toBeGreaterThan(0);
  expect(state.evap[0]![1]).toBeGreaterThan(0);
});
