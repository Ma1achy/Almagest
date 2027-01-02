import { expect, it, vi } from 'vitest';
import { direction, nodeAt, CELLS } from '../../../../src/core/math/geometry/cube';
import { succeeded } from '../../../../src/core/result';
import type { WorldAsk, WorldHost } from '../../../../src/engine/render/level/open-world';
import type { Eye } from '../../../../src/engine/render/level/world';
import type { MadeWater } from '../../../../src/engine/render/waters/requests';
import { openWaterWorld } from '../../../../src/engine/render/waters/world';
import { samplePatch } from '../../../../src/kinds/land/planet/land/ground/patch';
import { atOnce } from '../../../../src/makers/cosmos/galaxy/slices';
import { world } from '../../../../src/makers/land/planet-sites/land/ground/relief';
import { charterSteps } from '../../../../src/makers/land/planet-sites/living/globe';
import { held } from '../../../../src/makers/land/planet-sites/living/ground/relief';
import { WORLDS } from '../../../../src/makers/land/planet-sites/living/record';
import { firstWatersFrom } from '../../../../src/session/waters/first';
import { HOME_SYSTEM_KEY } from '../../../../src/universe/address/home';
import { NONE } from '../../../../src/universe/common';
import { laidSystem } from '../../../../src/universe/systems/laid';
import { standIns } from '../../names/stand-in';
import { valueOf } from '../../names/value';

const system = laidSystem('sol')!, body = system.bodies.find(({ id }) => id === 'Earth')!, address = HOME_SYSTEM_KEY + '>Earth';
const planet = { ...WORLDS.wet, seed: 102951 }, radiusM = body.radius, land = { seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet };

it('lays the seas of a world where its form has them, before its climate and its map are made', async () => {
  const take = standIns({ planet: { system, body }, 'world-land': { recipe: { land, radiusM } } });
  const waters = valueOf(await firstWatersFrom(take).of({ address, moment: 0n })), formed = world(land, radiusM, atOnce(charterSteps(planet, radiusM))), side = 8;
  let wet = 0, apart = 0;
  for (let face = 0; face < 6; face++) samplePatch(formed, { face, level: 0, i: 0, j: 0 }, side).waterDepthM!.forEach((depthM, n) => {
    const at = (k: number) => nodeAt(0, k * CELLS / side), sea = valueOf(waters.at({ direction: direction(face, at(n % (side + 1)), at(Math.floor(n / (side + 1)))), cellM: 1e6 }));
    wet += Number(depthM > 0);
    apart += Number(depthM > 0 !== sea.surfacePresent);
  });
  expect(wet).toBeGreaterThan(100);
  expect(apart / wet).toBeLessThan(.03);
  expect(held(planet, radiusM), 'the seas waited for the map').toBeUndefined();
}, 60_000);

it('shows the first seas until the true waters have a tile of their own, and asks for no first one after that', async () => {
  const asks: { job: string; give(made: MadeWater): void }[] = [];
  let come = () => {};
  const truly = new Promise<void>(done => { come = done; }), waters = { at: vi.fn() };
  const request = (_plan: unknown, job: string) => new Promise(give => { if (job.endsWith('tile')) asks.push({ job, give: made => { give(succeeded(made)); } }); });
  const take = async (name: string) => succeeded({ of: async () => { if (name === 'waters') await truly; return succeeded(waters); } });
  const sea = await openWaterWorld({ seed: 1, how: NONE, wake() {}, take, jobs: () => ({ request }) } as unknown as WorldHost, vi.fn(), async () => succeeded(() => succeeded(null as never)));
  const request0 = { pictureBands: {}, debug: {}, time: 0n } as unknown as WorldAsk['request'], eye = { time: 0n, focalPx: 1000 } as unknown as Eye, tile = { face: 0, level: 3, i: 4, j: 4 }, page = { tile, radiusM };
  const see = () => {
    sea.begin!(request0);
    return [...sea.levels({ request: request0 } as WorldAsk).waters!.here({ pictureKey: address + '>ground 0/3/4/4', tile, radiusM, frame: {}, patch: { distanceM: 2e7, radiusM: 6e6 }, picturePage: () => page } as never, eye as never) as Iterable<{ made: MadeWater }>].map(({ made }) => (made as unknown as { n: number }).n);
  };
  const made = (n: number) => ({ tile: { groundM: [], pointsM: [], corners: [] }, corners: [], n }) as unknown as MadeWater;
  await vi.waitFor(() => { see(); expect(asks.map(({ job }) => job)).toEqual(['first-tile']); });
  asks[0]!.give(made(1));
  await vi.waitFor(() => { expect(see()).toEqual([1]); });
  come();
  await vi.waitFor(() => { expect(see(), 'the sea never goes').toEqual([1]); expect(asks.map(({ job }) => job)).toEqual(['first-tile', 'tile']); });
  asks[1]!.give(made(2));
  await vi.waitFor(() => { expect(see()).toEqual([2]); });
  expect(asks).toHaveLength(2);
}, 20_000);

it('lays the widest first tiles with the first ground, without a hand and while nothing else of the world is told', async () => {
  const calm = valueOf(await firstWatersFrom(standIns({ planet: { system, body }, 'world-land': { recipe: { land, radiusM } } })).of({ address, moment: 0n })), request = vi.fn(() => new Promise(() => {}));
  const take = async (name: string) => succeeded({ of: name === 'waters' ? () => new Promise(() => {}) : async () => succeeded(calm) });
  const sea = await openWaterWorld({ seed: 1, how: NONE, wake() {}, take, jobs: () => ({ request }) } as unknown as WorldHost, vi.fn(), async () => succeeded(() => succeeded(null as never)));
  const request0 = { pictureBands: {}, debug: {}, time: 0n } as unknown as WorldAsk['request'], eye = { time: 0n, focalPx: 1000 } as unknown as Eye;
  const see = () => {
    sea.begin!(request0);
    const { here } = sea.levels({ request: request0 } as WorldAsk).waters!;
    return Array.from({ length: 6 }, (_, face) => [...here({ pictureKey: address + `>ground ${face}/0/0/0`, tile: { face, level: 0, i: 0, j: 0 }, radiusM, frame: {}, patch: { distanceM: 2e7, radiusM: 6e6 } } as never, eye as never) as Iterable<{ made: MadeWater }>]).flat();
  };
  let pictures = 0;
  await vi.waitFor(() => { pictures++; expect(see()).toHaveLength(6); });
  console.log('the six widest tiles of the sea stand after', pictures, 'pictures');
  expect(see().some(({ made }) => made.tile.corners.some(({ clearanceM }) => clearanceM > 0))).toBe(true);
  expect(request.mock.calls.filter(([, job]: unknown[]) => String(job).endsWith('tile'))).toEqual([]);
}, 60_000);
