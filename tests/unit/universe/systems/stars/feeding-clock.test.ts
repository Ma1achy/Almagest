import { expect, it } from 'vitest';
import { draw } from '../../../../../src/core/random/chain';
import { seconds, steps } from '../../../../../src/universe/time/clock';
import { feedsOf, pairSystem } from '../../../../../src/universe/systems/stars/feeding/record';
import { DAY } from '../../../../../src/universe/systems/record';

it('keeps the feeding disc’s exact clock phase on either side of an outburst far from the epoch', () => {
  const seed = 7;
  const system = pairSystem({ seed, mass: 1.36, age: 0, metals: 0, compact: 'dwarf-nova' });
  const [eater, keptGiver] = system.bodies;
  const giver = { ...keptGiver!, feeds: { to: eater!.id, rate: keptGiver!.feeds!.rate } };
  const spanS = (25 + 40 * draw(seed, 'feeding.recur')) * DAY;
  const phaseStartS = -spanS * draw(seed, 'feeding.from');
  const repeats = (1n << 40n) * steps(spanS);
  const through = (time: bigint) => feedsOf(eater!, giver, giver.day, seed, seconds(time), time).through;

  let low = phaseStartS, high = phaseStartS + 2 * DAY;
  const quiet = through(steps(low));
  expect(through(steps(high))).toBeGreaterThan(quiet);
  while (high - low > 1) {
    const between = (low + high) / 2;
    if (through(steps(between)) === quiet) low = between;
    else high = between;
  }
  const before = steps(low - 1), after = steps(high + 1);
  expect(seconds(repeats + before)).toBe(seconds(repeats + after));
  expect(through(repeats + before)).toBe(through(before));
  expect(through(repeats + after)).toBe(through(after));
  expect(through(before)).toBeLessThan(through(after));
});
