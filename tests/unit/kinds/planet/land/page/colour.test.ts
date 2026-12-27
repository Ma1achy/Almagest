/** A world whose record gives its ground a colour (kinds/planet/living/record.ts, `ground`). */
import { expect, it } from 'vitest';
import { groundSent, reflectance } from '../../../../../../src/kinds/planet/land/page/spectra';

const RUST = [0.35, 0.084, 0.032] as const;
it('has that colour, and darker soils stay darker', () => {
  for (const s of ['basalt', 'sandstone', 'dust', 'shale'] as const) { const [r, g, b] = [0.61, 0.55, 0.465].map(um => groundSent(s, um, RUST)) as [number, number, number]; expect(r / g).toBeCloseTo(RUST[0] / RUST[1], 5); expect(g / b).toBeCloseTo(RUST[1] / RUST[2], 5); }
  expect(groundSent('basalt', 0.55, RUST)).toBeLessThan(groundSent('sandstone', 0.55, RUST)); expect(groundSent('sandstone', 0.61, [1, 1, 1])).toBeLessThanOrEqual(0.95);
});
it('keeps leaves, snow, far infrared and worlds without a colour as they were', () => {
  for (const um of [0.4, 0.55, 0.61, 2.2]) { expect(groundSent('leaves', um, RUST)).toBe(reflectance('leaves', um)); expect(groundSent('snow', um, RUST)).toBe(reflectance('snow', um)); expect(groundSent('dust', um)).toBe(reflectance('dust', um)); }
  expect(groundSent('dust', 2.2, RUST)).toBeCloseTo(reflectance('dust', 2.2), 6);
});
