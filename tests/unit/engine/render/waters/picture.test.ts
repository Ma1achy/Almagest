import { expect, it } from 'vitest';
import { childFrame, universeFrame, PC_PER_KM } from '../../../../../src/core/physics/frames/coordinates';
import { FlatScene, waterRows } from '../../../../../src/engine/render/debug-picture/scene';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { LightScene, createSurfaceHitGrid, writeSurfaceHit } from '../../../../../src/engine/render/picture/contract';
import { composeCode } from '../../../../../src/engine/render/picture/shader-code';
import { thingHitsCode } from '../../../../../src/engine/render/things/hits/pass.gpu';
import { galaxyPart } from '../../../../../src/engine/render/volume/galaxies/part';
import { airPart } from '../../../../../src/engine/render/volume/air/part';
import { waterCode } from '../../../../../src/engine/render/waters/pass.gpu';
import { wavesKey, waterPart, waterVolumes } from '../../../../../src/engine/render/waters/part';
import { able, drawNative } from '../../../helpers/native';
import { validateWgsl } from '../../../helpers/native/validate';
import { valueOf } from '../../../names/value';
import { waterVertex, waveTable } from '../../../helpers/water';

it.runIf(able)('links water with the same cloud march, air and galaxy modules in either order', () => {
  validateWgsl('water-raster', waterCode());
  for (const parts of [[airPart, waterPart], [waterPart, airPart]]) {
    const code = composeCode([galaxyPart, ...parts]);
    expect(code.match(/fn airInterval\(/g)).toHaveLength(1);
    validateWgsl('water-light', code);
  }
});

it.runIf(able)('CHECK-crossing keeps the solid and the interface in either order', () => {
  const source = thingHitsCode.slice(0, thingHitsCode.indexOf('@group')) + `
@group(0) @binding(0) var<storage, read_write> hits: array<PictureHit>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let crossing = bitcast<vec4u>(vec4f(0.25, 0.5, 0, -17));
  let bed = vec4u(pack2x16snorm(vec2f(0.0, 1.0)), (pack2x16snorm(vec2f(0.0, 0.0)) & 0xffffu) | (pack2x16unorm(vec2f(0.0, 1.0)) & 0xffff0000u), 0u, bitcast<u32>(8.0));
  let light = vec4u(bitcast<vec3u>(vec3f(32, 8, 2)), 73u);
  let first = nearerThing(hits[id.x], select(crossing, bed, id.x == 1u), light, vec3f(1.0));
  hits[id.x] = nearerThing(first, select(bed, crossing, id.x == 1u), light, vec3f(1.0));
}`;
  const out = drawNative(source, [createSurfaceHitGrid(2, 1).data], [2, 1], 2);
  expect(out.slice(0, 20)).toEqual(out.slice(20));
  expect([out[0], out[11], out[15], out[19]]).toEqual([8, 0.25, 0.5, -17]);
  expect([...out.slice(12, 15)]).toEqual([32, 8, 2]);
});

// source: MEASURED, the whole Earth on the chip (2 January 2027, 73efbc1a7a): land over a tile of water was marked as water, and until a ray came it was shown as the plain sea, black or blue in the squares of the pages
it.runIf(able)('marks no water behind land, and keeps the mark before a bed and where nothing stands', () => {
  const source = thingHitsCode.slice(0, thingHitsCode.indexOf('@group')) + `
@group(0) @binding(0) var<storage, read_write> hits: array<PictureHit>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  hits[id.x] = nearerThing(hits[id.x], bitcast<vec4u>(vec4f(0.25, 0.5, 5.0, -17.0)), vec4u(0u), vec3f(1.0));
}`;
  const grid = createSurfaceHitGrid(3, 1);
  for (const [x, distanceM] of [[0, 4], [1, 6]] as const) writeSurfaceHit(grid, x, 0, { distanceM, emittedWm2Sr: [0, 0, 0], reflectedWm2Sr: [3, 2, 1], transmission: [0, 0, 0] });
  const land = grid.data.slice(0, 20), out = drawNative(source, [grid.data], [3, 1], 1);
  expect(out.slice(0, 20)).toEqual(land);
  expect([out[20 + 19], out[40 + 19]]).toEqual([-17, -17]);
  expect([...out.slice(32, 35)]).toEqual([3, 2, 1]);
});

it('bounds water separately per body and shares the selected corner and mode buffers', () => {
  const scene = new FlatScene();
  const bands = { channels: [0.627, 0.561, 0.473].map(um => [[um, 1] as [number, number]]), z: 0 };
  const picture = new LightScene({ width: 640, height: 360, focalPx: 500 }, bands, valueOf(channelsOf(bands)));
  for (const radiusM of [50, 200]) {
    const frame = scene.space(childFrame(universeFrame(), { id: String(radiusM), kind: 'body', unitPc: PC_PER_KM / 1000 }));
    scene.volumes.hold({ key: wavesKey(frame), revision: 1, data: new Float32Array(4) });
    const words = new Float32Array(waterRows.rows * 4);
    waterRows.writeSome({ boundary: [0.01, 1, radiusM, 0] }, words);
    waveTable(scene, [[1, 0, 0, 0], [0, 1, 0, 0]]);
    for (let i = 0; i < 3; i++) waterVertex(scene, frame, [0, 0, radiusM], words.subarray(8));
  }
  valueOf(waterVolumes(scene, picture, { corners: 1, modes: 1, given: 1 }));
  expect(picture.customVolumes.map(v => Math.round(v.edge))).toEqual([100, 400]);
  const [near, far] = picture.customVolumes.map(v => v.blocks);
  expect(near!.slice(0, 2)).toEqual(far!.slice(0, 2));
  expect(near!.map(block => block.key)).toEqual(['waters/corners', 'waters/modes', wavesKey(0)]);
});

it('retains a water interval for rays pointed down from between the surface and bed', () => {
  const scene = new FlatScene();
  const bands = { channels: [0.627, 0.561, 0.473].map(um => [[um, 1] as [number, number]]), z: 0 };
  const words = new Float32Array(waterRows.rows * 4);
  waterRows.writeSome({ boundary: [0.01, 1, 6000000, 0], location: [0, 0, 0, 5] }, words);
  const frame = scene.space(childFrame(universeFrame(), { id: 'water', kind: 'body', unitPc: PC_PER_KM / 1000 }));
  scene.volumes.hold({ key: wavesKey(frame), revision: 1, data: new Float32Array(4) });
  for (const [x, y] of [[-1, -1], [3, -1], [-1, 3]] as const) waterVertex(scene, frame, [x, y, 6000000.125], words.subarray(8));
  const at = (heightM: number) => {
    const picture = new LightScene({ width: 640, height: 360, focalPx: 500 }, bands, valueOf(channelsOf(bands)));
    valueOf(waterVolumes(scene, picture, { corners: 1, modes: 1, given: 1 }, { eye: () => [0, 0, 6000000 + heightM] }));
    return picture.customVolumes[0]!.more;
  };
  expect(at(0)).toEqual([1, 0.25, 0.25, 0.125]);
  expect(at(0.25)).toBeUndefined();
  expect(at(-6)).toBeUndefined();
});
