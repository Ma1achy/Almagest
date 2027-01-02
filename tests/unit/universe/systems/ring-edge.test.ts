import { expect, it } from 'vitest';
import { cohesiveLimitM, rocheLimitM } from '../../../../src/core/physics/orbits/roche';
import { lifeOfSystem } from '../../../../src/universe/ages/system';
import { bodyOf } from '../../../../src/universe/systems/record';
import { makeSystem } from '../../../../src/universe/systems/make';

it('sets the outer edge of generated rings at their material Roche limit', () => {
  const planets = Array.from({ length: 24 }, (_, i) => makeSystem({ seed: i + 1, mass: 1, age: 4.6, metals: 0, giants: 2 }).bodies).flat();
  const ringed = planets.filter(body => body.ring);
  expect(ringed.length).toBeGreaterThan(0);
  for (const { ring, radius, mass } of ringed) {
    // source: material bulk densities used by the system maker for ice and rock rings
    const particleDensityKgM3 = ring!.ice > 0 ? 540 : 1500;
    const densityKgM3 = mass / (4 * Math.PI * radius ** 3 / 3);
    const limitM = rocheLimitM(radius, densityKgM3 / particleDensityKgM3, 'fluid');
    expect(ring!.outer / limitM).toBeCloseTo(1, 5);
  }
});

it('sets the edge of a torn moon’s ring by the density and the strength of what it was made of', () => {
  const rho = 2000, planet = 6e6, fluid = rocheLimitM(planet, 5500 / rho, 'fluid');
  expect(cohesiveLimitM(planet, 5500, rho, 1e5, 0)).toBeCloseTo(fluid, 3);
  const big = cohesiveLimitM(planet, 5500, rho, 4e5, 2.5e5), small = cohesiveLimitM(planet, 5500, rho, 9e3, 2.5e5);
  expect(big).toBeLessThan(fluid);
  expect(big / fluid).toBeGreaterThan(.95);
  expect(small).toBeLessThan(.7 * big);
  let past = 0, within = 0;
  for (let seed = 1; seed < 400; seed++) {
    const life = lifeOfSystem({ seed, mass: 1, age: 4.6, metals: 0 });
    for (const change of life.changes) {
      if (change.kind !== 'moon torn apart') continue;
      const later = life.at(change.moment + 3_155_760_000n);
      const ring = later.ok ? bodyOf(later.value.system, change.by!)?.ring : undefined;
      if (!ring) continue;
      expect(ring.outer).toBeGreaterThan(1.1 * ring.inner);
      if (ring.outer > 2.4 * bodyOf(life.today, change.by!)!.radius) past++; else within++;
    }
  }
  expect(past).toBeGreaterThan(0);
  expect(within).toBeGreaterThan(0);
});
