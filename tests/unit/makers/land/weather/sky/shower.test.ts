import { expect, it } from 'vitest';
import precipitation from '../../../../../../src/makers/land/weather/sky/precip.ts?raw';

it('takes the area of a storm shaft from the same footprint as falling particles', () => {
  expect(precipitation).toMatch(/import\s*{[^}]*showerCover[^}]*}\s*from\s*'[^']*shared\/particles\/cover'/);
  expect(precipitation).toMatch(/storm\.rainRateMmH\s*\*\s*showerCover/);
});
