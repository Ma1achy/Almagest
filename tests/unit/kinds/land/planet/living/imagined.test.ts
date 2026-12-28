import { expect, it } from 'vitest';
import { withLife } from '../../../../../../src/universe/common';
import { makeSystem } from '../../../../../../src/universe/systems/make';
import { livingPlanet } from '../../../../../../src/makers/land/planet-sites/living/of-body';
import { keyOf } from '../../../../../../src/makers/land/planet-sites/living/ground/relief';

it('a planet carries the seed of its imagined life beside its record, and is else the same planet with the same map', () => {
  let seen = 0;
  for (let seed = 1; seed < 40; seed++) {
    const s = makeSystem({ seed, mass: 1, age: 4.6, metals: 0 }), full = withLife(s, { imagined: 1, peoples: 0 }), none = withLife(s, { imagined: 0, peoples: 0 });
    s.bodies.forEach((b, i) => {
      if (b.make !== 'sea') return;
      const plain = livingPlanet(s, b), with_ = livingPlanet(full, full.bodies[i]!), { imagined, suns, ...rest } = with_; seen++; void suns;
      expect('imagined' in plain).toBe(false); expect(livingPlanet(none, none.bodies[i]!)).toEqual(plain);
      expect(imagined).toBe(full.bodies[i]!.carries!.imagined); expect(rest).toEqual(plain); expect(keyOf(with_, b.radius)).toBe(keyOf(plain, b.radius));
    });
  }
  expect(seen).toBeGreaterThan(2);
});
