import { expect, it } from 'vitest';
import { lightSpeedMS } from '../../../../src/core/physics/constants';
import { ease } from '../../../../src/core/math/vec';
import { failed, succeeded } from '../../../../src/core/result';
import type { Take } from '../../../../src/universe/address/faces';
import { planJourney } from '../../../../src/journey/ship/plan';
import { along } from '../../../../src/journey/ship/record';
import { thrustLeg, warpLeg } from '../../../../src/journey/ship/powered';
import { journeyAt } from '../../../../src/journey/ship/sampling';
import { System } from '../../../../src/journey/worlds/system';
import { steps, YEAR_S } from '../../../../src/universe/time/clock';
import { valueOf } from '../../names/value';

const lightYearM = lightSpeedMS * YEAR_S;
const fromM = [0, 0, 0] as const;
const toM = [4.37 * lightYearM, 0, 0] as const;
const sys = new System([]);

it('burns halfway to the next star and brakes to rest with an independent aboard clock', () => {
  const planned = thrustLeg('interstellar', fromM, toM, 9.80665, 0);
  if (!planned.ok) throw new Error(planned.error.says);
  const piece = planned.value;
  const half = along(piece, piece.t1 / 2, sys);
  const end = along(piece, piece.t1, sys);
  expect(piece.t1 / YEAR_S).toBeCloseTo(6.0, 1);
  expect(end.aboard! / YEAR_S).toBeCloseTo(3.6, 1);
  expect(half.r[0] / lightYearM).toBeCloseTo(4.37 / 2, 12);
  expect(half.v[0]).toBeGreaterThan(lightSpeedMS * 0.9);
  expect(half.v[0]).toBeLessThan(lightSpeedMS);
  expect(end.r).toEqual(toM);
  expect(end.v[0]).toBe(0);
  expect(along(piece, piece.t1 / 2, sys)).toEqual(half);

  const back = thrustLeg('interstellar', toM, fromM, 9.80665, 0);
  if (!back.ok) throw new Error(back.error.says);
  expect(back.value.t1).toBe(piece.t1);
  expect(along(back.value, piece.t1, sys).r).toEqual(fromM);
});

it('uses equal clocks for an imagined warp and rejects invalid legs', () => {
  const planned = warpLeg('interstellar', fromM, toM, 100, 25);
  if (!planned.ok) throw new Error(planned.error.says);
  const piece = planned.value;
  expect(piece.imagined).toBe(true);
  expect(along(piece, 26, sys).r[0]).toBe(toM[0] * ease(.01));
  // source: the derivative of core/math/vec.ts ease at one percent of a 100-second leg.
  expect(along(piece, 26, sys).v[0]).toBe(toM[0] * 0.000029403);
  expect(along(piece, 75, sys)).toMatchObject({ r: [toM[0] / 2, 0, 0], aboard: 50 });
  expect(along(piece, 125, sys)).toMatchObject({ r: toM, v: [0, 0, 0], aboard: 100 });
  expect(warpLeg('interstellar', fromM, toM, 0, 25)).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
  expect(thrustLeg('interstellar', fromM, toM, 0, 0)).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
});

it('replays one record between star addresses and requires dated positions', async () => {
  const reference = '10/297/449/222/0';
  const from = { address: reference + '>14/11265/1/0/2', moment: steps(2 * YEAR_S) };
  const to = reference + '>14/11266/1/0/2';
  const order = { to, mode: 'burn' as const, accelerationMps2: 9.80665 };
  const take: Take = async face => failed({ kind: 'not-in-yet', face, asker: 'test' });
  expect(await planJourney(from, order, take, false)).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
  expect(await planJourney(from, { to, mode: 'warp', durationS: 100 }, take, false)).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
  const journey = valueOf(await planJourney(from, order, take, false, undefined, async () => succeeded({ reference, fromM, toM })));
  const end = from.moment + steps(journey.pieces[0]!.t1);
  const arrival = valueOf(journeyAt(journey, end));
  expect(journey.to.address).toBe(to);
  expect(arrival.positionM).toEqual(toM);
  expect(arrival.aboardS / YEAR_S).toBeCloseTo(3.6, 1);
  expect(arrival.outsideS / YEAR_S).toBeCloseTo(6.0, 1);
  expect(journey.dv).toBeGreaterThan(lightSpeedMS);
});
