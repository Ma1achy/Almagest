import { expect, it } from 'vitest';
import { airLevels } from '../../../../../src/core/physics/matter/weather/air-column';
import { gasScaleM } from '../../../../../src/core/physics/matter/gas-scale';
import { airMaterial } from '../../../../../src/engine/render/volume/air/profile';
import { fallOf } from '../../../../../src/makers/land/planet-sites/living/column';
import { JUPITER, WORLDS, type Planet } from '../../../../../src/makers/land/planet-sites/living/record';

const over = (p: Planet) => { const air = airMaterial(p)!, scaleM = gasScaleM(air, p.gravity); return { scaleM, at: airLevels(air.pressurePa, scaleM, fallOf(p)) }; };
const EARTH: Planet = { ...WORLDS.wet, gravity: 9.80665, gases: { o2: .2095, co2: .00042 } };

// source: U.S. Standard Atmosphere 1976, km, pressure and density as shares of the ground's
it.each([[5, .5331, .6012], [10, .2615, .3376], [20, .05457, .07258], [30, .01181, .01503], [40, .002834, .003262], [50, .000787, .000838], [60, .000217, .000253]])('has the air of the Earth at %i km within a sixth up to 30 km and a third over that', (km, pressure, density) => {
  const level = over(EARTH).at(km * 1e3), most = km > 35 ? 1.35 : 1.17;
  for (const [ours, real] of [[level.pressure, pressure], [level.density, density]] as const) { expect(ours / real).toBeLessThan(most); expect(ours / real).toBeGreaterThan(1 / most); }
});

it('has the pressure of Titan as Huygens measured it on its way down', () => {
  const { at } = over({ ...WORLDS.thick, water: 0, gravity: 1.352, warmth: 93.65, pressure: 1.467e5, gases: { ch4: .0565 } });
  expect(at(1e4).pressure).toBeCloseTo(.6, 1);
  expect(at(4e4).pressure).toBeCloseTo(.0886, 1);
});

it.each([['the Earth', EARTH], ['a sea without oxygen', { ...EARTH, gases: { co2: .01 } }], ['a thick air', WORLDS.thick], ['Mars', WORLDS.dry], ['Jupiter', JUPITER]] as const)('stacks over %s all the gas that its pressure says, less and less of it with height', (_, world) => {
  const { scaleM, at } = over(world), dz = scaleM / 50;
  let all = 0, before = 1;
  for (let z = dz / 2; z < 14 * scaleM; z += dz) { const { density } = at(z); expect(density).toBeLessThan(before); before = density; all += density * dz; }
  expect(all / scaleM).toBeCloseTo(1, 2);
});

it('leaves an air too thin to be turned over as warm as its ground', () => {
  const { scaleM, at } = over(WORLDS.dry);
  for (const scales of [.5, 2, 6]) expect(at(scales * scaleM).density).toBeCloseTo(Math.exp(-scales), 3);
});
