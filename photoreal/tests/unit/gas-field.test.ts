import { expect, it, vi } from 'vitest';
import { PRESETS } from '../../src/photometric/generated/config';
import { localDust, radialPair } from '../../src/photometric/physics/gas/gas-field';
import { buildGalaxyStructureContext as build, evalDiscWarpZ, evalSpiralResponse, ringSpurs } from '../../src/photometric/subsystems/galaxy-field';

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

it('keeps the optical disc flat and shares the outer warp with the gas frame', () => {
  const ctx = build({ ...PRESETS.edge_on, warpStrength: .38 });
  const r25 = ctx.gas!.tables.profiles.r25 / ctx.units.kpcPerUnit;
  const phi = ctx.warpAngleRad + Math.PI / 2;
  expect(evalDiscWarpZ(ctx, r25, phi)).toBe(0);
  expect(evalDiscWarpZ(ctx, r25 + .5, phi)).toBeGreaterThan(0);
  expect(evalDiscWarpZ(ctx.gas!.frame, r25 + .5, phi)).toBe(evalDiscWarpZ(ctx, r25 + .5, phi));
});

it('caches exactly the same launch profiles at upstream phases', () => {
  const ctx = build(PRESETS.spiral);
  for (let r = .1; r < 3; r += .07) {
    const upstream = ringSpurs(ctx, r, .1);
    for (let phi = -2; phi < 7; phi += .33)
      expect(upstream(phi)).toBe(evalSpiralResponse(ctx, r, phi, .1).spurRidge);
  }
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
