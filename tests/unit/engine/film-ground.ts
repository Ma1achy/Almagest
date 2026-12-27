import { faceOf, finestLevel } from '../../../src/core/cube';
import { fieldsWith, groundOfCell, worldFor } from '../../../src/engine/fields/near';
import { cellsRound, placeContext, settingsOf, type NearGround } from '../../../src/engine/place';
import { groundHeight, type Land } from '../../../src/kinds/planet/land/relief';
import { livingPlanet } from '../../../src/kinds/planet/living/of-body';
import { landOf } from '../../../src/kinds/planet/living/record';
import { A, lapse, readAt } from '../../../src/kinds/planet/living/globe';
import { mapNote } from '../../../src/kinds/planet/living/relief';
import { tree } from '../../../src/kinds/tree/world';
import { treeTally } from '../../../src/kinds/tree/sown';
import { growthOf } from '../../../src/makers/flora/sites/grown';
import { atOnce } from '../../../src/makers/galaxy/slices';
import { readNumber } from '../../../src/names/number';
import { FarStars } from '../../../src/search/far';
import { specOf } from '../../../src/search/find';
import { openCatalogue } from '../../../src/universe/catalogue';
import { makeSystem } from '../../../src/universe/systems/make';

// source: the golden angle, which spreads any number of places evenly over a sphere.
const GOLDEN = Math.PI * (3 - Math.sqrt(5)), PLACES = 4000;

export function forestOf(ground: Omit<NearGround, 'eyeM' | 'highM'> & { land: Land }): NearGround {
  const { land, radiusM } = ground, world = worldFor(land, radiusM), growth = growthOf(world.living!), { globe, planet } = world.living!, cooler = lapse(planet), height = groundHeight(world, finestLevel(radiusM));
  for (let k = 0; k < PLACES; k++) {
    const z = 1 - 2 * (k + 0.5) / PLACES, across = Math.sqrt(1 - z * z), up = [across * Math.cos(k * GOLDEN), across * Math.sin(k * GOLDEN), z] as [number, number, number];
    const highM = height(up);
    // The planet's own map of warmth first: it costs nothing beside the causes of a place.
    if (highM < 20 || readAt(globe.warmth, A, up) - cooler * highM < 277.15) continue;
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

export function filmGround() {
  const world = filmWorld();
  // source: eye height from ui/engine.ts.
  return { ground: forestOf(world), note: mapNote(world.land, world.radiusM)! };
}
