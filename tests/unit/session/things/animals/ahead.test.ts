import { expect, it, vi } from 'vitest';
import { childFrame, PC_PER_KM, positionAt, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { failed, succeeded } from '../../../../../src/core/result';
import type { BareRequest, EyeThen } from '../../../../../src/engine/render/frame/choice';
import type { WorldHost } from '../../../../../src/engine/render/level/open-world';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { censusTileAt } from '../../../../../src/engine/simulate/minds/inventory';
import { turnedFrame, type BodyScene } from '../../../../../src/engine/simulate/worlds/scene';
import { herdPlan, type HerdAsked } from '../../../../../src/engine/simulate/motion/herd/asked';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';
import { animalWorld } from '../../../../../src/session/things/animals/world';
import { NONE } from '../../../../../src/universe/common';
import { groundPart, placeParts, type TileAt } from '../../../../../src/universe/address/place-key';
import { seconds, SECOND } from '../../../../../src/universe/time/clock';

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock(import('../../../../../src/engine/run/jobs'), async old => ({ ...await old(), work: () => ({ request }) as never }));

const address = '10/273/448/247/0>8/12/3/0/17', radiusM = 6.4e6, time = 3n * 32n * SECOND;
const system = childFrame(universeFrame(), { kind: 'system', id: address, radius: 1e13, unitPc: PC_PER_KM });
const planet = { ...WORLDS.wet, seed: 7301 };
const bodies = { frame: system, time, detailed: 1, spheres: [{ id: 'A1', position: [0, 0, 0], temperatureK: 290, radiusM, albedo: 0.3, land: { seed: 1, gravity: planet.gravity, oldestGyr: 3, planet } }] } as unknown as BodyScene;
const arrival = (heightM: number): EyeThen => {
  const ground = turnedFrame(bodies, bodies.spheres[0]!);
  return { inS: 2, bodies, frames: { scene: ground, known: [] }, camera: { ...defaultCamera(), mode: 'fly', flyPos: [(radiusM + heightM) / 1000, 0, 0] } } as unknown as EyeThen;
};

it('asks for the herds of the place that an eye flies to, by their seed and the date of its arrival, once while it is on the way', () => {
  request.mockClear().mockImplementation(() => Promise.resolve(failed({ kind: 'part-not-in-yet', what: 'test' })));
  const world = animalWorld({ seed: 5, how: NONE, take: async () => failed({ kind: 'part-not-in-yet', what: 'test' }), cause: () => 0, wake() {} } as unknown as WorldHost);
  const look = (ahead: readonly EyeThen[]) => { world.begin!({ ahead, pictureBands: {}, debug: {} } as unknown as BareRequest); };
  look([arrival(1e6)]);
  expect(request, 'nothing for an eye that stays far above').not.toHaveBeenCalled();
  const ahead = [arrival(2)];
  for (let k = 0; k < 4; k++) look(ahead);
  expect(request).toHaveBeenCalledTimes(1);
  const [, job, asked, errand] = request.mock.calls[0] as [object, string, HerdAsked, string], place = placeParts(asked.tile);
  expect([job, errand, asked.block, asked.universe.seed]).toEqual(['herd', 'nearby', '3', 5]);
  if (!place.ok) expect.fail(asked.tile);
  expect([place.value.galaxy, place.value.star, place.value.body]).toEqual(['10/273/448/247/0', [8, 12, 3, 0, 17], 'A1']);
  expect(place.value.ground).toBeDefined();
});

it('asks at once as for a world that nobody changed, and again when it has read that somebody took an animal away', async () => {
  request.mockClear().mockImplementation(() => new Promise(() => {}));
  const wake = vi.fn(), changes = { of: async () => succeeded({ state: 'one taken' }) };
  const world = animalWorld({ seed: 5, how: NONE, take: async (face: string) => face === 'changes' ? succeeded(changes) : failed({ kind: 'part-not-in-yet', what: 'test' }), cause: () => 0, wake } as unknown as WorldHost);
  const look = () => { world.begin!({ ahead: [arrival(2)], pictureBands: {}, debug: {} } as unknown as BareRequest); };
  look();
  await vi.waitFor(() => { expect(wake).toHaveBeenCalled(); });
  look();
  expect((request.mock.calls as [object, string, HerdAsked][]).map(([, , { changes: state }]) => state)).toEqual(['as made', 'one taken']);
});

it('asks for the herd of the next tile before an eye that walks or flies there can see it, and for none that it leaves behind', () => {
  const ground = turnedFrame(bodies, bodies.spheres[0]!);
  const seenTo = (speedMS: number, awayM: number) => {
    request.mockClear().mockImplementation(() => new Promise(() => {}));
    const world = animalWorld({ seed: 5, how: NONE, take: async () => failed({ kind: 'part-not-in-yet', what: 'test' }), cause: () => 0, wake() {} } as unknown as WorldHost);
    const tile: TileAt = censusTileAt([Math.cos(awayM / radiusM), Math.sin(awayM / radiusM), 0], radiusM);
    const parent = { address: 'page', pictureKey: `${address}>A1>${groundPart(tile)}`, frame: ground, picturePage: () => ({ radiusM, pointsM: [] }) };
    for (let k = 0; k < 4; k++) {
      const nowS = 10 + k / 10;
      world.begin!({ nowS, pictureBands: {}, debug: {} } as unknown as BareRequest);
      const level = world.levels({ request: { pictureBands: {} } } as never)['body-motion/herds']!;
      const eye = { at: positionAt(ground, [(radiusM + 20) / 1000, speedMS * k / 10 / 1000, 0]), time };
      expect([...level.here(parent as never, eye as never)], 'the tile is not in sight yet').toEqual([]);
    }
    return (request.mock.calls as [object, string, HerdAsked][]).map(([, , asked]) => asked).filter(({ most }) => most > 1);
  };
  const [coming] = seenTo(600, 2500);
  expect(coming).toMatchObject({ tile: expect.stringContaining('>A1>ground ') });
  expect(seconds(BigInt(coming!.block) * 32n * SECOND)).toBeGreaterThanOrEqual(seconds(time));
  expect(seenTo(-600, 2500)).toEqual([]);
  expect(seenTo(1.4, 2500)).toEqual([]);
});

it('names the world of a herd, so that its hand is told of the star, the climate and the globe first', () => {
  const asked = { universe: { seed: 5, how: NONE }, tile: `${address}>A1>ground 0/13/1/2`, block: '3' } as unknown as HerdAsked;
  expect(herdPlan.jobs.herd.world(asked)).toEqual({ universe: asked.universe, address: asked.tile, ticks: String(time) });
});
