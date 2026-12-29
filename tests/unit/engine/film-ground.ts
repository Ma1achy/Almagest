import { direction, finestLevel } from '../../../src/core/cube';
import type { NearGround } from '../../../src/engine/place';
import { groundHeight, world } from '../../../src/kinds/planet/land/relief';
import { livingPlanet } from '../../../src/kinds/planet/living/of-body';
import { landOf } from '../../../src/kinds/planet/living/record';
import { mapNote } from '../../../src/kinds/planet/living/relief';
import { readNumber } from '../../../src/names/number';
import { FarStars } from '../../../src/search/far';
import { specOf } from '../../../src/search/find';
import { openCatalogue } from '../../../src/universe/catalogue';
import { makeSystem } from '../../../src/universe/systems/make';

export function filmGround() {
  const w = readNumber('UnS RJXP S84-MRSC201DGB-A1-A');
  if ('wrong' in w) throw Error(w.wrong);
  const star = new FarStars(openCatalogue({ seed: 1 }), 1).star(w.galaxy, w.star!)!;
  const system = makeSystem(specOf(star)), body = system.bodies.find(b => b.id === w.body)!;
  const planet = livingPlanet(system, body), land = { ...landOf(planet)!, grown: true, close: true };
  // source: a forest on the film world with the bench's 616 cells. Eye height from ui/engine.ts.
  const up = direction(2, 31 / 600, -16 / 700), radiusM = body.radius;
  const highM = groundHeight(world(land, radiusM), finestLevel(radiusM))(up);
  const ground: NearGround = {
    body: body.id, frame: 'f', seed: planet.seed, gravity: planet.gravity, land, radiusM,
    highM: Math.round(highM), eyeM: up.map(x => x * (radiusM + highM + 1.7)) as NearGround['eyeM'],
  };
  return { ground, note: mapNote(land, radiusM)! };
}
