import { expect, it } from 'vitest';
import { iceCarriesKg } from '../../../../../src/core/physics/matter/ice-bearing';

it('carries 80 kg at 4.8 cm on Earth, four times as much at twice the thickness, and nothing between floes', () => {
  expect(iceCarriesKg(0.048, 1, 9.81)).toBeCloseTo(80, -1);
  expect(iceCarriesKg(0.2, 1, 9.81) / iceCarriesKg(0.1, 1, 9.81)).toBeCloseTo(4);
  expect(iceCarriesKg(0.1, 1, 1.35)).toBeGreaterThan(iceCarriesKg(0.1, 1, 9.81));
  expect(iceCarriesKg(2, 0.3, 9.81)).toBe(0);
});
