import { expect, it } from 'vitest';
import { rocheLimitM } from '../../../../src/core/physics/orbits/roche';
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
