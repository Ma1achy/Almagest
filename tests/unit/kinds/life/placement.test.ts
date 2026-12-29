import { expect, it } from 'vitest';
import type { WorldSites } from '../../../../src/engine/run/worlds/sites';
import { fern } from '../../../../src/kinds/life/fern/world';
import { tree } from '../../../../src/kinds/life/tree/world';
import { herb } from '../../../../src/kinds/life/herb/world';
import { wildOn } from '../../../../src/kinds/life/alien-plants/world';
import { WORLDS } from '../../../../src/makers/land/planet-sites/living/record';

const land = { seed: 12, gravity: 9.6, oldestGyr: 1.5, grown: true, planet: { ...WORLDS.wet, age: 1.5, gases: { o2: 0.05 } } };
const scene = (ground: typeof land) => ({ time: 0n, spheres: [{ land: ground }] }) satisfies WorldSites;

it('keeps late land plants off young worlds even when atmospheric oxygen is present', () => {
  expect(tree.wanted?.(scene(land))).toBeNull();
  expect(herb.wanted?.(scene(land))).toBeNull();
  expect(fern.wanted?.(scene(land))).toBeNull();
});

it('keeps ferns off anoxic ground', () => {
  const planet = { ...land.planet, age: 4.5, gases: { o2: 0 } };
  expect(fern.wanted?.(scene({ ...land, grown: false, planet }))).toBeNull();
});

it('admits a methane flora by its own habitat with imagined life enabled', () => {
  const planet = {
    ...WORLDS.wet, age: 4.5, warmth: 90, pressure: 150000, gravity: 1.35,
    gases: { ch4: 0.05 }, imagined: 7, past: { world: 12, star: 5772, light: 0.01 },
  };
  expect(wildOn({ ...land, planet, grown: false })?.name).toBe('mere');
  expect(wildOn({ ...land, planet: { ...planet, gases: {} }, grown: false })).toBeNull();
  expect(wildOn({ ...land, planet: { ...planet, imagined: undefined }, grown: false })).toBeNull();
});
