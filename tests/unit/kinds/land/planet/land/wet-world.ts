import { expect } from 'vitest';
import { makeSystem } from '../../../../../../src/universe/systems/make';

export function wetWorld() {
  const seed = 23;
  const spec = { seed, mass: 1, age: 4.6, metals: 0, stars: 3, planets: 1, wet: 1, crowd: 8 };
  const system = makeSystem(spec);
  const body = system.bodies.find(b => b.make === 'sea' && b.air > 0);
  if (!body) expect.fail('Choose a seed with a wet world.');
  return { seed, spec, body, system };
}
