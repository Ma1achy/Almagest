import { it, vi, expect } from 'vitest';
import { PRESETS, generateProceduralSplats } from '../../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { gasMetrics } from '../../../../../../../tools/measure/dust/dust-metrics';
vi.mock('../../../../../../../src/makers/cosmos/galaxy/physics/galaxy-model', async original => ({
  ...await original<typeof import('../../../../../../../src/makers/cosmos/galaxy/physics/galaxy-model')>(), USE_GAS_FIELD: true,
}));
it.each([PRESETS.spiral, PRESETS.edge_on, PRESETS.barred])('checks the final emitted layer on $seed', p => {
  const g = gasMetrics(generateProceduralSplats(p))!;
  for (const [value, lo, hi] of [
    [g.hwhmHIPc, 100, 250], [g.hiFlare, 5, 8], [g.tauV0RT, p.bar > .65 ? .2 : .5, 1.5],
  ] as const) {
    expect(value).toBeGreaterThanOrEqual(lo);
    expect(value).toBeLessThanOrEqual(hi);
  }
});

it('retains the M11 molecular arm contrast after spreading the shock', () => {
  const { h2Contrast } = gasMetrics(generateProceduralSplats(PRESETS.spiral))!;
  expect(h2Contrast).toBeGreaterThanOrEqual(3);
  expect(h2Contrast).toBeLessThanOrEqual(8);
});
