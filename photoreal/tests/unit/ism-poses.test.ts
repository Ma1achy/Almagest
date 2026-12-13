import { expect, it } from 'vitest';
import { PRESETS } from '../../src/photometric/generated/config';
import { galaxyScale } from '../../src/photometric/scene/units';
import type { ProceduralGalaxyParams } from '../../src/photometric/types';
import { MILKY_WAY_LIKE, SPIRAL_KPC_PER_UNIT, SPIRAL_SCENE, earthWindows, skyQuat } from '../ism-poses';

it('pins the spiral scale used to place the 10 pc patches', () => {
  const params = { ...PRESETS.spiral, ...SPIRAL_SCENE.params } as ProceduralGalaxyParams;
  expect(galaxyScale(params)).toBeCloseTo(SPIRAL_KPC_PER_UNIT, 12);
  const mw = { ...PRESETS.barred, ...MILKY_WAY_LIKE.params } as ProceduralGalaxyParams;
  expect(galaxyScale(mw)).toBeCloseTo(2.6 / 0.55, 12);
});

it('poses the 24 Earth windows with a level horizon', () => {
  const w = earthWindows();
  expect(w).toHaveLength(24);
  expect(new Set(w.map(x => x.name)).size).toBe(24);
  // l = 0, b = 0 matches the inside-disc pose of dust.spec.ts.
  skyQuat(0, 0).forEach((v, i) => expect(v).toBeCloseTo([0.5, -0.5, 0.5, 0.5][i]!, 12));
  expect(Math.hypot(...skyQuat(30, -20))).toBeCloseTo(1, 12);
});
