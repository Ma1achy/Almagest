import { expect, it } from 'vitest';
import forms from '../../../../../../src/makers/land/weather/sky/forms.ts?raw';
import precipitation from '../../../../../../src/makers/land/weather/sky/precip.ts?raw';
import cover from '../../../../../../src/makers/shared/particles/cover.ts?raw';
import shower from '../../../../../../src/engine/simulate/particles/shower.ts?raw';

it('takes the area of a storm shaft from the shared core circulation law', () => {
  const fromCore = /import\s*{[^}]*showerCover[^}]*}\s*from\s*'[^']*core\/physics\/matter\/circulation'/;
  expect(precipitation).toMatch(fromCore);
  expect(forms).toMatch(fromCore);
  expect(cover).toMatch(fromCore);
  expect(shower).toMatch(fromCore);
  expect(precipitation).toMatch(/storm\.rainRateMmH\s*\*\s*showerCover/);
});
