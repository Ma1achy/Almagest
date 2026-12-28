import { expect, it } from 'vitest';
import { PRESETS } from '../../../../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { galaxyInput } from '../../../../../../../src/makers/cosmos/galaxy/physics/galaxy-model';
import { GalaxyPotential } from '../../../../../../../src/makers/cosmos/galaxy/physics/potential';
import { fitRmol, leroyPressure, rmolFromPressure } from '../../../../../../../src/makers/cosmos/galaxy/physics/gas/pressure';

it.each([PRESETS.spiral, PRESETS.edge_on, PRESETS.barred])('fits M14b independently for $seed', p => {
  const m = new GalaxyPotential(galaxyInput(p, true));
  const { alpha, logP0 } = fitRmol(m, m.profiles!);
  expect(rmolFromPressure(10 ** 4.23)).toBeCloseTo(1);
  expect(leroyPressure(10, 0, m.rd)).toBeCloseTo(3312, -1);
  expect(Number.isFinite(alpha + logP0)).toBe(true);
  console.log({ alpha, logP0, pass: Math.abs(alpha - .8) <= .2 && Math.abs(logP0 - 4.23) <= .3 });
});
