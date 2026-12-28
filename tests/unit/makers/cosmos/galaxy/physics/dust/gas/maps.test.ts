import { expect, it } from 'vitest';
import { buildGalaxyStructureContext } from '../../../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { PRESETS } from '../../../../../../engine/render/views/measured';
import { gasMaps } from './maps';

it('spreads the light of young stars over the disc without changing the total', () => {
  const ctx = buildGalaxyStructureContext(PRESETS.spiral);
  const n = 8, { rMin, lnSpan, aux } = gasMaps(ctx.gas!, ctx, n, n, true, 'reflect');
  const total = (channel: number) => {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const edge = (ring: number) => rMin * Math.exp(lnSpan * ring / n);
      const area = Math.PI * (edge(i + 1) ** 2 - edge(i) ** 2) / n;
      for (let j = 0; j < n; j++) sum += area * aux[4 * (n * i + j) + channel]!;
    }
    return sum;
  };
  expect(total(2)).toBeGreaterThan(0);
  expect(total(1)).toBeCloseTo(total(2), 5);
});
