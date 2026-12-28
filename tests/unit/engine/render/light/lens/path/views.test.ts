import { expect, it } from 'vitest';
import { pathReading } from '../../../../../../../src/engine/render/light/lens/path/view.dev';
import { pathHole, trace, DENSE, TRUE, unit } from '../../../../../../../src/engine/simulate/light/lens/path';

it('reports the path twin’s steps, turn and direction, and leaves captured errors unreported', () => {
  const masses = [pathHole([0,0,-1000], 1)];
  const way = unit([.04,0,-1]);
  const actual = pathReading(way, masses, true);
  const twin = trace([0,0,0], way, masses, DENSE);
  expect(DENSE.dense).toBeGreaterThan(0);
  expect(TRUE.tolerance).toBeLessThan(DENSE.tolerance!);
  const fine = trace([0,0,0], way, masses, TRUE);
  const last = twin.legs.at(-1)!.d, reference = fine.legs.at(-1)!.d;
  const chord = Math.hypot(...last.map((v, i) => v - reference[i]!));
  expect(actual.errorRad).toBe(2 * Math.asin(chord / 2));
  expect(actual.last).toEqual(twin.legs.at(-1)?.d);
  expect(actual.steps).toBe(twin.steps);
  expect(actual.length).toBeGreaterThan(1000);
  expect(actual.turns).toBeGreaterThan(0);
  expect(actual.errorRad).toBeLessThan(.01);
  expect(pathReading([0,0,-1], masses, true).errorRad).toBeNaN();
});
