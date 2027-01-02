import { expect, it } from 'vitest';
import { madeWorld } from '../../../../../src/makers/land/planet-sites/made';
import { column } from '../../../../../src/makers/land/terrain/relief/beds';
import { keep } from '../../../../../src/makers/land/terrain/landforms/store';

const visit = (seed: number) => ({
  moon: madeWorld('moon', 1737e3, seed),
  strata: column(seed),
  relief: keep(String(seed), () => Float32Array.of(seed)),
});

it('releases old worlds, strata and relief and rebuilds the same values on return', () => {
  const first = visit(1000);
  expect(visit(1000).moon).toBe(first.moon);
  for (let seed = 1001; seed <= 1016; seed++) visit(seed);
  const again = visit(1000);
  expect(again.moon === first.moon).toBe(false);
  expect(again.strata === first.strata).toBe(false);
  expect(again.relief === first.relief).toBe(false);
  expect(again.strata).toEqual(first.strata);
  expect(again.relief).toEqual(first.relief);
  const before = new Float64Array(64), after = before.slice();
  first.moon.broad([1, 0, 0], before);
  again.moon.broad([1, 0, 0], after);
  expect(after).toEqual(before);
});
