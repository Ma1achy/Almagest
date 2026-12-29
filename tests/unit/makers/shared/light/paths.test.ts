import { expect, it } from 'vitest';
import type { Vec3 } from '../../../../../src/makers/shared/light/records';
import { solveRetardedDirect } from '../../../../../src/makers/shared/light/sources/travel';
import { seconds, steps, type Moment } from '../../../../../src/universe/time/clock';
import { valueOf } from '../../../names/value';

it('solves a path of light once for all colours, and again elsewhere or later', () => {
  let asked = 0;
  const star = (at: Moment): Vec3 => { asked++; return [1.5e11 + 3e4 * seconds(at), 0, 0]; };
  const first = valueOf(solveRetardedDirect([0, 0, 0], 0n, star));
  const once = asked;
  for (let bin = 0; bin < 80; bin++) expect(valueOf(solveRetardedDirect([0, 0, 0], 0n, star))).toBe(first);
  expect(asked).toBe(once);
  expect(valueOf(solveRetardedDirect([0, 1e9, 0], 0n, star)).distanceM).toBeGreaterThan(first.distanceM);
  expect(valueOf(solveRetardedDirect([0, 0, 0], steps(1e4), star)).distanceM).toBeGreaterThan(first.distanceM);
});
