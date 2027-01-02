import { expect, it } from 'vitest';
import { tide } from '../../../../src/engine/simulate/worlds/grown';
import { kindOf } from '../../../../src/kinds/land/planet/giants/look';
import { giantPlanet } from '../../../../src/makers/land/planet-sites/living/of-body';
import { worldPart } from '../../../../src/session/star-systems/world';
import { turnOf } from '../../../../src/universe/systems/orbits/orbit';
import { sortOf } from '../../../../src/makers/land/planet-sites/made';
import { insideInputFromBody } from '../../../../src/makers/cosmos/interiors/face';
import { worldLandAt } from '../../../../src/session/deep-field/dated-surface';
import { planetsFrom } from '../../../../src/session/deep-field/faces';
import { HOME_GALAXY_KEY, HOME_SYSTEM_STAR } from '../../../../src/universe/address/home';
import { placeKey } from '../../../../src/universe/address/place-key';
import { standIns } from '../../names/stand-in';
import { elements, totalMass } from '../../../../src/universe/elements';
import { solarSystemRecord } from '../../../../src/universe/systems/laid/solar';

it('conserves each element from the bulk into the measured Solar System layers', () => {
  const system = solarSystemRecord();
  for (const body of system.bodies.filter(b => b.kind !== 'star')) {
    const mix = body.mix!;
    expect(totalMass(mix.elements), body.id).toBeCloseTo(1, 13);
    expect(mix.pressurePa, body.id).toBeCloseTo(body.air, 7);
    for (const element of elements) {
      const layers = Object.values(mix.layers);
      expect(layers.reduce((mass, layer) => mass + layer[element], 0), `${body.id} ${element}`).toBeCloseTo(mix.elements[element], 13);
    }
  }
});

it('delivers measured air, temperatures and water through the ordinary interior and dated ground paths', async () => {
  const system = solarSystemRecord();
  const take = standIns({ births: { system, ageMyr: system.spec.age * 1000 } });
  for (const id of ['Earth', 'Mars', 'Venus']) {
    const body = system.bodies.find(b => b.id === id)!;
    const address = placeKey({ galaxy: HOME_GALAXY_KEY, star: HOME_SYSTEM_STAR, body: id });
    const asked = { address, moment: 0n };
    const surface = await worldLandAt(take, asked);
    const planet = await planetsFrom(take).of(asked);
    expect(planet.ok, id).toBe(true);
    expect(surface.ok, id).toBe(true);
    if (!surface.ok) continue;
    expect(!!surface.value.recipe?.land, id).toBe(true);
    const inside = insideInputFromBody(system, body);
    expect(inside.surfacePressurePa, id).toBe(body.air);
    if (id === 'Venus') {
      expect(inside.surfacePressurePa).toBe(9.2e6);
      expect(inside.surfaceWarmthK).toBe(737);
      const made = surface.value.recipe?.land.made;
      expect(made !== undefined && sortOf(made) === 'lava').toBe(false);
    }
    if (id === 'Earth') {
      expect(inside.ironShare).toBe(.325);
      expect(inside.waterShare).toBe(.00023);
      expect(inside.belts?.gases.o2).toBe(.20946);
      expect(surface.value.past?.now.sea).toBe('liquid');
      expect(surface.value.recipe?.planet).toMatchObject({ water: .71, gases: { o2: .20946, ar: .00934, co2: .00042 }, haze: .12, hazeKind: 'salt' });
    }
  }
});

it('carries the measured appearance, albedo and interior heating to the existing planet and sphere readers', () => {
  const system = solarSystemRecord();
  const cases = [
    ['Jupiter', 'jupiter', .503, 7.485], ['Saturn', 'saturn', .342, 2.84],
    ['Uranus', 'uranus', .30, .042], ['Neptune', 'neptune', .29, .433],
  ] as const;
  for (const [id, name, albedo, fluxWm2] of cases) {
    const body = system.bodies.find(b => b.id === id)!;
    const planet = giantPlanet(system, body);
    expect(kindOf(planet), id).toBe(name);
    expect(planet.internalFluxWm2, id).toBe(fluxWm2);
    const sphere = worldPart(system, body, [0, 0, 0], turnOf(system, body, 0n), 0n);
    expect(sphere.albedo, id).toBe(albedo);
  }
  const io = system.bodies.find(b => b.id === 'Io')!;
  expect(tide(system, io)).toBe(2);
});
