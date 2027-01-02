import { expect, it } from 'vitest';
import { rustedIronShare } from '../../../../../src/makers/land/planet-sites/rust';
import { surfaceToday } from '../../../../../src/session/star-systems/surface';
import { laidSystem } from '../../../../../src/universe/systems/laid';
import { makeSystem } from '../../../../../src/universe/systems/make';

const sol = laidSystem('sol'), mars = sol.bodies.find(({ name }) => name === 'Mars')!;

it('rusts Mars by the water it lost, and not a rocky world only because it has air', () => {
  const other = makeSystem({ seed: 3, mass: 1, age: 4.5, metals: 0 }), dense = other.bodies.find(({ name }) => name === 'Planet 6')!;
  expect(dense.make).toBe('rock');
  expect(dense.air).toBeGreaterThan(4e4);
  expect(surfaceToday(other, dense).land?.rusty).toBe(undefined);
  expect(surfaceToday(sol, mars).land?.rusty).toBe(true);
});

it('needs iron, water, air and time', () => {
  const mix = mars.mix!, { crust } = mix.layers, share = (change: object, gyr = 3.9) => rustedIronShare({ ...mars, ...change }, gyr);
  expect(share({})).toBeGreaterThan(.9);
  expect(share({ mix: { ...mix, layers: { ...mix.layers, crust: { ...crust, Fe: 0 } } } })).toBe(0);
  expect(share({ mix: { ...mix, water: 0, gases: { co2: 1 } } })).toBe(0);
  expect(share({ air: 1 })).toBeLessThan(.05);
  expect(share({}, .05)).toBeLessThan(.2);
  expect(share({ warmth: 170 })).toBeLessThan(.1);
});
