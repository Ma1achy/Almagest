import { expect, it } from 'vitest';
import { atOnce } from '../../../../../src/core/workers/steps';
import { gridOf } from '../../../../../src/makers/land/climate/grid';
import { makeState } from '../../../../../src/makers/land/climate/solve/state';
import { runYears } from '../../../../../src/makers/land/climate/solve/years';
import { CLIMATES } from './worlds';

it('returns the annual fluxes without changing the shape of the cell state', () => {
  const n = 8, cells = gridOf(n).c;
  const state = makeState(CLIMATES.terra, 1, n, new Float32Array(cells), new Float32Array(cells).fill(100), new Float32Array(cells).fill(1));
  const fields = Object.keys(state);
  const year = atOnce(runYears(state, 2, true));
  expect(Object.keys(state)).toEqual(fields);
  expect(state).not.toHaveProperty('balance');
  expect(state).not.toHaveProperty('olrVal');
  expect(Number.isFinite(year.returnHeatWm2)).toBe(true);
  expect(Number.isFinite(year.radiationBalanceWm2)).toBe(true);
  expect(year.budget.seaRain).toBeGreaterThan(0);
});
