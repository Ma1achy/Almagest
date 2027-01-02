import { expect, it } from 'vitest';
import { meanRadiusM, equatorRadiusM, evenShareOf, spunFlattening } from '../../../../../src/core/physics/dynamics/figure';
import { insideInputFromBody, solveInside } from '../../../../../src/makers/cosmos/interiors/face';
import { equatorM, equatorOverPole } from '../../../../../src/makers/land/planet-sites/land/ground/datum-radius';
import { giantPlanet } from '../../../../../src/makers/land/planet-sites/living/of-body';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';
import { makeSystem } from '../../../../../src/universe/systems/make';
import { SOLAR_SYSTEM_PRESETS } from '../../../../../src/makers/cosmos/interiors/presets';

// source: NASA planetary fact sheets (NSSDC), volumetric mean radius and ellipticity. Uranus and Neptune: Helled, Anderson and Schubert 2010, a body turning as one in their magnetic spins has 25559 and 25052 km, 24810 and 24357 km; the shape of Uranus, 0.0229, holds its winds. Saturn's inside carries its mass too far out, 0.238 for the 0.218 of Militzer and Hubbard 2023
it.each([['jupiter', 69911, 0.06487, 0.04], ['saturn', 58232, 0.09796, 0.05], ['uranus', 25362, 0.01984, 0.04], ['neptune', 24622, 0.01826, 0.04], ['earth', 6371, 0.00335, 0.04]] as const)('flattens %s as it is measured', (name, radiusKm, flattening, within) => {
  const inside = solveInside({ ...SOLAR_SYSTEM_PRESETS[name]!, radiusM: radiusKm * 1e3 });
  expect(inside.ok && Math.abs(inside.value.shape.flattening / flattening - 1)).toBeLessThan(within);
});

// source: Maclaurin's closed form for even density, worked out apart from the code for flattenings of 0.05, 0.1, 0.2 and 0.4
it.each([[0.0395, 0.05], [0.078, 0.1], [0.151, 0.2], [0.2724, 0.4]])('gives an even body of spin %f the flattening %f', (spin, flattening) => {
  expect(spunFlattening(spin, 1)).toBeCloseTo(flattening, 3);
});

it('goes over into the first order for slow spins, leaves a still body round and keeps the volume', () => {
  expect(spunFlattening(1e-6, 1)).toBeCloseTo(1.25e-6, 9);
  expect(spunFlattening(0, 1)).toBe(0);
  expect(evenShareOf(0.4)).toBeCloseTo(1, 12);
  expect(equatorRadiusM(1, 0.3) ** 3 * 0.7).toBeCloseTo(1, 12);
});

it('gives a generated giant the flattening of its own inside, and keeps the measured one of Saturn', () => {
  const system = makeSystem({ seed: 10, mass: 1, age: 4.6, metals: 0 }), body = system.bodies.find(({ make }) => make === 'giant')!;
  const planet = giantPlanet(system, body), inside = solveInside(insideInputFromBody(system, body));
  expect(planet.flattening).toBeGreaterThan(0.05);
  expect(inside.ok && inside.value.shape.flattening).toBe(planet.flattening);
  const saturn = { radiusM: meanRadiusM(6.0268e7, WORLDS.giant.flattening), planet: WORLDS.giant };
  expect(equatorM(saturn)).toBeCloseTo(6.0268e7, 0);
  expect(1 - 1 / equatorOverPole(saturn)).toBeCloseTo(0.09796, 9);
});
