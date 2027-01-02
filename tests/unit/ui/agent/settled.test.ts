import { expect, it } from 'vitest';
import { lateness, settled } from '../../../../src/ui/agent/settled';
import { DatedLands } from '../../../../src/session/star-systems/lands';
import { succeeded } from '../../../../src/core/result';
import type { WorldLand } from '../../../../src/makers/land/planet-sites/living/gives';
import type { BareSession } from '../../../../src/session/index';

const refining = (lightRounds: number, more: object = {}) => ({
  changed: true, uncapped: false, gpu: { faults: {}, adapter: { info: { architecture: 'swiftshader' } } },
  flat: { answer: { reading: { late: [] } }, numbers: { late: 1, lightRounds }, waiting: true, choosing: false, adapting: false, ...more },
}) as unknown as BareSession;

it('takes a picture once every pixel has its rays, though its light is still refined', async () => {
  expect(lateness(refining(0), 1)).toEqual({ busy: true, late: ['picture work'] });
  expect(lateness(refining(1), 1)).toEqual({ busy: false, late: [] });
  expect(lateness(refining(3), 4).busy).toBe(true);
  expect(lateness(refining(64)).busy, 'the chip waits for every round').toBe(true);
  expect(await settled(refining(1), { turn: async () => {} }, 1000)).toEqual({ ok: true, value: true });
});

it('still waits for what is being chosen or has not come', () => {
  expect(lateness(refining(2, { choosing: true }), 1).busy).toBe(true);
  expect(lateness(refining(2, { answer: { reading: { late: ['ground a'] } } }), 1).late).toEqual(['ground a']);
});

it('says what is late while the land of a world just reached is still being read, though the frame has asked for no ground', async () => {
  let give!: () => void;
  const lands = new DatedLands(() => new Promise(done => { give = () => { done(succeeded({} as WorldLand)); }; }), () => {});
  const arrived = { ...refining(1), travel: { stars: lands } } as unknown as BareSession;
  expect(lateness(arrived, 1).late).toEqual([]);
  expect(lands.in('10/273/448/247/0>11/0/0/0/39', 0n)!('A1')).toBeUndefined();
  expect(lateness(arrived, 1).late).toEqual(['land 10/273/448/247/0>11/0/0/0/39>A1']);
  give();
  await new Promise(done => { setTimeout(done, 0); });
  expect(lateness(arrived, 1).late).toEqual([]);
});
