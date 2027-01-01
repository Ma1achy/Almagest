import { expect, it } from 'vitest';
import { add, len, scale, sub, unit, type Vector3 } from '../../../../src/core/math/vec';
import { visibleBands } from '../../../../src/core/physics/matter/substances/paint';
import { succeeded } from '../../../../src/core/result';
import { pointIn } from '../../../../src/engine/render/light/near-lamps';
import phase from '../../../../src/engine/render/shaders/phase.wgsl?raw';
import { airLaws } from '../../../../src/engine/render/volume/air/laws';
import { cloudBlock, steamModules } from '../../../../src/engine/render/volume/clouds/block';
import { liveRows } from '../../../../src/engine/render/volume/clouds/live';
import type { VolumeBoundRecord, VolumeSpace } from '../../../../src/engine/render/volume/march/layout';
import { fireFrame, turnedFrame } from '../../../../src/engine/simulate/worlds/scene';
import { designNamed, sceneOfDesign } from '../../../../src/session/worlds/design';
import { designClouds } from '../../../../src/session/worlds/design/clouds';
import { eastNorth } from '../../../../src/core/physics/frames/stand';
import { steps, type Moment } from '../../../../src/universe/time/clock';
import { drawNative } from '../../helpers/native';
import { valueOf } from '../../names/value';

const light = { of: async () => succeeded({ overDesign: () => ({ incident: () => succeeded({}) }) }) };
const take = (async () => succeeded(light)) as never;
const design = designNamed('flight-shuttle-fire')!, body = design.scene.spheres.find(({ id }) => id === design.body)!, { radiusM } = body;

const probe = `
@group(0) @binding(0) var<storage, read> prim_data: array<vec4f>;
@group(0) @binding(1) var<storage, read> volume_store: array<vec4f>;
@group(0) @binding(2) var<storage, read> points: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> found: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let at = points[id.x].xyz;
  let region = cloudRegion(0u, at, vec3f(0.0, 1.0, 0.0), 0.0);
  if (!region.present) { found[id.x] = vec4f(0.0); return; }
  let p = region.axes * at + region.offsetKm;
  found[id.x] = vec4f(vox_read(region.cfg, 0u, p).depth, vox_way(region.cfg, p), 0.0, 1.0);
}`;
async function trailMadeAt(moment: Moment): Promise<VolumeBoundRecord> {
  const clouds = valueOf(await designClouds({ address: design.address, moment }, design, design.body, take)), edge = clouds.widestM! / 4;
  return valueOf(clouds.volume!({ leastM: [-edge, -edge, -edge], mostM: [edge, edge, edge] } as never, [0, 0, 0], visibleBands, 8))!;
}
function nozzleAt(moment: Moment) {
  const scene = sceneOfDesign(design, moment), ground = turnedFrame(scene, body);
  const fire = scene.fires!.find(({ rides }) => rides === 'booster-left')!, own = fireFrame(scene, fire)!, [plume] = fire.plumes, [from, to] = [plume!.at, add(plume!.at, plume!.dir, 100)].map(at => pointIn(own, at as Vector3, ground)) as [Vector3, Vector3];
  return { ground, from, way: unit(sub(to, from)) };
}
function perKmAt(record: VolumeBoundRecord, moment: Moment, points: readonly Vector3[]) {
  const { ground } = nozzleAt(moment), up = unit(points[0]!), [east] = eastNorth(up), column = { east, up, radiusM };
  const { block, count, live: moving } = valueOf(cloudBlock({ cell: [0, 0, 0], frame: ground, volumes: [record] } as unknown as VolumeSpace, 'trail', 1))!, live = liveRows([], moment, column, moving);
  const store = new Float32Array(16 + block.data.length + live.length);
  store.fill(radiusM / 1000, 0, 16);
  store.set(block.data, 16);
  store.set(live, 16 + block.data.length);
  const prims = new Float32Array(20);
  prims.set([1, 0, 0, 0], 4);
  prims.set([...east, 0], 8);
  new Uint32Array(prims.buffer).set([0, 0, 4, 4 + block.data.length / 4], 12);
  prims.set([...up, count], 16);
  const north = eastNorth(up)[1], local = points.map(atM => { const q = sub(atM, scale(up, radiusM)); return [east, north, up].map(axis => axis.reduce((sum, x, i) => sum + x * q[i]!, 0) / 1000); });
  const found = drawNative([phase, ...airLaws, ...steamModules, probe].join('\n'), [prims, store, Float32Array.from(local.flatMap(p => [...p, 0])), new Float32Array(4 * points.length)], [points.length, 1]);
  return points.map((_, i) => ({ perKm: found[4 * i]!, wayM: 1000 * found[4 * i + 1]! }));
}

it('keeps the first smoke as near to the nozzle at ten moments between two renewals, and passes it from one to the next without a seam', async () => {
  const [old, young] = [await trailMadeAt(steps(40)), await trailMadeAt(steps(41))], firstM: number[] = [], most: number[] = [];
  for (let i = 0; i < 10; i++) {
    const moment = steps(40.05 + i / 10), { from, way } = nozzleAt(moment), points = Array.from({ length: 600 }, (_, m) => add(from, way, m) as Vector3);
    const before = perKmAt(old, moment, points), after = perKmAt(young, moment, points);
    firstM.push(before.findIndex(({ perKm }) => perKm > 1));
    most.push(Math.max(...before.map(({ perKm }) => perKm)));
    for (let m = 0; m < points.length; m++) expect(Math.abs(before[m]!.perKm - after[m]!.perKm), `${m} m behind at ${i}`).toBeLessThan(0.02 * most[i]!);
  }
  console.log(JSON.stringify({ firstM, most: most.map(Math.round) }));
  expect(Math.min(...firstM)).toBeGreaterThan(10);
  expect(Math.max(...firstM), 'one second of flight is some 400 m').toBeLessThan(90);
  expect(Math.min(...most)).toBeGreaterThan(20);
}, 120_000);

it('never says that the way to the trail is longer than it is', async () => {
  const moment = steps(40.5), record = await trailMadeAt(steps(40)), { from, way } = nozzleAt(moment), [side] = eastNorth(way);
  const behind = [100, 1500, 4000].flatMap(back => [30, 60, 120, 400].map(aside => add(add(from, way, back), side, aside) as Vector3)), ways = perKmAt(record, moment, behind);
  for (const [i, { wayM }] of ways.entries()) {
    if (!(wayM > 0)) continue;
    const round = Array.from({ length: 200 }, (_, k): Vector3 => { const z = 1 - (2 * k + 1) / 200, turn = 2.39996 * k, r = Math.sqrt(1 - z * z); return add(behind[i]!, [r * Math.cos(turn), r * Math.sin(turn), z], 0.98 * wayM) as Vector3; });
    expect(Math.max(...perKmAt(record, moment, round).map(({ perKm }) => perKm)), `${wayM} m`).toBe(0);
  }
  expect(ways.filter(({ wayM }) => wayM > 0).length).toBeGreaterThan(5);
  expect(len(way)).toBeCloseTo(1, 6);
}, 120_000);
