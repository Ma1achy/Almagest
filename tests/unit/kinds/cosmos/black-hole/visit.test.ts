import { expect, it, vi } from 'vitest';
import { BareSteer } from '../../../../../src/app/flight/steer';
import { recovery } from '../../../../../src/app/storage/recovery';
import { failed, succeeded } from '../../../../../src/core/result';
import { cameraEye } from '../../../../../src/engine/render/camera/flight/state';
import holes from '../../../../../src/kinds/cosmos/black-hole/plug';
import { heartAddress } from '../../../../../src/kinds/cosmos/black-hole/heart';
import galaxy from '../../../../../src/makers/cosmos/galaxy/laws/plug';
import stars from '../../../../../src/makers/cosmos/galaxy/subsystems/stars/plug';
import { FarStars } from '../../../../../src/search/distance/far';
import { FieldSource, fieldSite } from '../../../../../src/search/field/site';
import { BareSession } from '../../../../../src/session';
import ages from '../../../../../src/session/ages/plug';
import type { Visit } from '../../../../../src/session/plug/contract';
import { facesFor } from '../../../../../src/session/plug/faces';
import { openAddress } from '../../../../../src/session/workers/address';
import { placeKey, placeParts } from '../../../../../src/universe/address/place-key';
import { NONE } from '../../../../../src/universe/common';
import { valueOf } from '../../../names/value';

const universe = { seed: 1, how: NONE };
const take = facesFor([holes, galaxy, ages, stars], universe)(holes);

it('flies the bare camera to the heart, the lone remnant and its binary neighbour', async () => {
  const at = '10/273/448/247/0';
  const destination = { ...universe, at };
  const { opened, sky } = valueOf(await openAddress(destination));
  const far = new FarStars(sky, universe.seed);
  const session = new BareSession({} as HTMLCanvasElement, destination, vi.fn(), recovery(undefined));
  const steer = new BareSteer(session);
  session.orbitIn({ frame: opened.frames.scene, params: opened.params }, false);
  const visit: Visit = {
    camera: () => structuredClone(session.camera), look: camera => Object.assign(session.camera, camera),
    change: vi.fn(), setMoment: vi.fn(),
    async go(address) {
      const place = valueOf(placeParts(address));
      expect(place.galaxy).toBe(at);
      if (!place.star) return succeeded(undefined);
      const star = valueOf(far.point({ level: 10, cell: [273, 448, 247], path: [0] }, place.star)).star;
      const trip = await session.visit();
      trip.stars.open({ ...star, star: true, mass: star.massSun });
      await trip.stars.ready;
      if (!steer.go(place.body!)) return failed({ kind: 'nothing-there', what: 'body', address });
      steer.finishCourse();
      return succeeded(undefined);
    },
  };
  const ask = { ...universe, moment: 0n, take, visit, args: [], flags: { go: 'yes' }, address: heartAddress(at) };
  const verb = holes.verbs[0]!;
  expect(await verb.answer(ask)).toMatchObject({ ok: true });
  expect(session.camera.aim).toEqual([0, 0, 0]);
  const distance = Math.hypot(...cameraEye(session.camera));
  expect(distance).toBeGreaterThan(0);
  expect(distance).toBeLessThan(1);
  for (const [star, body] of [[[6, -1, 0, -1, 4126], 'A'], [[10, -1, 0, 1, 51], 'B']] as const) {
    const address = placeKey({ galaxy: at, star, body });
    const companions = body === 'A' ? [] : [placeKey({ galaxy: at, star, body: 'A' })];
    const survey = valueOf(await verb.answer({ ...ask, address: at, flags: { block: star.slice(0, 4).join(',') } }));
    if (!('holes' in survey)) return expect.unreachable();
    const target = survey.holes.find(hole => hole.address === address);
    expect(target).toMatchObject({ address, companions });
    const result = await verb.answer({ ...ask, address: target!.address });
    expect(result).toMatchObject({ ok: true, value: { holes: [{ address, companions, light: { eddington: 0 } }] } });
    expect(session.travel!.target).toBe(body);
    expect(session.travel!.stars.ball(body)?.temperatureK).toBe(0);
    expect(Math.hypot(...cameraEye(session.camera))).toBeGreaterThan(0);
  }
  session.leave();
}, 90000);

it('measures inverse square flux, explains the answer and checks the address', async () => {
  const ask = { ...universe, take, address: '9/-7/7/-12/1', moment: 0n };
  expect(await holes.doctor(ask, take)).toMatchObject({ state: 'healthy' });
  const verb = holes.verbs[0]!;
  expect(await verb.answer({ ...ask, args: [], flags: { why: 'yes' } })).toMatchObject({ ok: true, value: { why: expect.stringContaining('infall') } });
  expect(await verb.answer({ ...ask, args: [], flags: { go: 'maybe' } })).toMatchObject({ ok: false, error: { kind: 'usage' } });
  const [field] = await holes.fields.open();
  const sample = valueOf(await field!.from!(ask, take));
  const host = new FieldSource(1).host({ ticks: '0' });
  const flux = (x: number) => Number(sample(fieldSite(host, { discKpc: [x, 0, 0] })));
  expect(flux(1) / flux(2)).toBeCloseTo(4);
}, 30000);
