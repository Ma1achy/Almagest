import { faceOf, finestLevel } from '../../../../../src/core/math/geometry/cube';
import { fieldsWith, groundOfCell, worldFor } from '../../../../../src/engine/run/fields/near';
import { cellsRound, placeContext, settingsOf, type NearGround } from '../../../../../src/engine/run/things/place';
import { groundHeight, type Land } from '../../../../../src/makers/land/planet-sites/land/ground/relief';
import { livingPlanet } from '../../../../../src/makers/land/planet-sites/living/of-body';
import { landOf } from '../../../../../src/makers/land/planet-sites/living/record';
import { CLIMATE_SIDE, lapse, readAt } from '../../../../../src/makers/land/planet-sites/living/globe';
import { mapNote } from '../../../../../src/makers/land/planet-sites/living/ground/relief';
import { tree } from '../../../../../src/kinds/life/tree/world';
import { treeTally } from '../../../../../src/engine/simulate/life/tree/sown';
import { growthOf } from '../../../../../src/makers/life/flora/sites/grown';
import { atOnce } from '../../../../../src/makers/cosmos/galaxy/slices';
import { readNumber } from '../../../../../src/names/number';
import { FarStars } from '../../../../../src/search/distance/far';
import { specOf } from '../../../../../src/search/find/match';
import { openCatalogue } from '../../../../../src/universe/catalogue';
import { makeSystem } from '../../../../../src/universe/systems/make';

// source: the golden angle, which spreads any number of places evenly over a sphere.
const GOLDEN = Math.PI * (3 - Math.sqrt(5)), PLACES = 4000;

export function forestOf(ground: Omit<NearGround, 'eyeM' | 'highM'> & { land: Land }, sample?: number): NearGround {
  const { land, radiusM } = ground, world = worldFor(land, radiusM), growth = growthOf(world.living!), { globe, planet } = world.living!, cooler = lapse(planet), height = groundHeight(world, finestLevel(radiusM));
  const end = sample === undefined ? PLACES : sample + 1;
  for (let k = sample ?? 0; k < end; k++) {
    const z = 1 - 2 * (k + 0.5) / PLACES, across = Math.sqrt(1 - z * z), up = [across * Math.cos(k * GOLDEN), across * Math.sin(k * GOLDEN), z] as [number, number, number];
    const highM = height(up);
    if (highM < 20 || readAt(globe.warmth, CLIMATE_SIDE, up) - cooler * highM < 277.15) continue;
    const at = faceOf(up), here = growth.causes.at(at.face, ...growth.causes.onFace(at.face, at.u, at.v));
    if (here.bank <= 0 || growth.open(here) < 0.9 || here.T < 4 || here.wet < 0.4) continue;
    const near: NearGround = { ...ground, highM: Math.round(highM), eyeM: up.map(x => x * (radiusM + highM + 1.7)) as NearGround['eyeM'] };
    const cell = { ...cellsRound(near, 130, 200)[0]!, layer: 0 };
    const ctx = placeContext(tree, cell, near, fieldsWith([tree], groundOfCell(land, radiusM, cell)), settingsOf(tree));
    const all = atOnce(treeTally(ctx, cell)), tall = atOnce(treeTally(ctx, cell, 24));
    if (all && all.count > 300 && tall && tall.count > 20) return near;
  }
  throw new Error('This world has no tall wood on any of the places looked at');
}

export function filmWorld() {
  const w = readNumber('UnS RJXP S84-MRSC201DGB-A1-A');
  if ('wrong' in w) throw Error(w.wrong);
  const star = new FarStars(openCatalogue({ seed: 1 }), 1).star(w.galaxy, w.star!)!;
  const system = makeSystem(specOf(star)), body = system.bodies.find(b => b.id === w.body)!;
  const planet = livingPlanet(system, body), land = { ...landOf(planet)!, grown: true, close: true };
  return { body: body.id, frame: 'f', seed: planet.seed, gravity: planet.gravity, land, radiusM: body.radius };
}

export function filmGround(sample?: number) {
  const world = filmWorld();
  return { ground: forestOf(world, sample), note: mapNote(world.land, world.radiusM)! };
}

// source: first of 4000 golden-angle sites with tall woods on this A1 under both cosmic clocks.
export const LANDING_WOOD = 1769;
