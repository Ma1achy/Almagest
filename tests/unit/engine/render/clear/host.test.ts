import { tileUniformWords } from '../../../../../src/engine/render/tile-uniform';
import { expect, it } from 'vitest';
import { ClearScene, type ClearMedium } from '../../../../../src/engine/render/clear/contract';
import { bakeSdfBrick } from '../../../../../src/engine/render/clear/grid-fields';
import { opticalRecordFromSubstance } from '../../../../../src/engine/render/clear/optics';
import { giveClearSpans } from '../../../../../src/engine/render/clear/host';
import { clearUniformWords, packClearScene } from '../../../../../src/engine/render/clear/pack';
import { clearHitsCode } from '../../../../../src/engine/render/clear/shader-code';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { createSurfaceHitGrid, LightScene, writeSurfaceHit } from '../../../../../src/engine/render/picture/contract';
import { drawNative } from '../../../helpers/native/index';
import { valueOf } from '../../../names/value';
import { nativeAble, runNativeClear, stripNonNativeClear } from './native-clear';

const view = { width: 2, height: 1, focalPx: 100 };
const channels = valueOf(channelsOf(visibleBands));
const scene = () => new ClearScene(view, visibleBands, channels);

it.runIf(nativeAble)('keeps normals out of light and reads the second shared picture hit at the right stride', () => {
  const clear = scene();
  const grid = createSurfaceHitGrid(2, 1);
  writeSurfaceHit(grid, 1, 0, { distanceM: 5, normal: [0, 0, -1], emittedWm2Sr: [2, 3, 4],
    reflectedWm2Sr: [5, 6, 7], transmission: [0, 0, 0] });
  clear.light.surfaceHits = grid;
  const result = runNativeClear(clear);
  expect([...result.radianceWm2Sr]).toEqual([0, 0, 0, 7, 9, 11]);
  expect(result.depthM[1]).toBe(5);
});

it.runIf(nativeAble)('gives the nearest of five solids to the picture and preserves a nearer prior hit', () => {
  const clear = scene();
  for (const depth of [6, 5, 4, 3, 2]) {
    clear.addSdfBrick(bakeSdfBrick([-1, -1, depth - 0.5], 0.1, [21, 21, 11], p => depth - p[2], {
      roughness: 0.3, primaryAlbedo: [1, 1, 1], secondaryAlbedo: [1, 1, 1], accentAlbedo: [1, 1, 1] }));
  }
  const packed = valueOf(packClearScene(clear, 1 << 24));
  const target = createSurfaceHitGrid(2, 1);
  writeSurfaceHit(target, 0, 0, { distanceM: 1, emittedWm2Sr: [7, 2, 3], reflectedWm2Sr: [0, 0, 0], transmission: [0, 0, 0] });
  const out = drawNative(stripNonNativeClear(clearHitsCode()), [clearUniformWords(packed, 0, 1), packed.tileData,
    packed.primitives, packed.materials, packed.surfaceHits, target.data], [2, 1], 1);
  expect(out[0]).toBe(1);
  expect(out[8]).toBe(7);
  expect(out[20]).toBeCloseTo(2, 1);
  expect(out[26]).toBeCloseTo(-1, 2);
  expect(runNativeClear(clear).depthM[1]).toBe(out[20]);
});

it('gives bounded spans once and reports unsupported media before appending anything', () => {
  const clear = scene();
  const light = new LightScene(view, visibleBands, channels);
  const medium: ClearMedium = { address: 'lake', shape: { type: 'slab', fromM: 1, toM: 4 }, emissionWm3Sr: [0, 0, 0],
    refractiveIndex: 1.33, absorptionPerM: [1, 0, 0], molecularScatteringPerM: [0, 2, 0],
    scatteringPerM: [0, 0, 3], asymmetryG: 0, ambientIrradianceWm2: [0, 0, 0] };
  clear.addMedium(medium);
  expect(giveClearSpans(clear, light).ok).toBe(true);
  expect(light.volumes[0]?.extinctionPerM).toEqual([1, 2, 3]);
  clear.addMedium({ ...medium, shape: { type: 'half-space', normal: [0, -1, 0], offsetM: 0 } });
  expect(giveClearSpans(clear, light).ok).toBe(false);
  expect(light.volumes.length).toBe(1);
});

it('reports a missing refracted path at the surface address before publishing light', () => {
  const clear = scene();
  const light = new LightScene(view, visibleBands, channels);
  clear.addSurface({ address: 'pane 8', shape: { type: 'quad', originM: [0, 0, 3],
    uAxis: [1, 0, 0], vAxis: [0, 1, 0], halfUM: 1, halfVM: 1 },
    optical: valueOf(opticalRecordFromSubstance('window glass', visibleBands)) });
  expect(giveClearSpans(clear, light)).toMatchObject({ ok: false,
    error: { kind: 'part-not-in-yet', what: expect.stringContaining('pane 8') } });
  expect(light.volumes).toHaveLength(0);
});

it('packs one common tile dispatch prefix with room for pass-specific words', () => {
  const dimensions = { width: 93, height: 87, tilePx: 8 };
  const packed = valueOf(packClearScene(scene(), 1 << 20));
  const words = clearUniformWords({ ...packed, ...dimensions }, 13, 5);
  expect([...tileUniformWords(7, dimensions, 13, 5)]).toEqual([93, 87, 8, 13, 5, 0, 0]);
  expect([...words.subarray(0, 5)]).toEqual([93, 87, 8, 13, 5]);
});
