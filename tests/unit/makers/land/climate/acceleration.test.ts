import { expect, it } from 'vitest';
import { AnnualStore } from '../../../../../src/makers/land/climate/solve/annual';
import { solveClimate } from '../../../../../src/makers/land/climate/solve';
import { CLIMATES } from './worlds';

it('finds the fixed point of a halving annual error and keeps an unchanged store there', () => {
  const field = Float32Array.of(0);
  const store = new AnnualStore(field, Float32Array.of(1), 0, 100);
  for (let year = 0; year < 2; year++) {
    field[0] = (field[0]! + 80) / 2;
    store.advance();
  }
  expect(field[0]).toBe(80);
  store.advance();
  expect(field[0]).toBe(80);
});

it('lets the annual map cross the freezing point but keeps the extrapolation on its side', () => {
  const field = Float32Array.of(280, 280);
  const store = new AnnualStore(field, Float32Array.of(1, 1), 0, 300, { sea: Float32Array.of(1, 0), freezingK: 273 });
  field.fill(276);
  store.advance();
  field.fill(274);
  store.advance();
  expect([...field]).toEqual([274, 272]);
  field.fill(271);
  store.advance();
  expect(field[0]!).toBeLessThan(273);
});

it('keeps acceleration opt-in and books the water of the last physical year', () => {
  const elevationM = ([x]: readonly number[]) => x! * 1000;
  const record = CLIMATES.terra;
  const ordinary = solveClimate(record, elevationM, { n: 8 });
  const trial = solveClimate(record, elevationM, { n: 8, accelerate: true });
  expect(trial.meanTempK).not.toEqual(ordinary.meanTempK);
  expect(solveClimate(record, elevationM, { n: 8, accelerate: false })).toEqual(ordinary);
  const b = trial.budget;
  const rain = b.landRain + b.seaRain;
  // source: seasonal water conservation bounds in session/world-fields/climate/index.test.ts.
  expect(Math.abs((b.landEvap + b.seaEvap - rain - b.airChange) / rain)).toBeLessThan(1e-5);
  expect(Math.abs((b.landRain - b.landEvap - b.runoff - b.groundChange - b.iceGrowth) / b.landRain)).toBeLessThan(0.02);
});
