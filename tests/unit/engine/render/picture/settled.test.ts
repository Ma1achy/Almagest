import { expect, it } from 'vitest';
import { able } from '../../../helpers/native';
import { valueOf } from '../../../names/value';
import { childFrame, universeFrame, PC_PER_KM } from '../../../../../src/core/physics/frames/coordinates';
import { FlatScene, waterRows } from '../../../../../src/engine/render/debug-picture/scene';
import { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import { defaultViewRows } from '../../../../../src/engine/render/picture/pack';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { createSurfaceHitGrid, LightScene, SURFACE_HIT_FLOATS, writeSurfaceHit } from '../../../../../src/engine/render/picture/contract';
import { waterPart, waterVolumes } from '../../../../../src/engine/render/waters/part';
import { drawSplit, finish, immediate, type SplitFrame } from './split';

const width = 16, height = 12;
// source: src/engine/render/picture/shaders, FLAG_HAS_MOTION; rays that add the light of the ground themselves do not say how it moves
const HAS_MOTION = 1;
const frame = { deep: [], body: [], runs: 0 };

function bed() {
  const scene = new LightScene({ width, height, focalPx: 48 }, visibleBands, valueOf(channelsOf(visibleBands)));
  const grid = createSurfaceHitGrid(width, height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    writeSurfaceHit(grid, x, y, {
      distanceM: 12, emitterId: 13, emittedWm2Sr: [x / width, y / height, 0.1],
      reflectedWm2Sr: [0.5, 0.3, (x + y) % 2], transmission: [0, 0, 0], motionPx: [1, -1],
    });
  }
  scene.surfaceHits = grid;
  scene.add({ kind: 'far', address: 'sky', radianceWm2Sr: [0.2, 0.4, 0.8] });
  return scene;
}

function compare(scene: LightScene, parts: SplitFrame = frame, view?: FlatView) {
  const before = finish(scene, drawSplit(scene, view, { ...parts, edit: immediate }), 1, false, view);
  const flags = new Uint32Array(before.buffer);
  if (scene.surfaceHits) for (let i = 0; i < width * height; i++) { before.set([1, -1], 12 * i + 8); flags[12 * i + 11]! |= HAS_MOTION; }
  let walked: Float32Array | undefined;
  for (let phase = 0; phase < 16; phase++) {
    walked = drawSplit(scene, view, { ...parts, phase, stride: 4, sparse: walked });
  }
  const after = finish(scene, walked!, 1, true, view);
  expect(new Uint32Array(after.buffer)).toEqual(new Uint32Array(before.buffer));
  return after;
}

it.runIf(able)('matches the immediate walk after all phases for a hit, a cloud and a transparent foreground', () => {
  const scene = bed();
  const clear = compare(scene);
  scene.add({ kind: 'cloud', address: 'cloud', frame: 0, brick: {
    leastM: [-3, -3, 2], edgeM: 6, side: 1, surfaceM: 1, layers: [0, 9, 0, 9, 1, 0, 0, 0],
    density: new Float32Array([0, 0, 0, 0.1]), samples: 1, groundPass: 1, groundStart: 0, axis: 2,
  } });
  const cloudy = compare(scene);
  expect(cloudy[0]).toBeLessThan(clear[0]!);
  scene.add({ kind: 'surface', address: 'glass', shape: { type: 'hit', distanceM: 1 },
    emittedWm2Sr: [1, 0, 0], reflectedWm2Sr: [0, 0, 0], transmission: [0.5, 0.2, 0.7] });
  expect(compare(scene)[0]).toBeGreaterThan(1);
}, 120000);

it.runIf(able)('preserves the light of a point with no grid', () => {
  const scene = bed();
  scene.surfaceHits = undefined;
  scene.add({ kind: 'point', address: 'star', centreM: [0, 0, 20], radiusM: 0, irradianceWm2: [1, 2, 3] });
  const light = compare(scene);
  expect(Math.max(...light.filter((_, i) => i % 12 === 0))).toBeGreaterThan(100);
}, 120000);

it.runIf(able)('retains the water column and the light it calculates at the bed exactly once', () => {
  const scene = bed(), flat = new FlatScene();
  const body = flat.space(childFrame(universeFrame(), { id: 'water', kind: 'body', unitPc: PC_PER_KM / 1000 }));
  const words = new Float32Array(waterRows.rows * 4);
  waterRows.writeSome({
    location: [0, 0, 0, 5], sun: [0.6, 0, -0.8, 0], beam: [1, 1, 1, 0], sky: [1, 1, 1, 0],
    extinction: [0.2, 0.1, 0.05, 1.33], boundary: [0.00465, 1, 100, 0],
  }, words);
  flat.waveTable([[1, 0, 0, 0], [0, 1, 0, 0]]);
  for (const [x, y] of [[-3, -3], [9, -3], [-3, 9]] as const) flat.waterVertex(body, [x, y, -100], words.subarray(8));
  valueOf(waterVolumes(flat, scene, 1));
  const grid = scene.surfaceHits!;
  for (let i = 0; i < width * height; i++) {
    grid.data[SURFACE_HIT_FLOATS * i + 11] = 0.25;
    grid.data[SURFACE_HIT_FLOATS * i + 15] = 0.25;
    grid.data[SURFACE_HIT_FLOATS * i + 19] = -1;
  }
  const view = new FlatView();
  view.rows.next();
  view.rows.floats.set(defaultViewRows(scene.view));
  view.rows.floats[2] = -110;
  const wet = compare(scene, { deep: [], body: [waterPart], runs: 1 }, view);
  expect(wet[0]).toBeLessThan(0.5);
  expect(wet[0]).toBeGreaterThan(0);
}, 180000);

const PIXEL = width * height / 2 + width / 2;
function steam(bricks: readonly number[], opacityPerM: number, star = 0) {
  const scene = new LightScene({ width, height, focalPx: 48 }, visibleBands, valueOf(channelsOf(visibleBands)));
  for (const i of bricks) scene.add({ kind: 'cloud', address: 'steam' + i, frame: 0, brick: {
    leastM: [-3, -3, 2 + 6 * i], edgeM: 6, side: 1, surfaceM: 1, layers: [0, 900, 0, 900, 1, 0, 0, 0],
    density: new Float32Array([1, 1, 1, opacityPerM]), samples: 1, groundPass: 1, groundStart: 0, axis: 2,
  } });
  if (star) scene.add({ kind: 'point', address: 'sun', centreM: [0, 0, 800], radiusM: 30, irradianceWm2: [star, star, star] });
  const walked = drawSplit(scene, undefined, { ...frame, edit: immediate });
  return { light: walked[12 * PIXEL]!, through: walked[12 * PIXEL + 4]!, steps: new Uint32Array(walked.buffer)[12 * PIXEL + 7]!, left: (new Uint32Array(walked.buffer)[12 * PIXEL + 11]! & 128) !== 0 };
}
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i);

it.runIf(able)('counts every fine brick of thin steam a ray crosses, keeps the nearest when there are more, and says so', () => {
  const one = steam([0], 0.01);
  expect(one.through).toBeLessThan(1);
  for (const n of [4, 12, 20]) expect(steam(upTo(n), 0.01).through).toBeCloseTo(one.through ** n, 2);
  const near = steam(upTo(24), 0.002);
  expect(near.left).toBe(false);
  for (const order of [upTo(40), upTo(40).reverse()]) {
    const many = steam(order, 0.002);
    expect(many.left).toBe(true);
    expect(many.through).toBeCloseTo(near.through, 6);
  }
}, 240000);

it.runIf(able)('ends a ray in thick cloud when what lies behind is spent, unless a sun behind still shows', () => {
  const dense = steam(upTo(20), 0.5), thick = steam(upTo(4), 0.5);
  expect(dense.steps).toBeLessThan(6);
  expect(dense.through).toBe(0);
  expect(dense.light).toBeCloseTo(thick.light, 2);
  const sun = steam(upTo(4), 0.5, 1e6);
  expect(sun.light).toBeGreaterThan(1.5 * thick.light);
}, 240000);
