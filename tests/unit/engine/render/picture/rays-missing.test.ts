import { able, drawNative } from '../../../helpers/native';
import { expect, it } from 'vitest';
import { HISTORY_PIXEL_BYTES, resolveUniformWords } from '../../../../../src/engine/render/picture/pack';
import { resolveCode } from '../../../../../src/engine/render/picture/shader-code';

const SIDE = 128, STRIDE = 16, FIRST = 4, WORDS = 12, TRACED = 2, HISTORY = 4;
const RUNS = 8, SLOPE = 0.01;
const sky = (x: number, y: number) => 1 + SLOPE * x + 0.5 * SLOPE * y;

/** The picture of a sky whose rays lie sixteen pixels apart, where those that `gone` names have not come. */
function shown(gone: (column: number, row: number) => boolean): Float32Array {
  const rays = new Float32Array(SIDE * SIDE * WORDS), flags = new Uint32Array(rays.buffer);
  for (let i = 0; i < SIDE * SIDE; i++) {
    const x = i % SIDE, y = Math.floor(i / SIDE), column = (x - FIRST) / STRIDE, row = (y - FIRST) / STRIDE;
    rays.set([0, 0, 0, 1e38, 1, 1, 1], WORDS * i);
    if (!Number.isInteger(column) || !Number.isInteger(row) || gone(column, row)) continue;
    rays.fill(sky(x, y), WORDS * i, WORDS * i + 3);
    flags[WORDS * i + 11] = TRACED | HISTORY;
  }
  const out = drawNative(resolveCode(), [resolveUniformWords(SIDE, SIDE, STRIDE, false, 0, SIDE), rays, new Float32Array(20), new Float32Array(SIDE * SIDE * HISTORY_PIXEL_BYTES / 4), new Float32Array(rays.length), new Uint32Array(3), new Uint32Array(SIDE * SIDE)], [SIDE, SIDE], 2, 4);
  return Float32Array.from({ length: SIDE * SIDE }, (_, i) => out[WORDS * i]!);
}

const cases: [string, (column: number, row: number) => boolean][] = [
  ['none', () => false],
  ['one', (x, y) => x === 3 && y === 3],
  ['every second', (x, y) => (x + y) % 2 === 1],
  ['two lines', (_, y) => y === 3 || y === 4],
  ['two batches', (x, y) => [2, 3].includes(Math.floor((y * RUNS + x) * 5 % 64 / 8))],
  ['all but a corner', (x, y) => x > 1 || y > 1],
];

it.runIf(able).each(cases)('lays a sky without a black pixel, a hole or an edge where rays are missing: %s', (_, gone) => {
  const light = shown(gone), lights = [...light];
  expect(lights.filter(value => !(value > 0)).length, 'pixels without light').toBe(0);
  let steepest = 0;
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    const here = light[y * SIDE + x]!;
    if (x) steepest = Math.max(steepest, Math.abs(here - light[y * SIDE + x - 1]!));
    if (y) steepest = Math.max(steepest, Math.abs(here - light[(y - 1) * SIDE + x]!));
  }
  expect(steepest).toBeLessThan(4 * SLOPE);
});
