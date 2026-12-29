import type { AgeState } from '../../universe/ages/face';
import { AU, SUN_KG } from '../../universe/systems/record';
import { written, type Moment } from '../../universe/time/clock';
import { elapsedGyr } from '../../universe/time/now';

export function ageReading({ born, changes, star, body, system, galaxy, cosmic, ...state }: AgeState, address: string, now: Moment) {
  const g = galaxy?.record?.galaxy;
  const dates = changes.map(({ what, moment, why }) => ({ what, inGyr: elapsedGyr(moment - now), moment: written(moment), why }));
  const formation = system?.formation;
  return {
    address, ...state, born: born === null ? null : written(born),
    ...cosmic && { cosmic: { ...cosmic, moment: written(cosmic.moment) } },
    ...star && { star: { massSuns: star.massSuns, radiusSuns: star.radiusSuns, temperatureK: star.temperatureK, lightSuns: star.luminositySuns, losesSunsAYear: star.massLossSunsPerYr } },
    ...body && !star && { world: { make: body.make, massKg: body.mass, warmthK: body.warmth, ...body.orbit && { orbitM: body.orbit.a, oval: body.orbit.e } } },
    ...system && {
      system: {
        bodies: system.system.bodies.length,
        gone: [...system.gone.keys()],
        starSuns: system.system.bodies.filter(b => b.kind === 'star').map(b => b.mass / SUN_KG),
        waterAu: system.water,
        farthestAu: Math.max(0, ...system.system.bodies.filter(b => b.kind === 'planet' && b.orbit).map(b => b.orbit!.a / AU)),
        ...formation && { formation: { stage: formation.stage, ageMyr: formation.ageMyr, cloud: formation.cloud } },
      },
    },
    ...g && { galaxy: { kind: g.kind, starsSuns: g.stars, haloSuns: g.halo, birthsSunsAYear: g.sfr, gasSuns: g.hi + g.h2, light: g.light } },
    dates, notIn: ['full stellar evolution tracks in the picture'],
  };
}
