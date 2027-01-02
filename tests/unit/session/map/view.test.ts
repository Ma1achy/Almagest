import { expect, it } from 'vitest';
import { findPlace } from '../../../../src/app/measure/routes/places.dev';
import { USUAL_UNIVERSE } from '../../../../src/core/random/universe';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import map from '../../../../src/session/map/plug';
import type { MapPicture } from '../../../../src/session/map/gives';
import { askBare } from '../../../../src/ui/agent/serve.dev';
import { wordsOf } from '../../../../src/ui/verbs.mjs';
import { placeKey } from '../../../../src/universe/address/place-key';
import { keyOf } from '../../../../src/universe/catalogue';
import { sessionFor } from '../../engine/render/frame/session';
import { valueOf } from '../../names/value';

it('projects the advertised catalogue system and its benchmark planet', async () => {
  const { galaxy, star, body } = valueOf(findPlace('ground')).where;
  const address = placeKey({ galaxy: keyOf(galaxy), star: star!.in });
  const session = sessionFor(USUAL_UNIVERSE, defaultCamera());
  const { value } = await askBare(session, wordsOf(map.verbs[0]!.example)) as { value: MapPicture };
  expect(value.address).toBe(address);
  expect(value.marks).toEqual(expect.arrayContaining([
    expect.objectContaining({ kind: 'star', depthM: expect.any(Number) }),
    expect.objectContaining({ address: address + '>' + body, kind: 'planet', xPx: expect.any(Number), yPx: expect.any(Number) }),
  ]));
  expect(value.paths.some(path => path.pointsM.length > 2)).toBe(true);
});
