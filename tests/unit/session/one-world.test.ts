import { beforeAll, expect, it, vi } from 'vitest';
import type { Vector3 } from '../../../src/core/math/vec';
import { dirAsked } from '../../../src/core/math/geometry/direction';
import { atPlace } from '../../../src/engine/run/fields/addressed';
import { groundHeight, world, type Land } from '../../../src/makers/land/planet-sites/land/ground/relief';
import { geologySoon } from '../../../src/makers/land/terrain/geology';
import { lifeAtAddress } from '../../../src/session/life-web/at';
import { plugs } from '../../../src/session/plug/cards';
import type { VerbAsk } from '../../../src/session/plug/contract';
import { facesFor } from '../../../src/session/plug/faces';
import { landDate } from '../../../src/session/deep-field/dated-surface';
import { datedScene, systemDate, SystemScenes } from '../../../src/session/star-systems/births/dated';
import { DatedLands } from '../../../src/session/star-systems/lands';
import { surfaceToday } from '../../../src/session/star-systems/surface';
import { climateAsked } from '../../../src/session/world-fields/climate/asked';
import { weatherAsked } from '../../../src/session/world-fields/weather/asked';
import { placeKey, placeParts } from '../../../src/universe/address/place-key';
import { momentFromDeltaGyr } from '../../../src/universe/time/now';
import { NONE } from '../../../src/universe/common';
import { sceneFrame } from '../../../src/universe/time/scene-frames';
import type { StarSystem } from '../../../src/universe/systems/record';
import { valueOf } from '../names/value';

const LEVEL = 5, address = '10/273/448/247/0>11/0/0/0/39>A1', moment = 0n;
const take = facesFor(plugs, { seed: 1, how: NONE })({ id: 'one-world', name: 'One world', ticket: 'test', reads: ['ages', 'crust', 'world-land', 'births', 'interior', 'worldPast', 'climate', 'weather', 'waters', 'life', 'changes'] });
const spots = Array.from({ length: 200 }, (_, i): Vector3 => {
  const z = 1 - (2 * i + 1) / 200, r = Math.sqrt(1 - z * z), a = i * Math.PI * (3 - Math.sqrt(5));
  return [r * Math.cos(a), r * Math.sin(a), z];
});
let system: StarSystem;
beforeAll(async () => {
  await geologySoon();
  system = valueOf(await atPlace(take, 'ages', { address, moment })).system!.system;
}, 500_000);

it.each([['today', moment], ['200 million years on', momentFromDeltaGyr(0.2)]])('draws the far pages of a world from the recipe that its near pages and every other system read, %s', async (_, moment) => {
  const { surface } = valueOf(await atPlace(take, 'crust', { address, moment }));
  const began = performance.now(), date = valueOf(await systemDate(take, { address: placeKey({ ...valueOf(placeParts(address)), body: undefined }), moment })), causesMs = performance.now() - began;
  const star = placeKey({ ...valueOf(placeParts(address)), body: undefined }), frame = new SystemScenes().frame(date.system, sceneFrame(1), [0, 0, 0], star);
  const settled = vi.fn(), lands = new DatedLands(asked => atPlace(take, 'world-land', asked), settled);
  const sceneNow = () => datedScene(date, frame, null, 1e-9, date.system, undefined, lands.in(star, date.moment), 'A1');
  expect(sceneNow().spheres.find(({ id }) => id === 'A1')!.land).toBeUndefined();
  await vi.waitFor(() => { expect(settled).toHaveBeenCalled(); }, 60_000);
  const scene = sceneNow();
  const drawn = scene.spheres.find(({ id }) => id === 'A1')!, before = surfaceToday(system, system.bodies.find(({ id }) => id === 'A1')!);
  const heights = (land: Land, radiusM: number) => spots.map(groundHeight(world(land, radiusM), LEVEL));
  const far = heights(drawn.land!, drawn.radiusM), near = heights(surface!.land, surface!.radiusM), was = heights(before.land!, before.radiusM);
  console.log({ causesMs, apartM: Math.max(...was.map((h, i) => Math.abs(h - near[i]!))), swapped: was.filter((h, i) => h > 0 !== near[i]! > 0).length });
  expect(drawn.land).toEqual(surface!.land);
  expect(far).toEqual(near);
});

it.each([-1, 0, 0.2])('gives the land the same past as the history of the world tells, %s billion years from now', async gyr => {
  const at = { address, moment: landDate(momentFromDeltaGyr(gyr)) };
  const land = valueOf(await atPlace(take, 'world-land', at)).past!.now, told = valueOf(valueOf(await atPlace(take, 'worldPast', at)).at(at.moment));
  expect(land.sea).toBe(told.sea);
  expect(land.warmthK).toBeCloseTo(told.warmthK, 2);
  expect(Math.abs(land.airPa - told.airPa)).toBeLessThanOrEqual(0.01 * told.airPa);
});

it('tells of one world in the climate, weather, water and life of a place', async () => {
  const ask: VerbAsk = { args: ['36.9', '105'], flags: {}, seed: 1, how: NONE, moment, address, system, take };
  const climate = valueOf(await climateAsked(ask)) as { heightM: number; isSea: boolean }, direction: Vector3 = [...valueOf(dirAsked(ask.args))];
  const water = valueOf(valueOf(await atPlace(take, 'waters', { address, moment })).at({ direction, cellM: 1000 }));
  console.log(climate.heightM, water.bedHeightM);
  expect(climate.heightM < 0).toBe(water.bedHeightM < 0);
  expect(climate.isSea).toBe(water.surfacePresent);
  expect((await weatherAsked(ask)).ok).toBe(true);
  const life = await lifeAtAddress({ ...ask, args: ['web', ...ask.args] });
  expect(life).toMatchObject({ ok: true, value: { body: 'A1', address } });
});
