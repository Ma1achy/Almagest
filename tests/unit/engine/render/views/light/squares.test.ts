import { expect, it } from 'vitest';
import { mulberry32 } from '../../../../../../src/core/random/mulberry';
import { findSquares } from '../../../../../../src/engine/render/views/light/squares.dev.mjs';

const W = 200, H = 120;
const picture = (of: (x: number, y: number) => number) => ({ widthPx: W, heightPx: H, values: Float32Array.from({ length: W * H }, (_, n) => of(n % W, Math.floor(n / W))) });
const sky = (x: number, y: number) => 190 + 10 * Math.sin(x / 40) - 20 * y / H;
const within = (x: number, y: number, x0: number, y0: number, wide: number, high: number) => x >= x0 && x < x0 + wide && y >= y0 && y < y0 + high;
// source: the block at 706 18 of the meadow's sky of 31 Dec 2026, black for nine pixels and soft for three about them
const soft = (x: number, y: number, x0: number, y0: number, px: number) => Math.min(1, Math.max(x0 - x, x - x0 - px + 1, y0 - y, y - y0 - px + 1, 0) / 4);

it('names a soft black square, a hard one at the frame and a white one, each with its place and size', () => {
  const found = findSquares(picture((x, y) => within(x, y, 80, 0, 9, 11) ? 0 : within(x, y, 150, 70, 8, 8) ? 255 : sky(x, y) * soft(x, y, 30, 40, 9)));
  expect(found.map(({ kind, x, y, widthPx, heightPx }) => [kind, x, y, widthPx, heightPx])).toEqual([['black', 80, 0, 9, 11], ['black', 30, 40, 9, 9], ['white', 150, 70, 8, 8]]);
  for (const { around } of found) { expect(around).toBeGreaterThan(150); expect(around).toBeLessThan(210); }
});

it('names both of two black squares that touch along a part of a side', () => {
  const found = findSquares(picture((x, y) => within(x, y, 40, 40, 12, 12) || within(x, y, 52, 51, 8, 8) ? 0 : sky(x, y)));
  expect(found.map(({ x, y, widthPx }) => [x, y, widthPx])).toEqual([[40, 40, 12], [52, 51, 8]]);
});

it('says nothing of the sun, of stars, of a leaf, of a slanted shadow, of a dark land or of black space', () => {
  const next = mulberry32(5);
  expect(findSquares(picture((x, y) => Math.hypot(x - 90, y - 50) < 9 ? 255 : sky(x, y)))).toEqual([]);
  expect(findSquares(picture(() => next() < .15 ? 250 * next() : 3 * next()))).toEqual([]);
  expect(findSquares(picture((x, y) => y > 30 && y < 60 && Math.abs(x - 90) < (y - 30) / 2 ? 2 : sky(x, y)))).toEqual([]);
  expect(findSquares(picture((x, y) => Math.abs(x + y - 130) < 9 ? 3 : 120))).toEqual([]);
  expect(findSquares(picture((x, y) => within(x, y, 80, 40, 10, 10) ? 0 : 18))).toEqual([]);
  expect(findSquares(picture((x, y) => y > 60 + 9 * Math.sin(x / 9) ? 0 : 150))).toEqual([]);
});
