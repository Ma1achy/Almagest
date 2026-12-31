import { expect, it } from 'vitest';
import { SHARPNESS, setAt, skyPlan } from '../../../../../../src/kinds/land/weather/sky/plan';

it('keeps every sky within half of what a chip must bind, finer at each stage, from the ground to deep space', () => {
  for (const heightKm of [0.4, 10, 380, 20000]) {
    const words = SHARPNESS.map((_, sharp) => {
      const { pages, depths, heaps, storms } = skyPlan({ set: setAt(heightKm), sharp }, 6371);
      return pages.reduce((sum, { size }) => sum + 8 * size ** 2, 0) + depths.reduce((sum, { cells, levels }) => sum + cells ** 2 * levels / 2, 0)
        + [heaps, storms].reduce((sum, plan) => plan ? sum + plan.cells ** 3 * plan.topKm / (2 * plan.halfKm) : sum, 0);
    });
    expect(words[1]).toBeGreaterThan(words[0]!);
    expect(words[2]).toBeGreaterThan(words[1]!);
    // source: the texture that all clouds share holds 128 cells a side in two words each
    expect(4 * (words[2]! + 2 * 128 ** 3)).toBeLessThan(72e6);
  }
});
