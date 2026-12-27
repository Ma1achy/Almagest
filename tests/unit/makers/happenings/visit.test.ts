import { UniverseChanges } from '../../../../src/names/change/updates';
import { expect, it, vi } from 'vitest';
import { findPlace } from '../../../../src/app/bench/places';
import { resolveStar } from '../../../../src/search/far';
import { defaultCamera } from '../../../../src/core/camera/state';
import { PRESETS } from '../../../../src/makers/galaxy/presets/galaxies';
import type { BareSession } from '../../../../src/session/index';
import { BareTravel } from '../../../../src/session/flight/travel';
import { askBare } from '../../../../src/ui/agent/serve';
import { keyOf, openCatalogue } from '../../../../src/universe/catalogue/index';
import { UniverseClock } from '../../../../src/universe/time/clock';
import { NONE } from '../../../../src/universe/common';
import { flightFrames } from '../../../../src/universe/time/scene-frames';

it('tells an agent what happens where one is, asks the clock alone, and says what is not made yet', async () => {
  const camera = defaultCamera(320, 240), place = findPlace('ground'), star = resolveStar(place, openCatalogue({ seed: place.seed }), NONE)!;
  Object.assign(camera, { mode: 'fly', flyQuat: [0, 0, 0, 1], flyPos: [star.at[0], star.at[1], star.at[2] + 1] });
  const session = { camera, clock: new UniverseClock(), changes: new UniverseChanges({ seed: place.seed }), params: PRESETS.spiral, address: keyOf(place.where.galaxy), obs: { universeSeed: place.seed }, debug: {},
    flightFrames: () => (session.travel as BareTravel | undefined)?.flightFrames() ?? flightFrames(1), gpu: { bodies: null }, flat: undefined, markDirty: vi.fn(), travel: undefined as BareTravel | undefined };
  const ask = async (...words: string[]) => (await askBare(session as unknown as BareSession, ['happenings', ...words])).value;
  await expect(ask('now')).rejects.toThrow('Visit a star first');
  const trip = session.travel = new BareTravel(session as unknown as BareSession, place.seed);
  trip.stars.open({ ...star, star: true, mass: 1 });
  trip.choose(place.where.body!);
  const kinds = await ask('kinds');
  expect(kinds.kinds).toEqual(expect.arrayContaining(['nova', 'eclipse', 'fall', 'joining', 'formation']));
  expect((await ask('last', 'formation')).id).toContain('|birth:');
  const births = (await askBare(session as unknown as BareSession, ['births', 'why'])).value as { stage: string; reasons: string[] };
  expect(births.stage).toBe('finished');
  expect(births.reasons.length).toBeGreaterThan(1);
  expect(kinds.notIn.join()).toContain('the weather makes them');
  const next = await ask('next', 'fall'), again = await ask('next', 'fall');
  expect(again).toEqual(next); expect(next.inS).toBeGreaterThan(0);
  const span = await ask('span', String(next.inS + 1));
  expect(span.happenings.map((h: { id: string }) => h.id)).toContain(next.id);
  await expect(ask('next', 'storm')).rejects.toThrow('Nobody makes storm here yet');
  await expect(ask('span', 'soon')).rejects.toThrow('Give hour, day, year');
  expect(kinds.missing.join()).toContain('no crust is made');
}, 120_000);
