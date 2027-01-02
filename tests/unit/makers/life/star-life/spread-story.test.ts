import { expect, it } from 'vitest';
import { outbreak, reachPc } from '../../../../../src/makers/life/star-life/spread/outbreak';
import { LAW, OWNERS, type RuleStar } from '../../../../../src/makers/life/star-life/rules';
import { PHYSICS } from '../../../../../src/makers/life/star-life/constants';
import { SOL } from '../../../../../src/makers/life/star-life/system';

const at = (id: number, x: number, over: Partial<RuleStar> = {}): RuleStar => ({ ...SOL, id, x, y: 0, z: 0, ...over });
const chain = [at(1, 0), at(2, 1), at(3, 2), at(4, 3)];
const years = (stars: readonly RuleStar[]) => [...outbreak(stars, chain[0]!, 0, 5, OWNERS).courses].sort(([a], [b]) => a - b).map(([id, course]) => [id, course.t0]);

it('every star that asks hears the same story, however far round it each looked', () => {
  const beyond = [at(8, LAW.far + 40, { L: 5000 }), at(9, -(LAW.far + 40), { L: 5000 })];
  expect(years([...chain, ...beyond])).toEqual(years(chain));
  expect(years(chain).length).toBe(chain.length);
});

it('stops at a gap wider than a flight, and passes over a star with no carbon world', () => {
  const gapPc = 9 * PHYSICS.lightYearM / PHYSICS.parsecM;
  expect(reachPc(SOL, OWNERS)).toBeLessThan(gapPc);
  expect(years([at(1, 0), at(2, gapPc)]).map(([id]) => id)).toEqual([1]);
  expect(years([at(1, 0), at(2, 1, { worlds: [] }), at(3, 2)]).map(([id]) => id)).toEqual([1, 3]);
});
