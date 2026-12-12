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
