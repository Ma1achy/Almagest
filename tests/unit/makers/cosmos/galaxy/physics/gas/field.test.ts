import { expect, it, vi } from 'vitest';
import { PRESETS } from '../../../../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { localDust } from '../../../../../../../src/makers/cosmos/galaxy/physics/gas/structure/layers';
import { radialPair } from '../../../../../../../src/makers/cosmos/galaxy/physics/gas/structure/columns';
import { buildGalaxyStructureContext as build } from '../../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { evalDiscWarpZ } from '../../../../../../../src/makers/cosmos/galaxy/subsystems/disc/warp';

vi.mock('../../../../../../../src/makers/cosmos/galaxy/physics/galaxy-model', async original => ({
  ...await original<typeof import('../../../../../../../src/makers/cosmos/galaxy/physics/galaxy-model')>(), USE_GAS_FIELD: true, USE_GALAXY_POTENTIAL: false,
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

it('keeps the optical disc flat and shares the outer warp with the gas frame', () => {
  const ctx = build({ ...PRESETS.edge_on, warpStrength: .38 });
  const r25 = ctx.gas!.tables.profiles.r25 / ctx.units.kpcPerUnit;
  const phi = ctx.warpAngleRad + Math.PI / 2;
  expect(evalDiscWarpZ(ctx, r25, phi)).toBe(0);
  expect(evalDiscWarpZ(ctx, r25 + .5, phi)).toBeGreaterThan(0);
  expect(evalDiscWarpZ(ctx.gas!.frame, r25 + .5, phi)).toBe(evalDiscWarpZ(ctx, r25 + .5, phi));
});

it('brackets the actual gas ring centres on both sides of every boundary', () => {
  const t = build(PRESETS.barred).gas!.tables;
  for (const ring of t.rings) {
    for (const r of [ring.lo, ring.r * (1-Number.EPSILON), ring.r, ring.r * (1+Number.EPSILON), ring.hi]) {
      const {a, b} = radialPair(t, r);
      expect(b.index).toBe(a.index + 1);
      if (a.index > 0) expect(a.r).toBeLessThanOrEqual(r);
      if (b.index < t.rings.length - 1) expect(b.r).toBeGreaterThan(r);
    }
  }
});
