import { expect, it } from 'vitest';
import { mappedPicture } from '../../../../src/engine/render/matter/surface/answers';
import { groundSamples } from '../../../../src/kinds/land/planet/land/page/samples';
import { samplePatch } from '../../../../src/kinds/land/planet/land/ground/patch';
import { atOnce } from '../../../../src/makers/cosmos/galaxy/slices';
import { world } from '../../../../src/makers/land/planet-sites/land/ground/relief';
import { charterSteps } from '../../../../src/makers/land/planet-sites/living/globe';
import { held } from '../../../../src/makers/land/planet-sites/living/ground/relief';
import { WORLDS } from '../../../../src/makers/land/planet-sites/living/record';
import { groundPicture } from '../../../../src/session/surface/picture';
import { patchMesh, SIDE } from '../../../../src/session/things/ground';
import { HOME_SYSTEM_KEY } from '../../../../src/universe/address/home';
import { laidSystem } from '../../../../src/universe/systems/laid';
import { standIns } from '../../names/stand-in';

const system = laidSystem('sol')!, body = system.bodies.find(({ id }) => id === 'Earth')!;
const planet = { ...WORLDS.wet, seed: 102951 }, radiusM = body.radius, land = { seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet };
const asked = { address: HOME_SYSTEM_KEY + '>Earth', moment: 0n };
const take = standIns({ ages: { system: { system }, body }, 'world-land': { recipe: { land, radiusM } } });

it('gives the matter of a page that stands by its form alone, and makes the map of its world only for ground that is not drawn', async () => {
  const face = groundPicture(take), picture = await face.of(asked);
  if (!picture.ok) throw Error(JSON.stringify(picture.error));
  expect(held(planet, radiusM), 'the picture waited for the map').toBeUndefined();
  const tile = { ball: 0, face: 0, level: 0, i: 0, j: 0 }, page = samplePatch(world(land, radiusM, atOnce(charterSteps(planet, radiusM))), tile, SIDE);
  expect(page.stage).toBe('form');
  const drawn = groundSamples(land, radiusM, tile, page, patchMesh(radiusM, tile, page)), spot = { direction: [1, .1, .1] as [number, number, number], cellM: 1e5 };
  const rows = picture.value.palette!(page.names);
  expect(rows.ok && rows.value.rows.some(Boolean)).toBe(true);
  const at = picture.value.surface(spot, drawn);
  expect(at.ok, JSON.stringify(!at.ok && at.error)).toBe(true);
  expect(picture.value.surface(spot).ok, 'no map is made on the thread that reads the ground').toBe(false);
  const mapped = await mappedPicture(face, asked);
  expect(mapped.ok && mapped.value.surface(spot).ok).toBe(true);
}, 60_000);
