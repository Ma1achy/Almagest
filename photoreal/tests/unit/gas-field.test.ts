import { expect, it, vi } from 'vitest';
import { PRESETS } from '../../src/photometric/generated/config';
import { localDust } from '../../src/photometric/physics/gas/gas-field';
import { buildGalaxyStructureContext as build } from '../../src/photometric/subsystems/galaxy-field';

vi.mock('../../src/photometric/physics/galaxy-model', async original => ({
  ...await original<typeof import('../../src/photometric/physics/galaxy-model')>(), USE_GAS_FIELD: true, USE_GALAXY_POTENTIAL: false,
}));

it('conserves both phase means and survives worker transfer without G1b', () => {
  const ctx = build(PRESETS.barred), gas = ctx.gas!;
  expect(ctx.potential).toBeNull();
  const clone = structuredClone(ctx);
  expect(localDust(clone, .5, .2, .01)).toBe(gas.dustRho(.5, .2, .01));
  for (const a of gas.tables.rings) {
    for (const key of ['HI', 'H2', 'W'] as const)
      expect(a[key].reduce((s, x) => s + x) / 64).toBeCloseTo(1, 10);
  }
  expect(build(PRESETS.spiral, false).gas).toBeNull();
});
