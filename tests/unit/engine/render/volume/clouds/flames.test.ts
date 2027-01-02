import { expect, it } from 'vitest';
import { drawNative } from '../../../../helpers/native';
import { valueOf } from '../../../../names/value';
import type { Vector3 } from '../../../../../../src/core/math/vec';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../../src/core/physics/frames/coordinates';
import { phaseHg } from '../../../../../../src/core/physics/light/phase.twin';
import { airLaws } from '../../../../../../src/engine/render/volume/air/laws';
import { joinedBlock } from '../../../../../../src/engine/render/picture/volume-store';
import { cloudBlock, steamModules } from '../../../../../../src/engine/render/volume/clouds/block';
import { packDenseVolume } from '../../../../../../src/engine/render/volume/clouds/dense';
import { liveRows, type Flame } from '../../../../../../src/engine/render/volume/clouds/live';
import phase from '../../../../../../src/engine/render/shaders/phase.wgsl?raw';
import type { VolumeSpace } from '../../../../../../src/engine/render/volume/march/layout';

const radiusM = 6_371_000, up: Vector3 = [0, 0, 1], HALF = 200;
const flame: Flame = { fromM: [-150, 0, radiusM + 100], toM: [-150, 0, radiusM + 104], radiusM: 1, wSrUm: [1e6, 2e6, 3e6, 4e6] };
const probe = `
@group(0) @binding(0) var<storage, read> prim_data: array<vec4f>;
@group(0) @binding(1) var<storage, read> volume_store: array<vec4f>;
@group(0) @binding(2) var<storage, read> points: array<vec4f>;
@group(0) @binding(3) var<storage, read> sky_store: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> found: array<vec4f>;
fn flamesSeen(region: CloudRegion, x: vec3f, d: vec3f) -> vec4f {
  var sent = vec4f(0.0);
  for (var i = 0u; i < flameCount(); i++) {
    let flame = flameAt(region, x, i);
    var depths = vec2f(0.0);
    for (var leg = 0u; leg < 2u * u32(flameCounts(flame)); leg++) { depths[leg] = giverWalk(region.cfg, flameWalk(flame, x, leg, 0.05, 0.5)); }
    sent += flameSends(region, flame, d, depths.x, depths.y, vec4f(1.0));
  }
  return sent;
}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let at = points[id.x].xyz;
  let region = cloudRegion(0u, at, vec3f(0.0, 1.0, 0.0), 0.0);
  found[id.x] = flamesSeen(region, region.axes * at + region.offsetKm, vec3f(0.0, 1.0, 0.0));
}`;
function lightAt(xs: readonly number[], perKm: number, flames: readonly Flame[] = []) {
  const record = packDenseVolume({ up, halfM: HALF, lowM: 0, topM: 200, cellM: 8, column: () => () => perKm }, radiusM, { leastM: [-HALF, -HALF, radiusM - 2], sizeM: [2 * HALF, 2 * HALF, 2 * HALF] }, up);
  const frame = childFrame(universeFrame(), { id: 'smoke', kind: 'body', unitPc: PC_PER_KM / 1000 }), space: VolumeSpace = { cell: [0, 0, 0], frame, volumes: [record] };
  const { block, count } = valueOf(cloudBlock(space, 'smoke', 1))!, live = liveRows(flames, undefined, { east: [1, 0, 0], up, radiusM }), store = new Float32Array(joinedBlock(block).length + 16 + live.length);
  store.fill(radiusM / 1000, 0, 16);
  store.set(joinedBlock(block, 4), 16);
  store.set(live, 16 + joinedBlock(block).length);
  const prims = new Float32Array(20);
  prims.set([1, 0, 0, 0], 8);
  new Uint32Array(prims.buffer).set([0, 0, 4, 4 + joinedBlock(block).length / 4], 12);
  prims.set([...up, count], 16);
  const found = drawNative([phase, ...airLaws, ...steamModules, probe].join('\n'), [prims, store, Float32Array.from(xs.flatMap(x => [x / 1000, 0, 0.102, 0])), store, new Float32Array(4 * xs.length)], [xs.length, 1]);
  return xs.map((_, i) => [...found.slice(4 * i, 4 * i + 4)]);
}

it('lights thin smoke by the free light of the flame, as the square of the way to it', () => {
  const xs = [-100, -50, 50], around = 0.65 * phaseHg(0, 0.75) + 0.35 * phaseHg(0, -0.05);
  for (const [i, sent] of lightAt(xs, 1e-3, [flame]).entries()) for (const [band, wSrUm] of flame.wSrUm.entries())
    expect(sent[band]! / (wSrUm / (xs[i]! + 150) ** 2 * around)).toBeCloseTo(1, 1);
});

it('lets the light wander through thick smoke far beyond the reach of a straight ray, and weaker the farther', () => {
  const xs = [-100, -50, 0, 50, 100], lit = lightAt(xs, 200, [flame]).map(sent => sent[0]!);
  for (let i = 1; i < xs.length; i++) expect(lit[i]!).toBeLessThan(lit[i - 1]!);
  expect(lit[2]! / (1e6 / 150 ** 2)).toBeGreaterThan(Math.exp(-15));
  expect(lit.every(x => x > 0 && Number.isFinite(x))).toBe(true);
});

it('is dark without a flame', () => { expect(lightAt([0], 200).flat()).toEqual([0, 0, 0, 0]); });
