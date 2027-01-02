import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { barren, commonIn, specIn, withLife } from '../../../src/universe/common';
import { makeSystem } from '../../../src/universe/systems/make';
import { livingPlanet } from '../../../src/makers/land/planet-sites/living/of-body';
import { roundsOf, homely } from '../../../src/makers/built/craft/round';

const stars = Array.from({ length: 240 }, (_, i) => ({ seed: 77 + 104729 * i, age: 4.6, mass: .75 + i % 6 / 12, metals: 0 }));
const digest = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
async function original() {
  const { commonIn, specIn, withLife } = await import('../../../src/universe/common');
  const { makeSystem } = await import('../../../src/universe/systems/make');
  const { livingPlanet } = await import('../../../src/makers/land/planet-sites/living/of-body');
  const { galaxy, haloPath } = await import('../../../src/universe/census/galaxy');
  const { T_NOW } = await import('../../../src/universe/catalogue/members');
  const how = commonIn({ imagined: 0, peoples: 0 });
  const systems = stars.map(star => withLife(makeSystem(specIn(star, how)), how));
  const worlds = systems.flatMap(s => s.bodies.filter(b => b.make === 'sea').map(b => livingPlanet(s, b)));
  const galaxies = stars.slice(0, 24).map(({ seed }) => galaxy({ name: { hi: 1, lo: seed }, path: haloPath(1e12, 0), t: T_NOW }));
  return [systems, worlds, galaxies].map(digest);
}
// source: JSON records of these seeds, made with det.ts alone, renewed after ac9540f17 (8c641166c ring Roche edge), 44847668b (49b79014d natal-disc belts/rings, 8141fbc5c moon layers), 8efd98ec1 (cooling.ts), and 4ae0bbb49 (galaxy line & uneven).
// source: compared record by record: be23ae971 gives sea worlds the albedo of their own surface and air (their warmth and what their water holds), 841c85435 turns the sky of a world the right way round, 942fccee5 gives the crust of seven of the 65 sea worlds, all colder than 230 K, and nothing else
const ORIGINAL = [
  '1997422943111d8f2902bb9ada8586faa804e106f5f57672146edcafb5f90f8a',
  '538d6f56c64eab92d33ad4be4d737b8054709e6873e829a190feda65c0503bd8',
  '244dd52d237b5c7790ac2c266ac15d8d7a3c6b3d1c0a4daa21fcce0766711034',
];
it('keeps every number of the original systems, living planets and galaxies with both shares down', async () => {
  expect(await original()).toEqual(ORIGINAL);
});
it('makes the same numbers on a machine that rounds its own functions otherwise', async () => {
  const sky = () => import('../../../src/universe/sky/index');
  const brightness = (await sky()).firstLight(3800, .76);
  vi.resetModules();
  const inexact = ['acos', 'asin', 'asinh', 'atan', 'atan2', 'cbrt', 'cos', 'cosh', 'exp', 'expm1', 'log', 'log10', 'log1p', 'log2', 'pow', 'sin', 'sinh', 'tan', 'tanh'] as const;
  for (const name of inexact) {
    const real = Math[name] as (...of: number[]) => number;
    vi.spyOn(Math, name).mockImplementation((...of: number[]) => real(...of) * (1 + Number.EPSILON));
  }
  try {
    expect((await sky()).firstLight(3800, .76)).toBe(brightness);
    expect(await original()).toEqual(ORIGINAL);
  } finally { vi.restoreAllMocks(); vi.resetModules(); }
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
