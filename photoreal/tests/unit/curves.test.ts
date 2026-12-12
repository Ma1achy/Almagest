import { expect, it } from 'vitest';
// @ts-expect-error The offline generator runs in plain Node.
import { registry, integrate } from '../../tools/instruments.mjs';

it('conserves SVO pivots and absolute AB photon integrals on the SED grid', () => {
  expect(registry.filters).toHaveLength(201);
  for (const filter of registry.filters) {
    const result = integrate(filter);
    expect(Math.abs(result.pivot / filter.lambda_pivot_um - 1), filter.id).toBeLessThan(.01);
    if (filter.zp_ab_1e_per_s_derived !== null)
      expect(Math.abs(result.derived - filter.zp_ab_1e_per_s_derived), filter.id).toBeLessThan(.02);
  }
});

it('uses verified instrumental calibrations for counts, including NISP and CASU', async () => {
  const { REGISTERED_BANDS } = await import('../../src/photometric/generated/config');
  for (const filter of registry.filters) {
    const b = REGISTERED_BANDS.find(b => b.id === filter.id)!;
    expect(b.pivotWavelengthUm).toBe(filter.lambda_pivot_um);
    expect(b.weights.reduce((sum,[,w]) => sum+w,0)).toBeCloseTo(1,8);
    const zp = filter.research?.zeropoint_instrumental;
    if (zp?.status !== 'verified') continue;
    const target = zp.unit.startsWith('AB mag') ? zp.value :
      zp.unit === 'Vega mag for 1 e-/s' ? zp.value + filter.research.vega_to_ab_offset.value : zp.value?.ab;
    if (typeof target === 'number')
      expect(Math.abs(b.zeroPoint! - target), filter.id).toBeLessThan(.02);
  }
});
