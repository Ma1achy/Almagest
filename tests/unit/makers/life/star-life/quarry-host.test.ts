import { expect, it } from 'vitest';
import { atmosphericCarbonKg, starHostFromSystem } from '../../../../../src/makers/life/star-life/spread/host';
import { makeSystem } from '../../../../../src/universe/systems/make';
import { AU, bodyOf, type Body } from '../../../../../src/universe/systems/record';
import { nitrogen } from '../../../../../src/universe/systems/air/sea';

it('uses the recorded circumbinary atmosphere for each star the world orbits', () => {
  const system = makeSystem({ seed: 12, mass: 1, age: 4.5, metals: 0 });
  const planet = bodyOf(system, 'AC2')!;
  expect(planet.about).toBe('AC');
  expect(planet.mix!.gases.co2).toBeCloseTo(0.9915, 4);
  for (const star of ['A', 'C']) {
    const world = starHostFromSystem(system, star)?.worlds.find(world => world.id === planet.id);
    expect(world).toMatchObject({
      orbitAu: planet.orbit!.a / AU,
      surfacePressurePa: planet.air,
      co2Share: planet.mix!.gases.co2,
      n2Share: nitrogen(planet.mix!.gases),
    });
    expect(atmosphericCarbonKg(world!)).toBe(planet.mass * planet.mix!.layers.air.C);
  }
});

it('uses a moon’s own gas and its planet’s stellar orbit', () => {
  const system = makeSystem({ seed: 12, mass: 1, age: 4.5, metals: 0 });
  const planet = bodyOf(system, 'AC2')!;
  const gases = { co2: 0.75, ch4: 0.125, so2: 0.0625 };
  const moon: Body = {
    ...planet, id: 'AC2-test', kind: 'moon', about: planet.id,
    orbit: { ...planet.orbit!, a: 1e9 }, air: planet.air / 2, mix: { ...planet.mix!, gases },
  };
  system.bodies.push(moon);
  expect(starHostFromSystem(system, 'C')?.worlds.find(world => world.id === moon.id)).toMatchObject({
    orbitAu: planet.orbit!.a / AU,
    surfacePressurePa: moon.air,
    co2Share: gases.co2,
    ch4Share: gases.ch4,
    n2Share: nitrogen(gases),
  });
});

it('leaves worlds with unrecorded pressurised air out of the quarry candidates', () => {
  const system = makeSystem({ seed: 12, mass: 1, age: 4.5, metals: 0 });
  const star = bodyOf(system, 'A')!;
  const planet = bodyOf(system, 'AC2')!;
  const unrecorded: Body = { ...planet, id: 'A-test', about: star.id, make: 'cloud', air: 1e5, warmth: 300 };
  delete unrecorded.mix;
  system.bodies.push(unrecorded);
  const host = starHostFromSystem(system, 'A');
  expect(host?.worlds.some(world => world.id === unrecorded.id)).toBe(false);
  expect(host?.unrecordedAirWorlds).toContain(unrecorded.id);
});
