import { expect, it } from 'vitest';
import { drawNative } from '../../../../helpers/native';
import { valueOf } from '../../../../names/value';
import type { Vector3 } from '../../../../../../src/core/math/vec';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../../src/core/physics/frames/coordinates';
import { eastNorth } from '../../../../../../src/core/physics/frames/stand';
import { airLaws } from '../../../../../../src/engine/render/volume/air/laws';
import { joinedBlock } from '../../../../../../src/engine/render/picture/volume-store';
import { cloudBlock, cloudModules, steamModules } from '../../../../../../src/engine/render/volume/clouds/block';
import { packDenseVolume } from '../../../../../../src/engine/render/volume/clouds/dense';
import phase from '../../../../../../src/engine/render/shaders/phase.wgsl?raw';
import type { VolumeBoundRecord, VolumeSpace } from '../../../../../../src/engine/render/volume/march/layout';

const radiusM = 6_371_000, boxes = 10, edgeM = 20, topM = 16, up: Vector3 = [0, 0, 1], [east, north] = eastNorth(up);
const lossPerKm = (x: number, y: number, z: number) => z < 0 || z > topM ? 0
  : Math.max(0, 6 * Math.exp(-((x / 60) ** 2 + (y / 6) ** 2 + ((z - 8) / 5) ** 2)) * (1 + 0.4 * Math.sin(x / 7)) - 0.02);
// source: the steepest rise of the law above, per metre, found by its own differences at a tenth of a metre
const steepest = Array.from({ length: 2000 }, (_, i) => Math.abs(lossPerKm(i / 10 - 99.9, 0, 8) - lossPerKm(i / 10 - 100, 0, 8)) * 10).reduce((a, b) => Math.max(a, b));

const steam = (cellM: number, leastM: Vector3, sizeM: Vector3) =>
  packDenseVolume({ up, halfM: 110, lowM: 0, topM, cellM, column: (e, n) => z => lossPerKm(e * east[0] + n * north[0], e * east[1] + n * north[1], z) }, radiusM, { leastM, sizeM }, up);
const row = (cells: readonly number[]) => cells.map((cellM, i) =>
  steam(cellM, [(i - boxes / 2) * edgeM, -20, radiusM - 2], [edgeM, 40, 22]));

// source: tests/unit/helpers/native, a place among the module's variables is counted from the first, so these stand before the laws that read them
const declared = `
@group(0) @binding(0) var<storage, read> prim_data: array<vec4f>;
@group(0) @binding(1) var<storage, read> volume_store: array<vec4f>;
@group(0) @binding(2) var<storage, read> rays: array<vec4f>;
@group(0) @binding(3) var<storage, read> sky_store: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> found: array<vec4f>;`, probe = `
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let eye = rays[2u * id.x];
  let d = normalize(rays[2u * id.x + 1u].xyz);
  var region: CloudRegion;
  if (eye.w > 0.0) {
    region = cloudRegion(0u, eye.xyz, d, 0.0);
    let p = region.axes * eye.xyz + region.offsetKm;
    found[id.x] = vec4f(vox_ext_one(region.cfg, 0u, p, eye.w).ext, f32(region.present), 0.0, 0.0);
    return;
  }
  var t = 0.0;
  var depth = 0.0;
  var detail = vec3i(0);
  for (var n = 0u; n < 8000u && t < 0.4; n++) {
    if (t >= region.endKm) { region = cloudRegion(0u, eye.xyz, d, max(region.endKm, t)); }
    var ds = min(region.endKm - t, 0.4);
    if (region.present) {
      let sample = cloudSample(region.cfg, region.axes * (eye.xyz + d * t) + region.offsetKm, region.axes * d, t, 0.004, 0.0, 0.5, 100.0, ds, detail);
      detail = sample.detail;
      if (sample.refine) { continue; }
      ds = sample.lengthKm;
      depth += sample.depth;
    }
    t += ray_step(t, ds, 0.0);
  }
  region = cloudRegion(0u, eye.xyz + d * 0.03, d, 0.0);
  let toStar = giverWalk(region.cfg, CloudWalk(region.axes * (eye.xyz + d * 0.03) + region.offsetKm, vec3f(0.6, 0.0, 0.8), 0.004, 8u, 0.03, 0.4, 4u, WALK_STAR));
  found[id.x] = vec4f(depth, t, toStar, f32(region.present));
}`;

function read(volumes: VolumeBoundRecord[], rays: readonly (readonly number[])[], modules = cloudModules, main = probe) {
  const frame = childFrame(universeFrame(), { id: 'steam', kind: 'body', unitPc: PC_PER_KM / 1000 }), space: VolumeSpace = { cell: [0, 0, 0], frame, volumes };
  const { block, count } = valueOf(cloudBlock(space, 'steam', 1))!, store = new Float32Array(joinedBlock(block).length + 16);
  store.fill(radiusM / 1000, 0, 16);
  store.set(joinedBlock(block, 4), 16);
  const prims = new Float32Array(20);
  prims.set([1, 0, 0, 0], 8);
  new Uint32Array(prims.buffer).set([0, 0, 4, 0], 12);
  prims.set([...up, count], 16);
  return drawNative([declared, phase, ...airLaws, ...modules, main].join('\n'), [prims, store, Float32Array.from(rays.flat()), store, new Float32Array(2 * rays.length)], [rays.length / 2, 1]);
}

it('reads a row of ten boxes at two levels without a step at their joints', () => {
  const stepM = 0.25, count = 720, at = (i: number) => (i - count / 2) * stepM + 0.1;
  // source: wisps fade out where the eye sees less than two of its marks across the widest of them
  const plainKm = 0.02, rays = Array.from({ length: count }, (_, i) => [[at(i) / 1000, 0, 0.008, plainKm], [0, 0, -1, 0]]).flat();
  for (const cells of [Array(boxes).fill(1), Array.from({ length: boxes }, (_, i) => i < 5 ? 1 : 2)]) {
    const found = read(row(cells), rays);
    let most = 0, away = 0;
    for (let i = 1; i < count; i++) most = Math.max(most, Math.abs(found[4 * i]! - found[4 * i - 4]!));
    for (let i = 0; i < count; i++) { expect(found[4 * i + 1]).toBe(1); away = Math.max(away, Math.abs(found[4 * i]! - lossPerKm(at(i), 0, 8))); }
    expect(most).toBeLessThan(1.2 * steepest * stepM);
    expect(away).toBeLessThan(0.35);
  }
});

it('loses no steam where a ray passes from box to box or enters through its top', () => {
  const rays = [[-95, -1, 24, 190, 3, -20], [-99, 0, 9, 1, 0, 0], [30, 2, 40, -2, -1, -30], [-60, -12, 30, 90, 14, -26]]
    .flatMap(([x, y, z, dx, dy, dz]) => [[x! / 1000, y! / 1000, z! / 1000, 0], [dx!, dy!, dz!, 0]]);
  const whole = read([steam(1, [-100, -20, radiusM - 2], [200, 40, 22])], rays), parts = read(row(Array(boxes).fill(1)), rays), levels = read(row(Array.from({ length: boxes }, (_, i) => i % 2 + 1)), rays);
  for (let i = 0; i < rays.length / 2; i++) {
    const [eye, way] = [rays[2 * i]!, rays[2 * i + 1]!], long = Math.hypot(...way);
    let law = 0;
    for (let s = 0; s < 4000; s++) law += lossPerKm(...eye.slice(0, 3).map((x, k) => 1000 * x + way[k]! / long * (s + 0.5) / 10) as [number, number, number]) * 1e-4;
    expect(law).toBeGreaterThan(0.01);
    for (const found of [whole, parts, levels]) expect(Math.abs(found[4 * i]! / law - 1), 'ray ' + i).toBeLessThan(0.06);
    expect(Math.abs(parts[4 * i]! / whole[4 * i]! - 1), 'ray ' + i).toBeLessThan(0.01);
  }
});

it('finds the same depths with the program of steam alone as with the clouds of a whole sky beside it', () => {
  const rays = Array.from({ length: 60 }, (_, i) => {
    const toward = [40 * Math.sin(7 * i), 12 * Math.sin(3 * i), 4 + 8 * ((i * 0.37) % 1)], from = [90 * Math.cos(i), 15 * Math.sin(i), 6 + (i % 14)];
    return [[...from.map(x => x / 1000), 0], [...toward.map((x, k) => x - from[k]!), 0]];
  }).flat();
  const boxes = [steam(1, [-110, -110, radiusM - 2], [220, 220, 22])], sky = read(boxes, rays), alone = read(boxes, rays, steamModules);
  expect(sky.filter((x, i) => i % 4 === 0 && x > 0.01).length).toBeGreaterThan(20);
  expect(sky.filter((x, i) => i % 4 === 2 && x > 0.001).length).toBeGreaterThan(5);
  for (let i = 0; i < sky.length; i++) expect(Math.abs(alone[i]! - sky[i]!), 'number ' + i).toBeLessThan(1e-4 * Math.max(1, Math.abs(sky[i]!)));
});

it('reads the sky that comes on the share of the rays that it has, and the one that goes on all others', () => {
  const at: Vector3[] = [[-110, -110, radiusM - 2], [220, 220, 22]], law = (z: number) => z < 0 || z > topM ? 0 : 40;
  const thin = packDenseVolume({ up, halfM: 110, lowM: 0, topM, cellM: 1, column: () => law }, radiusM, { leastM: at[0]!, sizeM: at[1]! }, up), thick = steam(1, at[0]!, at[1]!);
  const ray = [[0, 0, 0.03, 0], [0, 0, -1, 0]], draws = 400, shares = [0, 0.25, 0.7, 1];
  const main = probe.replace('let eye = rays', `airCloudsTurned = array<f32, 4>(${shares.map(x => x.toFixed(2)).join(', ')})[id.x / ${draws}u]; airLot = fract(f32(id.x % ${draws}u) * 0.6180339); let eye = rays`);
  const many = shares.flatMap(() => Array.from({ length: draws }, () => ray)).flat(), found = read([{ ...thin, turn: 'comes' }, { ...thick, turn: 'goes' }], many, cloudModules, main);
  const [comes, goes] = [thin, thick].map(one => Math.exp(-read([one], ray)[0]!)) as [number, number];
  expect(Math.abs(comes - goes)).toBeGreaterThan(0.005);
  for (const [n, share] of shares.entries()) {
    let sum = 0;
    for (let i = 0; i < draws; i++) sum += Math.exp(-found[4 * (n * draws + i)]!);
    expect(Math.abs(sum / draws - (share * comes + (1 - share) * goes)), 'share ' + share).toBeLessThan(0.01 * Math.abs(comes - goes) + 1e-5);
  }
});
