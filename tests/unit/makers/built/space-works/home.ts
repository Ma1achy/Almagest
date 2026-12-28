import { causesOfBody } from '../../../../../src/engine/render/settlements';
import { ALL_PEOPLE_BASES, deriveWorldPeople, type DevelopmentOptions, type PeopleBaseRecord, type WorldPeopleRecord } from '../../../../../src/makers/built/settlements';
import { ASTRONOMICAL_UNIT_M } from '../../../../../src/makers/built/space-works';
import { formSystem } from '../../../../../src/universe/systems/make';
import { EARTH_KG, EARTH_M, SUN_K, SUN_M, type Body, type StarSystem } from '../../../../../src/universe/systems/record';

export function sunlikeSystem(seed = 42): { readonly system: StarSystem; readonly home: Body; readonly moon: Body } {
  const base = formSystem({ seed, mass: 1.0, age: 4.6, metals: 0.05 });
  const starId = base.bodies.find(b => b.kind === 'star')?.id ?? base.bodies[0]!.id;
  const earthLike: Body = {
    id: 'home-world',
    name: 'Home World',
    kind: 'planet',
    make: 'sea',
    about: starId,
    orbit: { a: ASTRONOMICAL_UNIT_M, e: 0.0167, inc: 0.01, node: 0, peri: 0, phase: 0.12 },
    mass: EARTH_KG,
    radius: EARTH_M,
    temperature: 0,
    day: 86164,
    tilt: 0.41,
    lean: 0,
    turn: 0,
    locked: false,
    warmth: 288,
    air: 101325,
    seed: seed * 101 + 7,
    carries: { peoples: seed * 313 + 11, imagined: seed * 509 + 13 },
  };
  const moonLike: Body = {
    id: 'grey-moon',
    name: 'Grey Moon',
    kind: 'moon',
    make: 'rock',
    about: 'home-world',
    orbit: { a: 3.844e8, e: 0.054, inc: 0.09, node: 0.4, peri: 0.2, phase: 0.35 },
    mass: 7.342e22,
    radius: 1.7374e6,
    temperature: 0,
    day: 2360591,
    tilt: 0.03,
    lean: 0,
    turn: 0,
    locked: true,
    warmth: 220,
    air: 0,
    seed: seed * 101 + 19,
  };
  const neighbourPlanet: Body = {
    id: 'red-neighbour',
    name: 'Red Neighbour',
    kind: 'planet',
    make: 'rock',
    about: starId,
    orbit: { a: 1.524 * ASTRONOMICAL_UNIT_M, e: 0.093, inc: 0.03, node: 0.8, peri: 1.1, phase: 0.62 },
    mass: 6.417e23,
    radius: 3.3895e6,
    temperature: 0,
    day: 88642,
    tilt: 0.44,
    lean: 0,
    turn: 0,
    locked: false,
    warmth: 214,
    air: 610,
    seed: seed * 101 + 29,
  };
  const system: StarSystem = {
    ...base,
    bodies: [
      ...base.bodies.filter(b => b.kind === 'star').slice(0, 1).map(b => ({ ...b, radius: SUN_M, temperature: SUN_K })),
      earthLike,
      moonLike,
      neighbourPlanet,
      ...base.bodies.filter(b => b.kind !== 'star').slice(0, 3),
    ],
    belts:
      base.belts.length > 0
        ? base.belts
        : [
            {
              id: 'main-belt',
              name: 'Main Belt',
              about: starId,
              inner: 2.2 * ASTRONOMICAL_UNIT_M,
              outer: 3.2 * ASTRONOMICAL_UNIT_M,
              thick: 0.12,
              inc: 0.05,
              node: 0,
              mass: 3.0e21,
              ice: 0.25,
            },
          ],
  };
  return { system, home: earthLike, moon: moonLike };
}

const human = ALL_PEOPLE_BASES.find(p => p.family === 'human')!;
export const otherPeople = ALL_PEOPLE_BASES.find(p => p.family === 'other' && p.environment.medium === 'air')!;
export const seaPeople = ALL_PEOPLE_BASES.find(p => p.environment.medium === 'water')!;
const EARTH_GROUND = { waterShare: 0.71, oxygenFraction: 0.21, rainMYr: 1, plants: true, woods: true };
export function peopleOf(system: StarSystem, home: Body, baseRecord: PeopleBaseRecord = human, development: DevelopmentOptions = { choosesToStay: false }): WorldPeopleRecord {
  const causes = causesOfBody(system, home, `system/${home.id}`, 1, EARTH_GROUND)!;
  return deriveWorldPeople(causes, { peoplesRarity: 1 }, { peopleSeed: 4243 + baseRecord.seed, originMoment: 0n, baseRecord, development })!;
}
