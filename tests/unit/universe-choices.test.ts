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
  // source: JSON records of these seeds before the universe controls changed.
  expect([systems, worlds, galaxies].map(digest)).toEqual([
    '238334902dfad94bd31ccd2ef766dbecf3fd55208e079fcdde51d1ad0d10fe32',
    '1e488fa2f5f7af9d244254aa1983803ae00bfff8b989271c8809a88a0456e053',
    'ceb7bb30cf334b33178cb365537644dad29aab580060c005c77447324746763f',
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
