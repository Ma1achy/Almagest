import { able, drawNative } from '../../../helpers/native';
import { describe, expect, it } from 'vitest';
import { HISTORY_PIXEL_BYTES, resolveUniformWords, rimOf } from '../../../../../src/engine/render/picture/pack';
import { resolveCode } from '../../../../../src/engine/render/picture/shader-code';
import { waterRows } from '../../../../../src/engine/render/debug-picture/scene';
import { plainSea } from '../../../../../src/engine/render/waters/plain';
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
  // source: resolve.wgsl, water that no ray of water is near to shows its plain sea and takes no light of the land; here, without the waters' table, its bed
  it.runIf(able).each(shores.flatMap(([name, sea]) => [0, 20, 60, 150].map(had => [name, had, sea] as const)))('%s, %i tiles', (_, had, sea) => {
    const shown = light(had, sea), dark = shown.reduce((sum, value, i) => sum + Number(value < .75 * (had && !sea(i % WIDE, Math.floor(i / WIDE)) ? WHOLE : OWN)), 0), glaring = shown.reduce((sum, value) => sum + Number(value > 1.25 * WHOLE), 0);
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

it.runIf(able)('shows a plain sea where water has no ray, none near it and nothing that stood there, and its bed through what is shallow', () => {
  const W = 16, H = 8, deep = [4000, .5], store = new Float32Array(3 * deep.length * 4 * waterRows.rows);
  deep.forEach((depthM, n) => { for (let i = 0; i < 3; i++) waterRows.writeSome({ high: [0, 0, 6e6, 0], location: [0, 0, 0, depthM], sun: [.6, 0, .8, 0], beam: [1, 1, 1, 0], sky: [.2, .2, .2, 0],
    extinction: [.35, .07, .03, 1.34], spread: [0, 0, 0, .35], returned: [.35, .07, .03, .07], returnedSpread: [0, 0, 0, .03], deep: [.002, .01, .03, 0], spectrum: [.03, 0, 0, 0] }, store, (3 * n + i) * waterRows.rows); });
  const rays = new Float32Array(W * H * WORDS), hits = new Float32Array(W * H * 20), BED = .1;
  for (let i = 0; i < W * H; i++) {
    rays.set([0, 0, 0, 1e7, 1, 1, 1], WORDS * i);
    hits.set([1e7, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, .3, BED, BED, BED, .3, 0, 0, 0, i % W < W / 2 ? -1 : -2], 20 * i);
  }
  const sea = { corners: 0, right: [1, 0, 0], down: [0, -1, 0], back: [0, 0, 1], wm2PerNmgy: [1, 1, 1] };
  const shown = (known?: typeof sea) => drawNative(resolveCode(plainSea), [resolveUniformWords(W, H, STRIDE, true, 0, H, 0, { pxInfoOffset: 0, ptSlotsOffset: 0, focalPx: 1000 }, 0, 0, 0, known), rays, hits, new Float32Array(W * H * HISTORY_PIXEL_BYTES / 4), new Float32Array(rays.length), new Uint32Array(3), new Uint32Array(W * H), store], [W, H], 3, 4);
  const lit = shown(sea), bare = shown(), at = (out: Float32Array, x: number) => [0, 1, 2].map(k => out[WORDS * (4 * W + x) + k]!);
  expect(at(bare, 2)).toEqual([BED, BED, BED].map(Math.fround));
  const [red, , blue] = at(lit, 2);
  expect(blue).toBeGreaterThan(0);
  expect(red, 'a deep sea shows nothing of its bed').toBeLessThan(BED);
  expect(blue! / red!).toBeGreaterThan(1.2);
  expect(at(lit, 13)[2], 'half a metre of water shows its bed').toBeGreaterThan(.5 * BED);
});

// source: MEASURED, low Earth on the chip (2 January 2027): the blue edge of the air stood in steps 8 px high, as far apart as its rays
it.runIf(able)('lays the thin edge of an air along the limb, and not in steps from ray to ray', () => {
  const W = 192, H = 128, FOCAL = 1000, RADIUS = 6.371e6, FAR = 2.2e7, THIN = 2.5, rays = new Float32Array(W * H * WORDS), flags = new Uint32Array(rays.buffer), hits = new Float32Array(W * H * 20);
  const sine = RADIUS / FAR, limb = FOCAL * Math.tan(Math.asin(sine)), tilt = Math.atan((limb - 10) / FOCAL);
  const rim = rimOf([0, FAR * Math.sin(tilt), FAR * Math.cos(tilt)], RADIUS, 50 * THIN * Math.sqrt(FAR ** 2 - RADIUS ** 2) / FOCAL, FOCAL)!;
  const high = (i: number) => {
    const way = [i % W + .5 - W / 2, Math.floor(i / W) + .5 - H / 2, FOCAL], length = Math.hypot(...way), cosine = way.reduce((sum, x, k) => sum + x / length * rim.way[k]!, 0);
    return Math.sqrt(1 - cosine ** 2) * rim.sinePx - rim.groundPx;
  };
  const truth = (i: number) => Math.exp(-Math.max(0, high(i)) / THIN);
  for (let i = 0; i < W * H; i++) {
    const solid = high(i) < 0, ray = i % W % 8 === FIRST && Math.floor(i / W) % 8 === FIRST, light = ray ? truth(i) : 0;
    rays.set([light, light, light, 1e38, 1, 1, 1], WORDS * i);
    hits.set([solid ? 1e7 : 1e38, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 20 * i);
    if (ray) flags[WORDS * i + 11] = TRACED | HISTORY;
  }
  const error = (known?: typeof rim) => {
    const out = drawNative(resolveCode(), [resolveUniformWords(W, H, 8, true, 0, H, 0, { pxInfoOffset: 0, ptSlotsOffset: 0, focalPx: FOCAL }, 0, 0, 0, undefined, known), rays, hits, new Float32Array(W * H * HISTORY_PIXEL_BYTES / 4), new Float32Array(rays.length), new Uint32Array(3), new Uint32Array(W * H)], [W, H], 3, 4);
    let sum = 0, n = 0;
    for (let i = 0; i < W * H; i++) if (high(i) > 0 && high(i) < 4 * THIN) { sum += (out[WORDS * i]! - truth(i)) ** 2; n++; }
    expect(n).toBeGreaterThan(500);
    return Math.sqrt(sum / n);
  };
  expect(error(rim)).toBeLessThan(.5 * error());
  const spoilt = drawNative(resolveCode(), [resolveUniformWords(W, H, 8, true, 0, H, 0, { pxInfoOffset: 0, ptSlotsOffset: 0, focalPx: FOCAL }, 0, 0, 0, undefined, rim), rays, hits, new Float32Array(W * H * HISTORY_PIXEL_BYTES / 4), new Float32Array(rays.length), new Uint32Array(3), new Uint32Array(W * H)], [W, H], 3, 4);
  let most = 0;
  for (let i = 0; i < W * H; i++) if (high(i) > 13 * THIN) most = Math.max(most, spoilt[WORDS * i]!);
  expect(most, 'light of the air over its edge').toBeLessThan(2 * Math.exp(-12));
});
