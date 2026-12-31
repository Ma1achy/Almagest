import { expect, it } from 'vitest';
import { GROUND_PIXELS_PER_PASS, groundStrips } from '../../../../../src/engine/render/things/hits/strips';

it.each([[960, 600], [1512, 945], [1920, 1080], [2048, 1152]])('shades no more ground at once than one pass has time for, and leaves no row out, at %d by %d', (width, height) => {
  const strips = groundStrips(width, height);
  let next = 0;
  for (const { rowStart, rowCount } of strips) {
    expect(rowStart).toBe(next);
    expect(rowCount * width).toBeLessThanOrEqual(GROUND_PIXELS_PER_PASS);
    next += rowCount;
  }
  expect(next).toBe(height);
});
