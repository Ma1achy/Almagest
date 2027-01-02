import { expect, it } from 'vitest';
import { boxesOf } from '../../../../../../src/kinds/land/weather/sky/maker';
import { lastSharp, needsLumps, SHARPNESS, setAt, skyPlan, texelFor } from '../../../../../../src/kinds/land/weather/sky/plan';

it('keeps every sky within half of what a chip must bind, finer at each stage, from the ground to deep space', () => {
  for (const heightKm of [0.4, 10, 380, 20000]) {
    const words = SHARPNESS.map((_, sharp) => {
      const { pages, depths, heaps, storms } = skyPlan({ set: setAt(heightKm), sharp }, 6371);
      return pages.reduce((sum, { size }) => sum + 8 * size ** 2, 0) + depths.reduce((sum, { cells, levels }) => sum + cells ** 2 * levels / 2, 0)
        + [heaps, storms].reduce((sum, plan) => plan ? sum + plan.cells ** 3 * plan.topKm / (2 * plan.halfKm) : sum, 0);
    });
    expect(words).toEqual([...words].sort((a, b) => a - b));
    expect(new Set(words).size).toBe(SHARPNESS.length);
    // source: the texture that all clouds share holds 128 cells a side in two words each
    expect(4 * (words.at(-1)! + 2 * 128 ** 3)).toBeLessThan(72e6);
  }
});

it('spends the words of a wide box of storms on finer cells about the storms that are there, as wide to the eye in each', () => {
  const words = ({ halfKm, cells, topKm }: { halfKm: number; cells: number; topKm: number }) => cells ** 3 * topKm / (2 * halfKm), cellKm = ({ halfKm, cells }: { halfKm: number; cells: number }) => 2 * halfKm / cells;
  const storms = skyPlan({ set: 0, sharp: 3 }, 6371).storms!, roomy = skyPlan({ set: 0, sharp: 3, roomy: true }, 6371).storms!, near = { wideKm: 3, topKm: 10, awayKm: 27 };
  const [box] = boxesOf(storms, [near]), [larger] = boxesOf(roomy, [near]);
  expect(words(box!)).toBeLessThanOrEqual(words(storms));
  expect(cellKm(box!)).toBeLessThan(0.75 * cellKm(storms));
  expect(cellKm(larger!)).toBeLessThan(0.8 * cellKm(box!));
  expect(boxesOf(storms, [{ wideKm: 40, topKm: 30, awayKm: 27 }])[0]).toMatchObject({ halfKm: storms.halfKm, topKm: storms.topKm });
  const three = boxesOf(roomy, [near, { ...near, awayKm: 54 }, { wideKm: 6, topKm: 13, awayKm: 81 }]);
  expect(three.reduce((sum, one) => sum + words(one), 0)).toBeLessThanOrEqual(words(roomy));
  expect(cellKm(three[1]!) / cellKm(three[0]!)).toBeCloseTo(2, 0);
  expect(cellKm(three[2]!) / cellKm(three[0]!)).toBeCloseTo(3, 0);
});

it('lays the pages of a far world with cells of half a pixel to one, whatever its size on the picture', () => {
  const radiusKm = 6371, focalPx = 1484, sizes: number[] = [];
  for (const discPx of [1, 5, 25, 100, 300]) {
    const pixelKm = (radiusKm * Math.hypot(1, focalPx / discPx) - radiusKm) / focalPx, seen = { set: 3, roomy: true }, texelKm = texelFor(seen, radiusKm, pixelKm)!;
    const { pages: [page] } = skyPlan({ ...seen, texelKm, sharp: lastSharp({ ...seen, texelKm }, radiusKm) }, radiusKm), cellKm = 2 * page!.halfKm / page!.size;
    expect(cellKm, `${discPx} px`).toBeLessThanOrEqual(pixelKm);
    expect(page!.size === 64 || cellKm > 0.4 * pixelKm, `${discPx} px`).toBe(true);
    expect(needsLumps({ texelKm })).toBe(false);
    sizes.push(page!.size);
  }
  expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
  expect(texelFor({ set: 0 }, radiusKm, 0.001)).toBeUndefined();
  expect(lastSharp({ set: 0 }, radiusKm)).toBe(SHARPNESS.length - 1);
});

it('keeps one request while only the page budget limits the disc and the same billows are needed', () => {
  const seen = { set: 3, roomy: true };
  const near = texelFor(seen, 6371, 3);
  expect(needsLumps({ texelKm: near })).toBe(false);
  expect(texelFor(seen, 6371, 9, near)).toBe(near);
  expect(texelFor(seen, 6371, 1, near)).toBeUndefined();
});
