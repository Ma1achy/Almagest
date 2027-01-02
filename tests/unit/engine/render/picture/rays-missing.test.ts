import { able, drawNative } from '../../../helpers/native';
import { describe, expect, it } from 'vitest';
import { HISTORY_PIXEL_BYTES, resolveUniformWords } from '../../../../../src/engine/render/picture/pack';
import { resolveCode } from '../../../../../src/engine/render/picture/shader-code';
import { tileSpread } from '../../../../../src/engine/render/picture/work-bounds';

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

// source: MEASURED, low Earth on the chip (2 January 2027): 90 s after the arrival the ground was black but for the tiles that had had their rays, and the first rows under the horizon lie ten times as far as the last
describe('ground seen low over it, of whose tiles few have had a ray', () => {
  const WIDE = 480, HIGH = 320, TILE = 16, OWN = .05, AIR = .2, THROUGH = .8, WHOLE = AIR + THROUGH * OWN, across = WIDE / TILE, tiles = across * HIGH / TILE;
  const light = (had: number, sea: (x: number, y: number) => boolean) => {
    const rays = new Float32Array(WIDE * HIGH * WORDS), flags = new Uint32Array(rays.buffer), hits = new Float32Array(WIDE * HIGH * 20), marks = new Uint32Array(hits.buffer), spread = tileSpread(tiles, across), came = new Set(Array.from({ length: had }, (_, i) => i * spread % tiles));
    for (let i = 0; i < WIDE * HIGH; i++) {
      const x = i % WIDE, y = Math.floor(i / WIDE), depthM = 3e6 / (y + 2), crosses = sea(x, y), ray = came.has(Math.floor(y / TILE) * across + Math.floor(x / TILE)) && x % STRIDE === FIRST && y % STRIDE === FIRST;
      hits.set([depthM, 0, 0, 0, 0, 1, 0, 0, OWN, OWN, OWN, 0, 0, 0, 0, 0, 0, 0, 0, crosses ? -7 : 0], 20 * i);
      marks[20 * i + 7] = 2;
      const through = ray ? THROUGH : 1;
      rays.set([ray ? AIR : 0, ray ? AIR : 0, ray ? AIR : 0, depthM, through, through, through], WORDS * i);
      if (ray) flags[WORDS * i + 11] = TRACED | HISTORY;
    }
    const out = drawNative(resolveCode(), [resolveUniformWords(WIDE, HIGH, STRIDE, true, 0, HIGH), rays, hits, new Float32Array(WIDE * HIGH * HISTORY_PIXEL_BYTES / 4), new Float32Array(rays.length), new Uint32Array(3), new Uint32Array(WIDE * HIGH)], [WIDE, HIGH], 3, 4);
    return Float32Array.from({ length: WIDE * HIGH }, (_, i) => out[WORDS * i]!);
  };
  const shores: [string, (x: number, y: number) => boolean][] = [['land alone', () => false], ['a sheet of water over all of it', () => true], ['a shore across it', (x, y) => x + y > 300]];
  it.runIf(able).each(shores.flatMap(([name, sea]) => [0, 20, 60, 150].map(had => [name, had, sea] as const)))('%s, %i tiles', (_, had, sea) => {
    const shown = light(had, sea), dark = shown.reduce((sum, value) => sum + Number(value < .75 * (had ? WHOLE : OWN)), 0), glaring = shown.reduce((sum, value) => sum + Number(value > 1.25 * WHOLE), 0);
    expect(dark / shown.length, 'the share of dark pixels').toBe(0);
    expect(glaring, 'pixels brighter than any ray').toBe(0);
  });
});

it.runIf(able)('carries no light of a far ray into a sky that has none of its own', () => {
  const WIDE = 1040, HIGH = 32, rays = new Float32Array(WIDE * HIGH * WORDS), flags = new Uint32Array(rays.buffer), bright = 20 * WIDE + 20;
  for (let i = 0; i < WIDE * HIGH; i++) rays.set([0, 0, 0, 1e38, 1, 1, 1], WORDS * i);
  rays.fill(5, WORDS * bright, WORDS * bright + 3);
  flags[WORDS * bright + 11] = TRACED | HISTORY;
  const out = drawNative(resolveCode(), [resolveUniformWords(WIDE, HIGH, STRIDE, false, 0, HIGH), rays, new Float32Array(20), new Float32Array(WIDE * HIGH * HISTORY_PIXEL_BYTES / 4), new Float32Array(rays.length), new Uint32Array(3), new Uint32Array(WIDE * HIGH)], [WIDE, HIGH], 3, 4);
  expect(out[WORDS * bright]).toBeCloseTo(5, 3);
  for (const x of [600, 800, 1030]) expect(out[WORDS * (20 * WIDE + x)], `${x} px`).toBe(0);
});
