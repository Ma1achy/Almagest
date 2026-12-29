import { expect, it } from 'vitest';
import { makeSystem } from '../../../../../src/universe/systems/make';
import { AU } from '../../../../../src/universe/systems/record';
import { solar } from '../../../../../src/universe/time/solar';

it('puts water ice in a generated belt only where its natal disc supplies it', () => {
  const systems = Array.from({ length: 30 }, (_, i) => makeSystem({ seed: i + 1, mass: 1, age: 4.6, metals: 0 }));
  const dry = systems.flatMap(system => system.belts.map(belt => ({ belt, disc: system.discs![belt.about]! })))
    .filter(({ belt, disc }) => belt.outer < disc.waterLineAu * AU);
  expect(dry.length).toBeGreaterThan(0);
  expect(dry.every(({ belt }) => belt.ice === 0)).toBe(true);
  const cold = systems.flatMap(system => system.belts.map(belt => ({ belt, disc: system.discs![belt.about]! })))
    .filter(({ belt, disc }) => belt.inner > disc.waterLineAu * AU && belt.outer < disc.settlingAu * AU);
  expect(cold.length).toBeGreaterThan(0);
  expect(cold.every(({ belt }) => belt.ice > 0)).toBe(true);
});

it('cannot make a cold water-ice ring in a disc without oxygen', () => {
  const cold = Array.from({ length: 30 }, (_, i) => makeSystem({
    seed: i + 1, mass: 1, age: 4.6, metals: 0, elements: { ...solar, O: 0 },
  })).flatMap(system => system.bodies.filter(body => body.warmth < 150 && body.ring));
  expect(cold.length).toBeGreaterThan(0);
  expect(cold.every(body => body.ring!.ice === 0)).toBe(true);
});
