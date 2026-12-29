import { expect, it } from 'vitest';
import { AU, SUN_KG, SUN_M, luminosity, type Body, type Orbit, type StarSystem } from '../../../../../src/universe/systems/record';
import { places } from '../../../../../src/universe/systems/orbits/orbit';
import { stellarLightAt } from '../../../../../src/universe/systems/orbits/stellar-light';
import { steps } from '../../../../../src/universe/time/clock';
import { livingMoonsAt } from '../../../../../src/universe/births/satellites/moons';

it('dilutes each star at its own distance from a world of the secondary', () => {
  const orbit = (a: number): Orbit => ({ a, e: 0, inc: 0, node: 0, peri: 0, phase: 0 });
  const primary: Body = {
    id: 'A', name: 'A', kind: 'star', make: 'star', about: null, orbit: null, mass: 2.5 * SUN_KG, radius: 2.2 * SUN_M,
    temperature: 9800, warmth: 9800, day: 86400, tilt: 0, turn: 0, lean: 0, locked: false, air: 0,
  };
  const secondary: Body = { ...primary, id: 'B', name: 'B', mass: 0.2 * SUN_KG, radius: 0.23 * SUN_M, temperature: 3100 };
  const world: Body = { ...primary, id: 'B1', name: 'B1', kind: 'planet', make: 'rock', about: 'B', orbit: orbit(0.06 * AU), mass: 6e24, radius: 6e6, warmth: 300, temperature: 0 };
  const moon: Body = { ...world, id: 'B1-a', kind: 'moon', about: 'B1', orbit: orbit(3e7), radius: 1.6e6, mass: 7e22 };
  const system: StarSystem = {
    spec: { seed: 1, mass: 2.5, age: 1, metals: 0 },
    bodies: [primary, secondary, world, moon], belts: [], pairs: [{ id: 'AB', members: ['A', 'B'], about: null, orbit: orbit(108 * AU) }],
  };
  const where = places(system, 0n);
  const darkPrimary = { ...system, bodies: [{ ...primary, temperature: 0 }, secondary, world, moon] };
  const companionLight = livingMoonsAt(system, 0n)[0]!.hostReflectedAndThermalWm2 - livingMoonsAt(darkPrimary, 0n)[0]!.hostReflectedAndThermalWm2;
  const distanceM = Math.hypot(...where.get(world.id)!.map((x, i) => x - where.get(primary.id)![i]!));
  expect(companionLight).toBeCloseTo(luminosity(primary) / (4 * Math.PI * distanceM ** 2) * 0.15 * 0.5 * (world.radius / moon.orbit!.a) ** 2, 10);
  const [a, b] = stellarLightAt(system, where, where.get('B1')!);
  expect(a!.star).toBe(primary);
  expect(a!.distanceM / AU).toBeCloseTo(108.06, 9);
  expect(b!.distanceM / AU).toBeCloseTo(0.06, 9);
  expect(a!.fluxWm2).toBeCloseTo(luminosity(primary) / (4 * Math.PI * (108.06 * AU) ** 2), 10);
  expect(b!.fluxWm2).toBeCloseTo(luminosity(secondary) / (4 * Math.PI * (0.06 * AU) ** 2), 8);
  const later = places(system, steps(2e6));
  expect(stellarLightAt(system, later, later.get('B1')!)[0]!.fluxWm2).not.toBe(a!.fluxWm2);
});
