import { expect, it } from 'vitest';
import { extinctionPerKm } from '../../../../../../src/core/physics/light/dust/extinction';

it('thins light in a water cloud by tens per kilometre', () => {
  // source: 0.3 g/m³ of 10 µm drops, 3 LWC / (2 density radius)
  expect(extinctionPerKm(3e-4, 10, 1000)).toBeCloseTo(45, 9);
});
