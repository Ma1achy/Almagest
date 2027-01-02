import { faceOf, finestLevel } from '../../../../../src/core/math/geometry/cube';
import { broken } from '../../../../../src/core/result';
import { fieldsWith, groundOfCell, worldFor } from '../../../../../src/engine/run/fields/near';
import { cellsRound, placeContext, settingsOf, type NearGround } from '../../../../../src/engine/run/things/place';
import { groundHeight, type Land } from '../../../../../src/makers/land/planet-sites/land/ground/relief';
import { livingPlanet, plantsOn } from '../../../../../src/makers/land/planet-sites/living/of-body';
import { landOf } from '../../../../../src/makers/land/planet-sites/living/record';
import { CLIMATE_SIDE, lapse, readAt } from '../../../../../src/makers/land/planet-sites/living/globe';
import { mapNote } from '../../../../../src/makers/land/planet-sites/living/ground/relief';
import { tree } from '../../../../../src/kinds/life/tree/world';
import { CELL, treeTally } from '../../../../../src/engine/simulate/life/tree/sown';
import { growthOf } from '../../../../../src/makers/life/flora/sites/grown';
import { landPlantEra } from '../../../../../src/makers/life/flora/sites/era';
import { atOnce } from '../../../../../src/makers/cosmos/galaxy/slices';
import { makeSystem } from '../../../../../src/universe/systems/make';

// source: the golden angle, which spreads any number of places evenly over a sphere.
const GOLDEN = Math.PI * (3 - Math.sqrt(5)), PLACES = 4000;
type FilmWorld = Omit<NearGround, 'eyeM' | 'highM' | 'land'> & { land: Land };

function forestOf(ground: FilmWorld): NearGround | undefined {
  const { land, radiusM } = ground, world = worldFor(land, radiusM), living = world.living;
  if (!living) broken('A sea-world landing has living ground');
  const { globe, planet } = living, growth = growthOf(living);
  const cooler = lapse(planet), height = groundHeight(world, finestLevel(radiusM));
  for (let k = 0; k < PLACES; k++) {
    const z = 1 - 2 * (k + 0.5) / PLACES, across = Math.sqrt(1 - z * z);
    const up: NearGround['eyeM'] = [across * Math.cos(k * GOLDEN), across * Math.sin(k * GOLDEN), z];
    const warmthK = readAt(globe.warmth, CLIMATE_SIDE, up);
    if (warmthK - cooler * 20 < 277.15) continue;
    const highM = height(up);
    if (highM < 20 || warmthK - cooler * highM < 277.15) continue;
    const at = faceOf(up), here = growth.causes.at(at.face, ...growth.causes.onFace(at.face, at.u, at.v));
    if (here.bank <= 0 || growth.open(here) < 0.9 || here.T < 4 || here.wet < 0.4) continue;
    const near: NearGround = { ...ground, highM: Math.round(highM), eyeM: up.map(x => x * (radiusM + highM + 1.7)) as NearGround['eyeM'] };
    const cell = { ...cellsRound(near, CELL, 200)[0]!, layer: 0 };
    const ctx = placeContext(tree, cell, near, fieldsWith([tree], groundOfCell(land, radiusM, cell)), settingsOf(tree));
    const tall = atOnce(treeTally(ctx, cell, true, 24));
    if (!tall || tall.count <= 20) continue;
    const all = atOnce(treeTally(ctx, cell, false));
    if (all && all.count > 300) return near;
  }
}

function findLanding() {
  // source: the solar seed sample in tests/unit/kinds/land/planet/living/surface.test.ts.
  for (let seed = 1; seed <= 300; seed++) {
    const system = makeSystem({ seed, mass: 1, age: 4.6, metals: 0, stars: 1, crowd: 8 });
    for (const body of system.bodies) {
      if (body.kind !== 'planet' || body.make !== 'sea') continue;
      const planet = livingPlanet(system, body);
      if (!landPlantEra(planet) || plantsOn(planet).woods !== true) continue;
      const land = { ...landOf(planet)!, grown: true, close: true };
      const world = { body: body.id, frame: 'f', seed: planet.seed, gravity: planet.gravity, land, radiusM: body.radius };
      const ground = forestOf(world);
      if (!ground) continue;
      const note = mapNote(land, body.radius);
      if (!note) broken('The forest landing has a ground map');
      return { world, ground, note };
    }
  }
  return broken('The seeded sea-world sample has no landing with tall wood');
}

let landing: ReturnType<typeof findLanding> | undefined;

export const filmGround = () => landing ??= findLanding();
export const filmWorld = () => filmGround().world;
