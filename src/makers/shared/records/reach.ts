import { childOf, draw } from '../../../core/random/chain';
import { formSystem } from '../../../universe/systems/make';
import { bodyOf, gravity, stars, luminosity, starsUnder, type Body, type StarSystem } from '../../../universe/systems/record';
import type { Bases } from './design/bases';
import { fits } from './design/fits';
import type { Place } from './form';

const UNIVERSE = 20261226;

function lightOn(system: StarSystem, body: Body): number | undefined {
  const parent = body.about === null ? undefined : bodyOf(system, body.about), round = parent && parent.kind !== 'star' ? parent : body;
  if (round.about === null || !round.orbit) return undefined;
  return starsUnder(system, round.about).reduce((sum, s) => sum + luminosity(s), 0) / (4 * Math.PI * round.orbit.a ** 2);
}
const IMAGINED = ['life', 'peoples'] as const, CLOUD_PA = 1e4;
export function placesIn(system: StarSystem): Place[] {
  const time = system.spec.age, worlds = system.bodies.filter(b => b.kind !== 'star' && b.make !== 'hole' && b.make !== 'giant' && b.make !== 'neptune').map((b): Place => {
    const light = lightOn(system, b);
    return { causes: { warmth: b.warmth, pull: gravity(b), air: b.air, time, ...light !== undefined && { light } }, imagined: IMAGINED };
  });
  const onStars = stars(system).map((b): Place => ({ where: 'star', causes: { warmth: b.temperature, pull: gravity(b), time }, imagined: IMAGINED }));
  const seas = system.bodies.filter(b => b.make === 'sea' && b.air > 0).map((b): Place => ({ where: 'sea', causes: { warmth: b.warmth, pull: gravity(b), air: b.air, time }, imagined: IMAGINED }));
  const clouds = system.bodies.filter(b => b.kind !== 'star' && b.air > CLOUD_PA).map((b): Place => ({ where: 'cloud', causes: { pull: gravity(b), time }, imagined: IMAGINED }));
  return [...worlds, ...seas, ...onStars, ...clouds, { where: 'space', causes: { time }, imagined: IMAGINED }];
}
export function systemsOf(count: number): StarSystem[] {
  return Array.from({ length: count }, (_, i) => {
    const seed = childOf(UNIVERSE, 'system', i), mass = 0.1 * 14 ** draw(seed, 'records.reach.mass'), age = 1 + 9 * draw(seed, 'records.reach.age');
    return formSystem({ seed, mass, age: Math.min(age, 9 * mass ** -2.5), metals: 0 });
  });
}
export function unreached(bases: Bases, systems: readonly StarSystem[]): string[] {
  const places = systems.flatMap(placesIn);
  return bases.originals.filter(d => !places.some(p => fits(d, p).score > 0)).map(d => d.id).sort();
}
