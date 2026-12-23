import { it, vi, expect } from 'vitest';
import { PRESETS, generateProceduralSplats } from '../../src/photometric/procedural';
import { gasMetrics } from '../../src/photometric/dust-metrics';
vi.mock('../../src/photometric/physics/galaxy-model', async original => ({
  ...await original<typeof import('../../src/photometric/physics/galaxy-model')>(), USE_GAS_FIELD: true,
}));
it.each([PRESETS.spiral, PRESETS.edge_on, PRESETS.barred])('checks the final emitted layer on $seed', p => {
  const g = gasMetrics(generateProceduralSplats(p))!;
  for (const [value, lo, hi] of [
    [g.hwhmHIPc, 100, 250], [g.hiFlare, 5, 8], [g.tauV0RT, .5, 1.5],
  ] as const) {
    expect(value).toBeGreaterThanOrEqual(lo);
    expect(value).toBeLessThanOrEqual(hi);
  }
});

it('retains the M11 molecular arm contrast after spreading the shock', () => {
  const { h2Contrast } = gasMetrics(generateProceduralSplats(PRESETS.spiral))!;
  expect(h2Contrast).toBeGreaterThanOrEqual(3);
  // The shielding split puts more of the arm's gas in molecules (gas-field.ts shield).
  expect(h2Contrast).toBeLessThanOrEqual(8);
});
