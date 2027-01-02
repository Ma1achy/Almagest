import { expect, it } from 'vitest';
import { roundsOf } from '../../../src/makers/built/craft/round';
import { outward } from '../../../src/universe/systems/orbits/outward';
import { worksPart } from '../../../src/session/star-systems/works';
import { withLife } from '../../../src/universe/common';
import { makeSystem } from '../../../src/universe/systems/make';

it('does not place legacy population-based craft around a visited world', () => {
  for (let index = 0; index < 2500; index++) {
    const system = withLife(makeSystem({ seed: 77 + 104729 * index, mass: 0.75 + (index % 6) / 12, age: 4.6, metals: 0 }),
      { imagined: 0, peoples: 0.5 });
    const world = system.bodies.find(body => roundsOf(system, body).some(work => work.kind === 'space-station'));
    if (!world) continue;
    expect(worksPart(system, world, 5 * world.radius, undefined, outward(system)).every(work => work.kind === 'made-thing')).toBe(true);
    return;
  }
  throw new Error('Expected a seeded world with craft from the old placer');
});
