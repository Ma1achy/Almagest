import { expect, it } from 'vitest';
import { findCuts } from '../../../../../../src/engine/render/views/light/cuts.dev.mjs';

const W = 240, H = 180;
const picture = (of: (x: number, y: number) => number, flip = false) => ({ widthPx: flip ? H : W, heightPx: flip ? W : H, values: Float32Array.from({ length: W * H }, (_, n) => flip ? of(Math.floor(n / H), n % H) : of(n % W, Math.floor(n / W))) });
const moon = (x: number, y: number) => Math.hypot(x - 120, y - 90) < 80 ? 180 - .6 * x : 0;
// source: the moon of 31 Dec 2026, thin black pieces that widen downwards and end on one row
const shard = (x: number, y: number, right: number, top: number) => y >= top && x <= right && x > right - (y - top) / 5;
const shards = (x: number, y: number) => [[90, 60], [112, 66], [140, 50]].some(([right, top]) => shard(x, y, right!, top!));

it.each([false, true])('names the line on which black shards inside a body end, %s for one that stands on its side', flip => {
  const found = findCuts(picture((x, y) => y < 112 && shards(x, y) ? 0 : moon(x, y), flip));
  expect(found).toHaveLength(1);
  expect(found[0]).toMatchObject({ of: flip ? 'column' : 'row', line: 112, side: flip ? 'to the right' : 'below', pieces: 3 });
});

it('says nothing of a whole body, of its craters in shadow, or of shards that end each on its own', () => {
  expect(findCuts(picture(moon))).toEqual([]);
  expect(findCuts(picture((x, y) => [[80, 70, 9], [130, 74, 12], [150, 110, 7], [100, 120, 10]].some(([a, b, r]) => Math.hypot(x - a!, y - b!) < r! && x < a! + 2) ? 0 : moon(x, y)))).toEqual([]);
  expect(findCuts(picture((x, y) => shard(x, y, 90, 60) && y < 100 || shard(x, y, 112, 66) && y < 109 || shard(x, y, 140, 50) && y < 118 ? 0 : moon(x, y)))).toEqual([]);
});
