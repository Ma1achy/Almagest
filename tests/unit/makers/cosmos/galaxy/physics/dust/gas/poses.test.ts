import { expect, it } from 'vitest';
import { PRESETS } from '../../../../../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { galaxyScale } from '../../../../../../../../src/makers/cosmos/galaxy/scene/units';
import type { ProceduralGalaxyParams } from '../../../../../../../../src/makers/cosmos/galaxy/types';
import { buildGalaxyStructureContext } from '../../../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { evalCorrugationZ } from '../../../../../../../../src/makers/cosmos/galaxy/subsystems/disc/warp';
import { MILKY_WAY_LIKE, SPIRAL_KPC_PER_UNIT, SPIRAL_SCENE, SUN_LAYER_PC, SUN_POS, earthWindows, skyQuat } from '../../../../../../../ism-poses';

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
  skyQuat(0, 0).forEach((v, i) => expect(v).toBeCloseTo([0.5, -0.5, 0.5, 0.5][i]!, 12));
  expect(Math.hypot(...skyQuat(30, -20))).toBeCloseTo(1, 12);
});

it('puts the Sun 25 pc above the corrugated layer under it', () => {
  const ctx = buildGalaxyStructureContext({ ...PRESETS.barred, ...MILKY_WAY_LIKE.params } as ProceduralGalaxyParams);
  const pc = 1000 * ctx.units.kpcPerUnit;
  expect(evalCorrugationZ(ctx, SUN_POS[0], SUN_POS[1]) * pc).toBeCloseTo(SUN_LAYER_PC, 1);
  expect(SUN_POS[2] * pc - SUN_LAYER_PC).toBeCloseTo(25, 6);
});
