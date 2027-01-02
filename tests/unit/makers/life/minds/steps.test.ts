import { expect, it } from 'vitest';
import { HORSE_MIND } from '../../../../../src/makers/life/minds/bases';
import { SECOND } from '../../../../../src/universe/time/clock';
import { openPlace } from './plain-place';

const HOURS = [1n, 7n, 10n, 13n, 16n, 21n], STEPS = 40, HALF = SECOND / 2n;
const times = HOURS.flatMap(hour => Array.from({ length: STEPS }, (_, n) => hour * 3600n * SECOND + BigInt(n) * HALF));
const lived = (order: readonly bigint[]) => {
  const place = openPlace({ records: [HORSE_MIND] });
  return new Map(order.map(time => [time, place.groupAt(HORSE_MIND.id, 0, time).members.map(({ id, positionM, velocityMps, headingRad }) => ({ id, positionM, velocityMps, headingRad }))]));
};

it('moves a herd the same whether its seconds are asked for forward, backward or each alone', () => {
  const forward = lived(times), backward = lived([...times].reverse());
  expect([...forward.values()].some(members => members.some(({ velocityMps }) => velocityMps[0] !== 0))).toBe(true);
  for (const time of times) expect(backward.get(time)).toEqual(forward.get(time));
  for (const time of times.filter((_, n) => n % STEPS === STEPS / 2)) expect(lived([time]).get(time)).toEqual(forward.get(time));
});
