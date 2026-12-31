import { expect, it } from 'vitest';
import { able, drawNative } from '../../../helpers/native';
import { valueOf } from '../../../names/value';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { createSurfaceHitGrid, LightScene, SURFACE_HIT_FLOATS, writeSurfaceHit } from '../../../../../src/engine/render/picture/contract';
import { HISTORY_PIXEL_BYTES, RADIANCE_PIXEL_BYTES, reprojectUniformWords, resolveUniformWords } from '../../../../../src/engine/render/picture/pack';
import { reprojectCode, resolveCode } from '../../../../../src/engine/render/picture/shader-code';
import { drawSplit, finish, immediate } from './split';

const width = 16, height = 12, focalPx = 48, pixels = width * height;
const size = [width, height] as const;
const frame = { deep: [], body: [], runs: 0 };
const pixelWords = RADIANCE_PIXEL_BYTES / 4, historyWords = HISTORY_PIXEL_BYTES / 4;
const picture = () => new Float32Array(pixels * pixelWords);
const history = () => new Float32Array(pixels * historyWords);

function stripes(air: boolean, shift = 0, edge = 0, motionPx = 0) {
  const scene = new LightScene({ width, height, focalPx }, visibleBands, valueOf(channelsOf(visibleBands)));
  const grid = createSurfaceHitGrid(width, height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const light = (x + y + shift) % 2 ? 1.375 : 0.03125;
    writeSurfaceHit(grid, x, y, {
      distanceM: x < edge ? 2 : 100, emitterId: x < edge ? 42 : 7, motionPx: [motionPx, 0],
      emittedWm2Sr: [light, 0, light], reflectedWm2Sr: [0, light, light], transmission: [0, 0, 0],
    });
  }
  scene.surfaceHits = grid;
  if (air) scene.add({
    kind: 'volume', address: 'air', shape: { type: 'slab', fromM: 1, toM: 80 },
    extinctionPerM: [0.005, 0.01, 0.015], emissionWm3Sr: [0, 0, 0], scatteringWm3Sr: [0.001, 0.002, 0.003],
  });
  scene.add({ kind: 'far', address: 'behind', radianceWm2Sr: [11, 12, 13] });
  return scene;
}

interface Previous { readonly history: Float32Array; readonly full: Float32Array }

function flight(scene: LightScene, previous?: Previous, yaw = 0, edit?: (code: string) => string) {
  const hits = scene.surfaceHits!.data, c = Math.cos(yaw), s = Math.sin(yaw);
  const warp = reprojectUniformWords(width, height, !!previous, !previous, focalPx, focalPx, 0, true,
    [c, 0, s], [0, 1, 0], [-s, 0, c], [0, 0, 0]);
  const sparse = drawNative(reprojectCode(), [warp, previous?.history ?? history(), hits, previous?.full ?? picture(), picture()], size, 2);
  const walked = drawSplit(scene, undefined, { ...frame, stride: 4, sparse, edit });
  const inputs = [resolveUniformWords(width, height, 4, true), walked, hits, history(), picture(), new Uint32Array(3), new Uint32Array(width * height)];
  return { history: drawNative(resolveCode(), inputs, size, 2, 3), full: drawNative(resolveCode(), inputs, size, 2, 4), walked };
}

function worst(a: Float32Array, b: Float32Array) {
  let error = 0;
  for (let i = 0; i < pixels; i++) for (let c = 0; c < 3; c++) {
    error = Math.max(error, Math.abs(a[pixelWords * i + c]! - b[pixelWords * i + c]!));
  }
  return error;
}

const exact = (scene: LightScene) => finish(scene, drawSplit(scene, undefined, { ...frame, edit: immediate }), 1, false);

it.runIf(able).each([false, true])('retains one-pixel checks on the first stride-four frame, air %s', air => {
  const scene = stripes(air), reference = exact(scene);
  const live = flight(scene);
  expect(worst(live.full, reference)).toBeLessThan(2e-6);
  expect(worst(flight(scene, undefined, 0, immediate).full, reference)).toBeGreaterThan(0.5);
  for (let i = 0; i < pixels; i++) {
    expect(live.history[i * historyWords]).toBeCloseTo(live.history[0]!, 6);
    expect(live.history[i * historyWords + 4]).toBeGreaterThan(0);
    expect(live.full[i * pixelWords + 4]).toBe(0);
  }
}, 120000);

it.runIf(able)('keeps the current checks over sixty third-pixel turns and moving hits', () => {
  const scenes = [stripes(true), stripes(true, 1)], references = scenes.map(exact);
  let last: Previous | undefined, error = 0;
  for (let turn = 0; turn < 60; turn++) {
    const phase = Math.floor(turn / 3) % 2;
    last = flight(scenes[phase]!, last, Math.atan(1 / (3 * focalPx)));
    error = Math.max(error, worst(last.full, references[phase]!));
  }
  expect(error).toBeLessThan(3e-6);
  const moving = stripes(true, 0, 0, 1);
  const result = flight(moving, last);
  expect(worst(result.full, exact(moving))).toBeLessThan(3e-6);
  expect(result.full[8]).toBe(1);
}, 120000);

it.runIf(able)('fills a newly exposed hill from its own depth behind a moving foreground', () => {
  const first = flight(stripes(true, 0, 10));
  const still = stripes(true, 0, 10);
  expect(worst(flight(still, first, Math.atan(1 / (3 * focalPx))).full, exact(still))).toBeLessThan(2e-6);
  const next = stripes(true, 1, 7);
  const live = flight(next, first, Math.atan(1 / (3 * focalPx)));
  expect(worst(live.full, exact(next))).toBeLessThan(2e-6);
  expect(new Uint32Array(live.walked.buffer)[pixelWords * 9 + 11]! & 2).toBe(0);
  expect(new Uint32Array(live.full.buffer)[pixelWords * 9 + 10]).toBe(7);
  expect(live.full[pixelWords * 9 + 3]).toBe(100);
}, 120000);

it.runIf(able)('averages the path through successive rounds without averaging the moving surface', () => {
  const before = stripes(true), after = stripes(true, 1);
  let sparse = drawSplit(before, undefined, { ...frame, round: 1 });
  for (let phase = 0; phase < 16; phase++) sparse = drawSplit(after, undefined, { ...frame, stride: 4, phase, round: 2, sparse });
  expect(worst(finish(after, sparse), exact(after))).toBeLessThan(2e-6);
});

it.runIf(able)('keeps sky out of ground and ground out of sky in the first frame and over a moving horizon', () => {
  const first = stripes(false), second = stripes(false);
  first.surfaceHits!.data.fill(0, 0, SURFACE_HIT_FLOATS * (5 * width + 1));
  second.surfaceHits!.data.fill(0, 0, SURFACE_HIT_FLOATS * (6 * width + 2));
  const a = flight(first), b = flight(second, a, Math.atan(1 / (3 * focalPx)));
  expect(worst(a.full, exact(first))).toBeLessThan(3e-6);
  expect(worst(b.full, exact(second))).toBeLessThan(3e-6);
});
