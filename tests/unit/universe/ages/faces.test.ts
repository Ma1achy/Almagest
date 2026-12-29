import { expect, it } from 'vitest';
import { findPlace } from '../../../../src/app/measure/routes/places.dev';
import ages from '../../../../src/session/ages/plug';
import history from '../../../../src/universe/ages/plug';
import { facesFor } from '../../../../src/session/plug/faces';
import { plugFaults } from '../../../../src/session/plug/register';
import { placeKey, WHOLE_UNIVERSE } from '../../../../src/universe/address/place-key';
import { keyOf } from '../../../../src/universe/catalogue';
import { momentAtCosmicGyr } from '../../../../src/universe/ages/cosmic-time';
import { NONE } from '../../../../src/universe/common';
import { YEAR_STEPS } from '../../../../src/universe/time/clock';
import { valueOf } from '../../names/value';

const address = '9/-7/7/-12/1';
const listener = { id: 'test of ages', name: 'Ages', ticket: 'ages', reads: ['ages', 'history'] } as const;
const listen = (seed: number) => facesFor([ages, history], { seed, how: NONE })(listener);

it('opens ages and history for a galaxy by its canonical address and seed', async () => {
  const take = listen(1);
  expect(plugFaults([ages, history])).toEqual([]);
  const agesFace = valueOf(await take('ages')), historyFace = valueOf(await take('history'));
  const now = { address, moment: 0n }, before = { ...now, moment: -YEAR_STEPS };
  const galaxy = valueOf(await agesFace.of(now));
  expect(galaxy.phase).toBe('dying');
  expect(galaxy.born).toBeLessThan(before.moment);
  const past = valueOf(await historyFace.of(before));
  expect(past.between(galaxy.born!, galaxy.born! + 1n)).toEqual([
    expect.objectContaining({ what: 'born', moment: galaxy.born, why: expect.any(String) }),
  ]);
  expect(past.between(galaxy.born! - 1n, galaxy.born!)).toEqual([]);
  const verb = valueOf(await history.verbs[0]!.answer({ seed: 1, how: NONE, moment: 0n, address: null, args: [address], flags: {}, take }));
  expect(verb).toMatchObject({ address, dates: expect.arrayContaining([{ what: 'born', moment: String(galaxy.born), fromNowGyr: expect.any(Number), why: expect.any(String) }]) });
  const secondSeed = valueOf(await listen(2)('ages'));
  expect(await secondSeed.of(now)).not.toEqual(await agesFace.of(now));
  expect(valueOf(await agesFace.of(now))).toEqual(galaxy);
});

it('resolves a seeded star and its world by canonical address independently of seek order', async () => {
  const { where, seed } = valueOf(findPlace('planet'));
  const galaxy = keyOf(where.galaxy);
  const address = placeKey({ galaxy, star: where.star!.in, body: where.body });
  const take = listen(seed), face = valueOf(await take('ages'));
  const today = valueOf(await face.of({ address, moment: 0n }));
  expect(today.body?.id).toBe(where.body);
  const before = valueOf(await face.of({ address, moment: today.born! - YEAR_STEPS }));
  expect(before.phase).toBe('not yet');
  const result = await ages.verbs[0]!.answer({ seed, how: NONE, moment: 0n, address: null, args: ['place', address], flags: { moment: String(today.born! - YEAR_STEPS) }, take });
  expect(valueOf(result)).toMatchObject({ address, phase: 'not yet' });
  expect(valueOf(await face.of({ address, moment: 0n }))).toEqual(today);
});

it('reports malformed addresses and missing stars', async () => {
  const face = valueOf(await listen(1)('ages'));
  expect(await face.of({ address: 'bad address', moment: 0n }))
    .toMatchObject({ ok: false, error: { kind: 'nothing-there' } });
  expect(await face.of({ address: placeKey({ galaxy: address, star: [8, 12, 3, 0, 0xffffffff], body: 'A1' }), moment: 0n }))
    .toMatchObject({ ok: false, error: { kind: 'nothing-there' } });
});

it('answers ages and history for the universe from before first light until today', async () => {
  const take = listen(1), agesFace = valueOf(await take('ages')), historyFace = valueOf(await take('history'));
  const address = WHOLE_UNIVERSE, early = momentAtCosmicGyr(.0001);
  const asked = { address, moment: early };
  const plasma = valueOf(await agesFace.of(asked));
  expect(plasma.stage).toBe('opaque plasma');
  const present = valueOf(await agesFace.of({ address, moment: 0n }));
  expect(present.stage).toBe('after the first stars');
  expect(present.cosmic?.scaleFactor).toBe(1);
  const dates = valueOf(await historyFace.of(asked)).between(early, 0n);
  expect(dates.map(date => date.what)).toEqual(['First light', 'First stars']);
  expect(dates).toEqual(valueOf(await historyFace.of({ address, moment: 0n })).between(early, 0n));
});
