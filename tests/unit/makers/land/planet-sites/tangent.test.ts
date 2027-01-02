import { expect, it } from 'vitest';
import { direction } from '../../../../../src/core/math/geometry/cube';
import { dot, scale, sub } from '../../../../../src/core/math/vec';
import { steep, tangent } from '../../../../../src/makers/land/planet-sites/land/ground/tangent';

it('recovers a tilted plane from the two skew chords at a cube corner', () => {
  const radiusM = 3_549_030;
  const at = (x: number, y: number) => direction(1, 0.9 + x / 128, 0.8 + y / 128);
  const point = (x: number, y: number) => scale(at(x, y), radiusM);
  const h = Float64Array.from({ length: 9 }, (_, i) => dot(point(i % 3, Math.floor(i / 3)), [1, 2, 3]));
  const rise = tangent({ h, nx: 3 }, at, radiusM, 1, 1);
  expect(dot(rise, sub(point(2, 1), point(0, 1)))).toBeCloseTo(h[5]! - h[3]!, 8);
  expect(dot(rise, sub(point(1, 2), point(1, 0)))).toBeCloseTo(h[7]! - h[1]!, 8);
});

it('uses the same slope for a page and a patch of the living surface', () => {
  const sheet = { nx: 3, x0: 7, y0: 13, h: Float64Array.of(5, 0, 4, 2, 3, 9, 8, 13, 7) };
  const at = (x: number, y: number) => direction(0, (7 + x) / 32 - 1, (13 + y) / 32 - 1);
  expect(steep({ radiusM: 500 }, 0, 0, sheet, 1, 1)).toEqual(tangent(sheet, at, 500, 1, 1));
});
