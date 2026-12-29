import { it, vi, expect } from 'vitest';
import { PRESETS, generateProceduralSplats } from '../../src/photometric/procedural';
import { gasMetrics } from '../../src/photometric/dust-metrics';
vi.mock('../../src/photometric/physics/galaxy-model', async original => ({
  ...await original<typeof import('../../src/photometric/physics/galaxy-model')>(), USE_GAS_FIELD: true,
}));
it.each([PRESETS.spiral, PRESETS.edge_on, PRESETS.barred])('checks the final emitted layer on $seed', p => {
  const g = gasMetrics(generateProceduralSplats(p))!;
  // The central depth is extrapolated from 1 to 3 scale lengths; a strong bar empties the inner part of that.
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
  // The shielding split puts more of the arm's gas in molecules (gas-field.ts shield), and
  // each arm has its own strength (arm-state.ts, .2 in ln). M31's western arms reach 20 in CO (Nieten+2006 astro-ph/0512563).
  expect(h2Contrast).toBeLessThanOrEqual(9.5);
});
