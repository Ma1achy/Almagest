import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { barren, commonIn, specIn, withLife } from '../../src/universe/common';
import { makeSystem } from '../../src/universe/systems/make';
import { livingPlanet } from '../../src/kinds/planet/living/of-body';
import { galaxy, haloPath } from '../../src/universe/census/galaxy';
import { T_NOW } from '../../src/universe/members';
import { roundsOf, homely } from '../../src/makers/craft/round';

const stars = Array.from({ length: 240 }, (_, i) => ({ seed: 77 + 104729 * i, age: 4.6, mass: .75 + i % 6 / 12, metals: 0 }));
const digest = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
it('keeps every number of the original systems, living planets and galaxies with both shares down', () => {
  const how = commonIn({ imagined: 0, peoples: 0 });
  const systems = stars.map(star => withLife(makeSystem(specIn(star, how)), how));
  const worlds = systems.flatMap(s => s.bodies.filter(b => b.make === 'sea').map(b => livingPlanet(s, b)));
  const galaxies = stars.slice(0, 24).map(({ seed }) => galaxy({ name: { hi: 1, lo: seed }, path: haloPath(1e12, 0), t: T_NOW }));
  // source: JSON records of these seeds on this line at commit 762a2fe52, before the universe controls were joined.
  expect([systems, worlds, galaxies].map(digest)).toEqual([
    'd7849f507aaacfe0fb81c82c0815c4a4e3e0453e81c5f848dfdad7a901a8ef0b',
    '54aa95e540016f0af6bdfa964c32b20e403768090a5d3cc3bd4926f0715ca799',
    '0f949547f93d92603fd9b3f1444407c3d90d09e5a77297d05f88c4120b3d2ee2',
  ]);
});
it('warns about the life the oldest stars cannot support yet', () => {
  expect(barren(commonIn({ began: 1 }))).toEqual(['Too young for land plants or peoples']);
  expect(barren(commonIn({ began: 3.2 }))).toEqual(['Too young for peoples']);
  expect(barren(commonIn({ began: 3.4 }))).toEqual([]);
});
it('only builds stations above worlds with living seas', () => {
  const homes = stars.flatMap(star => {
    const s = withLife(makeSystem(star), commonIn({ peoples: 1 }));
    return s.bodies.filter(b => homely(s, b) && roundsOf(s, b).some(r => r.kind === 'space-station')).map(b => livingPlanet(s, b));
  });
  expect(homes.length).toBeGreaterThan(0);
  expect(homes.every(p => p.water && (p.gases.o2 ?? 0) > .02)).toBe(true);
});
it('changes the chance of giant planets and of multiple stars separately', () => {
  const census = (giants: number, multiples: number) => {
    const systems = stars.map(star => makeSystem(specIn(star, commonIn({ giants, multiples }))));
    const pairs = systems.filter(s => s.pairs.length).length;
    const large = systems.filter(s => s.bodies.some(b => b.make === 'giant' && b.mass > 5e26)).length;
    return { large, pairs };
  };
  const ours = census(1, 1);
  expect(census(0, 1)).toEqual({ large: 0, pairs: ours.pairs });
  expect(census(2, 1).large).toBeGreaterThan(ours.large);
  expect(census(1, 0).pairs).toBe(0);
  expect(census(1, 2).pairs).toBeGreaterThan(ours.pairs);
});
