import { expect, it } from 'vitest';
import { NUMBER_RAMPS } from '../../../../../src/engine/render/camera/observe/numbers/read';
import { oklabLightness } from '../../../../../src/engine/render/camera/observe/dark-matter-look';

it('keeps the lightness of the planet-map ramps increasing', () => {
  for (const [name, ramp] of Object.entries(NUMBER_RAMPS)) {
    if (name === 'two-sided') continue;
    for (let i = 1; i <= 100; i++) {
      expect(oklabLightness(ramp(i / 100)), name).toBeGreaterThanOrEqual(oklabLightness(ramp((i - 1) / 100)) - 1e-4);
    }
  }
});
