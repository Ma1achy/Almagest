import { expect, it } from 'vitest';
import { Tile } from '../../../../../../src/makers/land/terrain/landforms/tile';

it.each([true, false])('keeps cell means through the whole landform tile with wrap %s', wrap => {
  const size = 8, cellM = 2;
  const heights = Float32Array.from({ length: size * size }, (_, i) => i * i);
  const tile = new Tile(heights, size, cellM, wrap);
  for (let widthM = 2 * cellM; widthM <= size * cellM; widthM *= 2) {
    const childM = widthM / 2;
    for (let y = widthM / 2; y < size * cellM; y += widthM) {
      for (let x = widthM / 2; x < size * cellM; x += widthM) {
        const offset = childM / 2;
        const mean = (tile.at(x - offset, y - offset, childM) + tile.at(x + offset, y - offset, childM)
          + tile.at(x - offset, y + offset, childM) + tile.at(x + offset, y + offset, childM)) / 4;
        expect(tile.at(x, y, widthM)).toBe(mean);
      }
    }
  }
  const mean = heights.reduce((sum, height) => sum + height, 0) / heights.length;
  expect(tile.at(1, 2, 4 * size * cellM)).toBe(mean);
  expect(tile.at(7, 8, 4 * size * cellM)).toBe(mean);
});

it('uses the same subcell weights as a surface page', async () => {
  const { cubic } = await import('../../../../../../src/makers/land/surfaces/pages');
  const tile = new Tile(Float32Array.from({ length: 16 }, (_, i) => Number(i === 6)), 4, 1, false);
  for (const x of [0.17, 0.4, 0.91]) {
    const at = 1.5 + x;
    expect(tile.cubic(at, at)).toBe(cubic(at - 1.5)[2] * cubic(at - 1.5)[1]);
  }
});
