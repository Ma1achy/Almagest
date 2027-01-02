import { expect, it, vi } from 'vitest';
import { succeeded } from '../../../src/core/result';
import * as jobs from '../../../src/engine/run/jobs/index';
import { ExpectedPlaces, placesIn, worldsKnown, worldsToExpect } from '../../../src/session/expected';
import '../../../src/session/flight/address';
import { placeParts } from '../../../src/universe/address/place-key';
import { laidSystem } from '../../../src/universe/systems/laid';

it('reads a whole address in what is typed into Find or behind a command of the console, and none in half of one', () => {
  const world = '10/273/448/247/0>11/0/0/0/39>A1', worlds = (text: string) => placesIn(text).filter(({ address }) => { const parts = placeParts(address); return parts.ok && !!parts.value.body; });
  expect(worlds(world)).toContainEqual({ address: world, flags: {} });
  expect(worlds(`go ${world} --spot=1,2 --height=2`)).toContainEqual({ address: world, flags: { spot: '1,2', height: '2' } });
  expect(worlds('go 10/273/448/247/0>11/0')).toEqual([]);
  expect(worlds('ocean world')).toEqual([]);
});

const body = (id: string, kind: 'star' | 'planet' | 'moon', make: 'rock' | 'giant', radius: number) => ({ id, kind, make, radius }) as never;

it('expects the worlds with ground of a star, the widest first', () => {
  expect(worldsToExpect([body('A', 'star', 'rock', 7e8), body('A1', 'planet', 'rock', 4e6), body('A2', 'planet', 'giant', 7e7), body('A3', 'planet', 'rock', 7e6)])).toEqual(['A3', 'A1']);
});

it('makes the land of the worlds of a star that was chosen', async () => {
  const land: string[] = [], star = '10/273/448/247/0>11/0/0/0/39';
  const expected: string[] = [], held = vi.spyOn(jobs, 'work').mockReturnValue({ expect: (address: string) => { expected.push(address); return () => {}; } } as never);
  const faces = { ages: { of: async () => succeeded({ system: { system: { bodies: [body('A', 'star', 'rock', 7e8), body('A1', 'planet', 'rock', 4e6), body('A3', 'planet', 'rock', 7e6)] } } }) },
    'world-land': { of: async ({ address }: { address: string }) => { land.push(address); return succeeded({}); } } };
  const take = () => async (face: string) => face in faces ? succeeded(faces[face as 'ages']) : { ok: false, error: { kind: 'not-in-yet', face, asker: 'test' } };
  const places = new ExpectedPlaces({ faces: async () => ({ take }), clock: { now: 0n }, obs: { seed: 1 }, camera: {}, expectLandings: vi.fn() } as never);
  places.expect('found', [{ address: star }]);
  await vi.waitFor(() => { expect(land).toEqual([star + '>A3', star + '>A1']); });
  expect(expected).toEqual([star, star + '>A3', star + '>A1']);
  held.mockRestore();
});

it('expects of a known record the world with seas, its moon and then the wide ones, and no giant', () => {
  const ids = worldsKnown(laidSystem('sol').bodies);
  expect(ids).toEqual(['Earth', 'Moon', 'Venus', 'Mars']);
});
