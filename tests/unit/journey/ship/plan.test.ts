import { expect, it } from 'vitest';
import { USUAL_UNIVERSE } from '../../../../src/core/random/universe';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { findPlace } from '../../../../src/app/measure/routes/places.dev';
import type { AddressedJourney, JourneyFix } from '../../../../src/journey/ship/gives';
import journey from '../../../../src/journey/ship/plug';
import { askBare } from '../../../../src/ui/agent/serve.dev';
import { parse, wordsOf } from '../../../../src/ui/verbs.mjs';
import { galaxyAddrKey } from '../../../../src/names/change/address';
import { placeKey } from '../../../../src/universe/address/place-key';
import { sessionFor } from '../../engine/render/frame/session';
import { valueOf } from '../../names/value';

it('plans the advertised orbit-to-orbit journey and reaches its named destination', async () => {
  const card = journey.verbs[0]!;
  const words = wordsOf(card.example), { args } = parse(words);
  const session = sessionFor(USUAL_UNIVERSE, defaultCamera());
  const benchmark = valueOf(findPlace('ground')).where;
  expect(args[1]).toBe(placeKey({ galaxy: galaxyAddrKey(benchmark.galaxy), star: benchmark.star!.in, body: benchmark.body }));
  const { value } = await askBare(session, words) as { value: { journey: AddressedJourney; arrival: JourneyFix } };
  expect(value).toMatchObject({
    journey: { from: { address: args[1] }, to: { address: args[2] }, pieces: expect.arrayContaining([expect.objectContaining({ kind: 'coast' })]) },
    arrival: { address: value.journey.reference, piece: 'coast' },
  });
  expect(value.arrival.outsideS).toBeGreaterThan(0);
  expect(value.arrival.aboardS).toBeGreaterThan(0);
});
