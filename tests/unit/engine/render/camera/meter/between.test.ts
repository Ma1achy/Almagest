import { expect, it } from 'vitest';
import { lookedAt, meterNumbers } from '../../../../../../src/engine/render/camera/developed/numbers';
import type { LookId } from '../../../../../../src/engine/render/camera/graph/looks';
import { cd, H, histogram, step, uniform, W, type Patch } from './planet';

const camera = (program: number, wide: boolean) => { const numbers = uniform({ wide }); numbers[0] = program; return numbers; };
const lit = () => { const numbers = look('signature'); numbers[68] = 1; return numbers; };
const RISE = .1, MOST = .05, FINEST = .002, CARD = cd(133_000 / Math.PI), WHITE = 6, STRETCH = 7, WORLD = 148, KEY = 150, METERED = 2;
const wall: Patch[] = [[1, 1]], ground: Patch[] = [[.55, .12], [.2, .2], [.25, .8]], ball: Patch[] = [[.2, .3], [.1, .15], [.7, 0]];
const look = (id: LookId) => meterNumbers(lookedAt(undefined, id).obs, W, H);
const world = (how: number, share: number, key: number) => {
  const numbers = look('world');
  numbers[47] = 1;
  numbers.set([CARD, share, key, how, 1, 0], 52);
  numbers.set([CARD, CARD / 1.7, 0, 1], 72);
  return numbers;
};
it.each([
  ['the look of a galaxy', look('signature'), WHITE, wall, -4], ['the look of a galaxy', look('signature'), WHITE, ground, -4], ['the stretch of a galaxy', look('signature'), STRETCH, ground, -4],
  ['a world by its light', world(8, 1, 1), WORLD, wall, 26], ['a world by its light', world(8, 1, 1), WORLD, ground, 26], ['a world by its light', world(8, 1, 1), WORLD, ball, 26],
  ['the key of lit matter', lit(), KEY, ground, -4], ['the light that the picture is metered by', look('signature'), METERED, ground, -6],
  ['the exposure of a wide camera', camera(2, true), METERED, ground, 8], ['the exposure of a narrow camera', camera(2, false), METERED, ground, -6],
  ['a world by a share', world(3, .95, .6), WORLD, ground, 26],
] as const)('reads light that rises through ten stops without a step: %s, %#', (name, numbers, word, patches, from) => {
  const read = (stops: number) => Math.log2(Math.max(step(numbers, histogram(patches.map(([part, light]): Patch => [part, light * 2 ** stops]), numbers))[word]!, 1e-30));
  const jump = (a: number, b: number, readA: number, readB: number): [size: number, at: number] => {
    const size = Math.abs(readB - readA), mid = (a + b) / 2;
    if (size < MOST || b - a < FINEST) return [size, a];
    const between = read(mid), low = jump(a, mid, readA, between), high = jump(mid, b, between, readB);
    return low[0] > high[0] ? low : high;
  };
  let was = read(from), greatest: [size: number, at: number] = [0, from];
  for (let stops = from; stops < from + 10; stops += RISE) {
    const now = read(stops + RISE), found = jump(stops, stops + RISE, was, now);
    if (found[0] > greatest[0]) greatest = found;
    was = now;
  }
  console.log(name, patches.length, 'greatest jump', greatest[0].toFixed(3), 'at', greatest[1].toFixed(3));
  expect(greatest[0]).toBeLessThan(MOST);
}, 100_000);
