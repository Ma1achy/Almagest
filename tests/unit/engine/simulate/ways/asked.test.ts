import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { BareTravel } from '../../../../../src/session/flight/travel';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { expect, it, vi } from 'vitest';
import { sourceOfWorld } from '../../../../../src/engine/simulate/ways/world-source';
import { worldFor } from '../../../../../src/engine/run/fields/near';
import { groundHeight } from '../../../../../src/makers/land/planet-sites/land/ground/relief';
import { unitDir } from '../../../../../src/makers/built/ways';
import { sessionFor } from '../../render/frame/session';
import { askBare } from '../../../../../src/ui/agent/serve.dev';
import { makeSystem } from '../../../../../src/universe/systems/make';

// source: the world of the test scene in engine/simulate/worlds/scene.ts: Mars's size and pull, thin air.
const LAND = { seed: 4, gravity: 3.71, oldestGyr: 3.85 }, RADIUS_M = 3.3895e6;
const system = Array.from({ length: 25 }, (_, i) => makeSystem({ seed: i + 1, mass: 1, age: 4.6, metals: 0 }))
  .find(s => s.bodies.filter(b => b.kind === 'planet').length > 1)!;
const [first, second] = system.bodies.filter(b => b.kind === 'planet');
const world = { ...first!, id: 'world', air: 610, warmth: 285 };
const session = sessionFor(1, defaultCamera(1, 1));
session.flightFrames = () => flightFrames(1);
const travel = session.travel = new BareTravel(session, 1);
travel.stars.system = system;
vi.spyOn(travel, 'grounded', 'get').mockReturnValue([world]);
travel.sphere = () => ({ id: world.id, position: [0, 0, 0], temperatureK: world.warmth, land: LAND, radiusM: RADIUS_M });
const ask = async (words: string) => (await askBare(session, words.split(' '), () => Promise.resolve(undefined))).value;

it('finds a cart its way over the ground that is drawn, and reads where it is later', async () => {
  const found = await ask('way find wheeled 10 20 10.4 20.5') as { totalDistanceM: number; totalDurationS: number; arriveMoment: string; stats: object };
  expect(found.totalDistanceM).toBeGreaterThan(37_000);
  const then = await ask('way at wheeled 10 20 10.4 20.5 --at 1800') as { latitude: number; longitude: number; mode: string };
  expect(then.latitude > 9.9 && then.latitude < 10.6 && then.longitude > 19.8 && then.longitude < 20.7).toBe(true);
}, 60_000);
it('says that nobody can breathe there', async () => { await expect(ask('way find walker 10 20 10.4 20.5')).rejects.toThrow(/pressure 610 Pa/); }, 60_000);
it('stands on the same ground at every width of cell, to its bumps', () => {
  const source = sourceOfWorld({ address: 'w', radiusM: RADIUS_M, land: LAND, pressurePa: 610,
    warmthK: 220 }), heights = [2000, 200, 20].map(cellM => source.sample([0.8, 0.5, 0.33], cellM, 0n).heightM);
  const drawn = groundHeight(worldFor(LAND, RADIUS_M), 13)([...unitDir([0.8, 0.5, 0.33])]);
  heights.forEach((h, i) => { expect(Math.abs(h - drawn), `${i}`).toBeLessThan([20, 3, 0.5][i]!); });
});
it('flies between two worlds of the star, and lists the lanes', async () => {
  const way = await ask(`way ship ${first!.id} ${second!.id}`) as { durationS: number; pieces: object[] };
  expect(way.durationS).toBeGreaterThan(86400);
  expect(way.pieces.length).toBeGreaterThan(2);
  expect((await ask(`way lanes ${first!.id} ${second!.id}`) as { lanes: object[] }).lanes).toHaveLength(2);
}, 60_000);
it('refuses a flight that would pass through a world\'s air', async () => { await expect(ask('way ship Ac1 A2')).rejects.toThrow('No way for a ship: the transfer meets air of A'); }, 60_000);
