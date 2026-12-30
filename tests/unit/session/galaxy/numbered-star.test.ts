import { expect, it } from 'vitest';
import { BareSteer } from '../../../../src/app/flight/steer';
import { findPlace } from '../../../../src/app/measure/routes/places.dev';
import { scale } from '../../../../src/core/math/vec';
import { USUAL_UNIVERSE } from '../../../../src/core/random/universe';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { numberOf } from '../../../../src/names/number';
import { openAddress } from '../../../../src/session/workers/address';
import { STILL } from '../../../../src/ui/controls/pilot';
import { goToPlace } from '../../../../src/ui/flight/moves.dev';
import { placeKey } from '../../../../src/universe/address/place-key';
import { keyOf } from '../../../../src/universe/catalogue';
import { sessionFor } from '../../engine/render/frame/session';
import { valueOf } from '../../names/value';

it('flies by number to the catalogue world and reports an absent rank without moving the eye', async () => {
  const { galaxy, star, body } = valueOf(findPlace('ground')).where;
  const at = keyOf(galaxy);
  const opening = valueOf(await openAddress({ seed: USUAL_UNIVERSE, at })).opened;
  const session = sessionFor(USUAL_UNIVERSE, defaultCamera());
  session.orbitIn({ frame: opening.frames.scene, params: opening.params }, false);
  Object.assign(session.hosts, { flat: { answer: { reading: { late: [] } }, numbers: { late: 0 }, heldStars: () => [] } });
  session.uncapped = true;
  const steer = new BareSteer(session);
  const waits = { async turn() { steer.step(STILL, 1 / 60); } };
  const missing = [9, 1e6, 1e6, 1e6, 0] as const;
  const noStar = numberOf({ galaxy, star: { in: missing } })!;
  await expect(goToPlace(session, steer, waits, [noStar], 15))
    .rejects.toThrow(placeKey({ galaxy: at, star: missing }));
  expect(session.travel).toBeUndefined();

  const address = placeKey({ galaxy: at, star: star!.in });
  const { take } = await session.faces();
  const ages = valueOf(await take({ id: 'test-flight', name: 'Test flight', ticket: 'test', reads: ['ages'] })('ages'));
  const dated = valueOf(await ages.of({ address, moment: session.clock.now }));
  expect(dated.catalogue?.address).toBe(address);
  const number = numberOf({ galaxy, star, body })!;
  const flown = await goToPlace(session, steer, waits, [number], 15);
  expect(flown.after.star?.number).toBe(number);
  expect(flown.after.body).toBe(body);
  expect(session.travel?.stars.saved?.at).toEqual(scale(dated.catalogue!.atPc, 1 / opening.frames.scene.unitPc));
}, 60_000);
