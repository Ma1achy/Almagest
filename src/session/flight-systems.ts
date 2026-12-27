import { SCENE_RD } from '../core/dynamics-units';
import type { Frame } from '../core/frames';
import { systemFrame } from '../engine/body/system';
import { livingPlanet, plantsOn } from '../kinds/planet/living/of-body';
import { numberOf } from '../names/number';
import { starKind, type StarAt } from '../names/where';
import type { StarField } from '../search/far';
import { specOf } from '../search/find';
import { makeSystem } from '../universe/systems/make';
import { worldSeed, type Body, type StarSystem } from '../universe/systems/record';
import type { FlightGalaxy } from './flight-galaxies';
import { landing } from '../journey/landing';
import { overPlanet } from './flight-landing';

export interface FlightSystem {
  star: StarAt;
  sun: Body;
  system: StarSystem;
  frame: Frame;
  planet: Body;
  worldSeed: number;
  site?: ReturnType<typeof landing>;
}

export function flightSystems(disc: FlightGalaxy, stars: StarField) {
  let bright: FlightSystem | undefined, red: FlightSystem | undefined, mild: FlightSystem | undefined;
  for (let k = 0; k <= 1; k++) for (const star of stars.ring([SCENE_RD, 0, 0], k)) {
    if (!star.in || star.dead) continue;
    const system = makeSystem(specOf(star)), suns = system.bodies.filter(b => b.kind === 'star');
    if (suns.length !== 1) continue;
    const sun = suns[0]!, kind = starKind(sun);
    const flyBy = kind === 'white star' || kind === 'blue star' || kind === 'giant star';
    if (flyBy ? bright : kind === 'red dwarf' ? red : kind !== 'sunlike star' || mild) continue;
    const id = numberOf({ galaxy: disc.record.address, star })!;
    const frame = systemFrame(system, disc.frame, star.at, id);
    for (const planet of system.bodies) {
      if (planet.kind !== 'planet' || !planet.orbit || planet.twin) continue;
      const visit: FlightSystem = { star, sun, system, frame, planet, worldSeed: worldSeed(system, planet) };
      if (flyBy) {
        if (!system.belts.length) continue;
        bright = visit;
      } else {
        if (kind === 'red dwarf' ? planet.make !== 'rock' :
          planet.make !== 'sea' || !plantsOn(livingPlanet(system, planet)).green) continue;
        const { land } = overPlanet(visit, 0n).sphere;
        if (!land || land.made || (kind === 'red dwarf' && land.planet)) continue;
        visit.site = landing(land, planet.radius);
        if (!visit.site) continue;
        if (kind === 'red dwarf') red = visit;
        else mild = visit;
      }
      break;
    }
    if (bright && red && mild) return [bright, red, mild] as const;
  }
  throw Error('Three kinds of system with two landings are not in yet');
}
