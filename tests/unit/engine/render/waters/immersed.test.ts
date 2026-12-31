import { expect, it } from 'vitest';
import { able } from '../../../helpers/native';
import { valueOf } from '../../../names/value';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { FlatScene, waterRows } from '../../../../../src/engine/render/debug-picture/scene';
import { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { createSurfaceHitGrid, LightScene, writeSurfaceHit } from '../../../../../src/engine/render/picture/contract';
import { defaultViewRows } from '../../../../../src/engine/render/picture/pack';
import { rippleTiles } from '../../../../../src/makers/land/sea/ripples';
import { ripplesKey, waterPart, waterVolumes } from '../../../../../src/engine/render/waters/part';
import { drawSplit, finish, immediate } from '../picture/split';

const width = 16, height = 12;
function look(waves: readonly (readonly [number, number, number, number])[], bedM = 1.5, antipode = false) {
  const scene = new LightScene({ width, height, focalPx: 48 }, visibleBands, valueOf(channelsOf(visibleBands))), flat = new FlatScene();
  const grid = scene.surfaceHits = createSurfaceHitGrid(width, height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width / 2; x++)
    writeSurfaceHit(grid, x, y, { distanceM: bedM, emitterId: 13, emittedWm2Sr: [0, 0, 0], reflectedWm2Sr: [1, 1, 1], transmission: [0, 0, 0] });
  const body = flat.space(childFrame(universeFrame(), { id: 'water', kind: 'body', unitPc: PC_PER_KM / 1000 })), words = new Float32Array(waterRows.rows * 4);
  waterRows.writeSome({ location: [0, 0, 0, 5], sun: [0.6, 0, -0.8, 1], beam: [1, 1, 1, 0], sky: [1, 1, 1, 0], deep: [0.02, 0.04, 0.08, 0],
    extinction: [0.2, 0.1, 0.05, 1.33], spread: [0.001, 0.001, 0.001, 0.1], returned: [0.03, 0.05, 0.04, 0.06], returnedSpread: [0.0001, 0.0001, 0.0001, 0.03],
    boundary: [0.00465, 1, 100, waves.length ? 5 : 0] }, words);
  flat.waveTable([[1, 0, 0, 0], [0, 1, 0, waves.length], [0, 0, 0, 1], [0, 0, 0, 0], ...waves]);
  flat.volumes.hold({ key: ripplesKey(body), revision: 1, data: rippleTiles(9.81, 0n).rows });
  for (const [x, y] of [[-30, -30], [90, -30], [-30, 90]] as const) flat.waterVertex(body, [x, y, -100], words.subarray(8));
  if (antipode) {
    const night = new Float32Array(waterRows.rows * 4);
    waterRows.writeSome({ location: [0, 0, 0, 5], sun: [0, 0, 1, 1], boundary: [0.00465, 1, 100, 0] }, night);
    for (const [x, y] of [[-300, -300], [900, -300], [-300, 900]] as const) flat.waterVertex(body, [x, y, 100], night.subarray(8));
    for (let i = 0; i < width * height; i++) { grid.data[20 * i + 11] = 0.25; grid.data[20 * i + 15] = 0.25; grid.data[20 * i + 19] = -2; }
  }
  valueOf(waterVolumes(flat, scene, { corners: 1, modes: 1 }, { eye: () => [0, 0, -98] }));
  const view = new FlatView();
  view.rows.next();
  view.rows.floats.set(defaultViewRows(scene.view));
  view.rows.floats[2] = -98;
  return finish(scene, drawSplit(scene, view, { deep: [], body: [waterPart], runs: 1, edit: immediate }), 1, false, view);
}
const channel = (light: Float32Array, c: number) => Array.from({ length: width * height }, (_, i) => light[12 * i + c]!);

it.runIf(able)('takes more light the farther the bed, also where it lies deeper than the corners say', () => {
  const light = [1, 2, 2.9, 3.1, 4, 6].map(bedM => look([], bedM));
  for (const c of [0, 1, 2]) light.reduce((near, far) => { expect(channel(far, c)[98]!).toBeLessThan(channel(near, c)[98]!); return far; });
  expect(channel(light.at(-1)!, 0)[98]! / channel(light[0]!, 0)[98]!).toBeLessThan(channel(light.at(-1)!, 2)[98]! / channel(light[0]!, 2)[98]!);
}, 180000);

it.runIf(able)('fills every ray of an eye under waves with the light of the water', () => {
  for (const waves of [[], [[2, 0, 0.02, 0.3], [1.3, 0.9, 0.03, 1.1]]] as const) {
    const light = look(waves), blue = channel(light, 2), name = `${waves.length} waves`;
    expect(blue.every(Number.isFinite), name).toBe(true);
    expect(Math.min(...blue), name).toBeGreaterThan(0);
  }
}, 180000);

it.runIf(able)('knows no sea on the far side of the world through the ground', () => {
  const own = look([], 1.5), through = look([], 1.5, true);
  for (let i = 0; i < width * height; i++) if (i % width < width / 2) for (const c of [0, 1, 2]) expect(through[12 * i + c]).toBeCloseTo(own[12 * i + c]!, 6);
}, 180000);
