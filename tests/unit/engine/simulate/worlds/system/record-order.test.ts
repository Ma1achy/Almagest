import { expect, it } from 'vitest';
import { placed, surfaceOf, systemFrame } from '../../../../../../src/session/star-systems/scene';
import { outward } from '../../../../../../src/universe/systems/orbits/outward';
import { sceneFrame } from '../../../../../../src/universe/time/scene-frames';
import { makeSystem } from '../../../../../../src/universe/systems/make';
import { places } from '../../../../../../src/universe/systems/orbits/orbit';
import { AU, EARTH_KG, EARTH_M, type Body, type StarSystem, type Vector3 } from '../../../../../../src/universe/systems/record';

function fixtureSystem(): StarSystem {
  const base = makeSystem({ seed: 5, mass: 1, age: 4.6, metals: 0 });
  const sun = base.bodies.find(b => b.kind === 'star')!;
  const orbit = (au: number) => ({ a: au * AU, e: 0.01, inc: 0, node: 0, peri: 0, phase: 0 });
  const common = { kind: 'planet' as const, about: sun.id, temperature: 0, day: 86400, tilt: 0.3, lean: 0, turn: 0, locked: false };
  const bodies: Body[] = [
    sun,
    { ...common, id: 'sea1', name: 'Ocean', make: 'sea', orbit: orbit(1.0), mass: EARTH_KG, radius: EARTH_M, warmth: 288, air: 1e5, seed: 101 },
    { ...common, id: 'thick1', name: 'Thick rock', make: 'rock', orbit: orbit(1.3), mass: 1.4 * EARTH_KG, radius: 1.1 * EARTH_M, warmth: 250, air: 1.5e5, seed: 102 },
    { ...common, id: 'dry1', name: 'Dry rock', make: 'rock', orbit: orbit(1.6), mass: 0.2 * EARTH_KG, radius: 0.6 * EARTH_M, warmth: 215, air: 700, seed: 103 },
    { ...common, id: 'cloud1', name: 'Cloud world', make: 'cloud', orbit: orbit(0.75), mass: 0.9 * EARTH_KG, radius: 0.95 * EARTH_M, warmth: 420, air: 2e6, seed: 104 },
    { ...common, id: 'ice1', name: 'Ice world', make: 'ice', orbit: orbit(4.0), mass: 0.4 * EARTH_KG, radius: 0.8 * EARTH_M, warmth: 110, air: 5e4, seed: 105 },
    { ...common, id: 'giant1', name: 'Gas giant', make: 'giant', orbit: orbit(5.2), mass: 300 * EARTH_KG, radius: 11 * EARTH_M, warmth: 125, air: 0, seed: 106 },
  ];
  return { ...base, bodies };
}

it('never changes a body land, planet, or air with nearness order or eye distance', () => {
  const system = fixtureSystem();
  const frame = systemFrame(system, sceneFrame(1), [0, 0, 0]);
  const flip = outward(system), where = places(system, 0n);
  const worlds = system.bodies.filter(b => b.kind !== 'star');

  const expected = new Map(worlds.map(b => {
    const rec = surfaceOf(system, b, 0n);
    return [b.id, { land: rec.land, planet: rec.planet, air: rec.air }];
  }));

  expect(expected.get('sea1')?.planet).toBeDefined();
  expect(expected.get('sea1')?.land?.planet).toBeDefined();
  expect(expected.get('thick1')?.land?.planet).toBeDefined();
  expect(expected.get('cloud1')?.land).toBeDefined();
  expect(expected.get('cloud1')?.air).toBeDefined();
  expect(expected.get('giant1')?.planet?.giant).toBe(true);

  const views: (Vector3 | null)[] = [
    null,
    [50 * AU, 0, 0],
    ...worlds.map(b => {
      const p = flip(where.get(b.id)!);
      return [p[0] + 3 * b.radius, p[1], p[2]] as Vector3;
    }),
  ];

  for (const eye of views) {
    const scene = placed(system, frame, 0n, eye, 32);
    for (const b of worlds) {
      const sphere = scene.spheres.find(s => s.id === b.id)!;
      expect(sphere, `${b.id} missing`).toBeDefined();
      const want = expected.get(b.id)!;
      expect(sphere.land, `${b.id} land at ${eye}`).toEqual(want.land);
      expect(sphere.planet, `${b.id} planet at ${eye}`).toEqual(want.planet);
      expect(sphere.air, `${b.id} air at ${eye}`).toEqual(want.air);
    }
  }
});
