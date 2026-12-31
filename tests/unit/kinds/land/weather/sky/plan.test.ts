import { expect, it } from 'vitest';
import { boxOf } from '../../../../../../src/kinds/land/weather/sky/maker';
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

it('spends the words of a wide box of storms on finer cells about the storm that is there', () => {
  const words = ({ halfKm, cells, topKm }: { halfKm: number; cells: number; topKm: number }) => cells ** 3 * topKm / (2 * halfKm);
  const storms = skyPlan({ set: 0, sharp: 2 }, 6371).storms!, roomy = skyPlan({ set: 0, sharp: 2, roomy: true }, 6371).storms!, near = { wideKm: 3, topKm: 10 };
  const box = boxOf(storms, near), larger = boxOf(roomy, near);
  expect(words(box)).toBeLessThanOrEqual(words(storms));
  expect(2 * box.halfKm / box.cells).toBeLessThan(0.75 * 2 * storms.halfKm / storms.cells);
  expect(2 * larger.halfKm / larger.cells).toBeLessThan(0.8 * 2 * box.halfKm / box.cells);
  expect(boxOf(storms, { wideKm: 40, topKm: 30 })).toMatchObject({ halfKm: storms.halfKm, topKm: storms.topKm });
});
