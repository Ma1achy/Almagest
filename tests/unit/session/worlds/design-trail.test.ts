import { expect, it } from 'vitest';
import { add, len, scale, sub, unit, type Vector3 } from '../../../../src/core/math/vec';
import { visibleBands } from '../../../../src/core/physics/matter/substances/paint';
import { succeeded } from '../../../../src/core/result';
import { pointIn } from '../../../../src/engine/render/light/near-lamps';
import phase from '../../../../src/engine/render/shaders/phase.wgsl?raw';
import { airLaws } from '../../../../src/engine/render/volume/air/laws';
import { joinedBlock } from '../../../../src/engine/render/picture/volume-store';
import { cloudBlock, steamModules } from '../../../../src/engine/render/volume/clouds/block';
import { liveRows } from '../../../../src/engine/render/volume/clouds/live';
import type { VolumeBoundRecord, VolumeSpace } from '../../../../src/engine/render/volume/march/layout';
import { fireFrame, turnedFrame } from '../../../../src/engine/simulate/worlds/scene';
import { designNamed } from '../../../../src/session/worlds/design';
import { sceneOfDesign } from '../../../../src/session/worlds/design/scene';
import { designClouds } from '../../../../src/session/worlds/design/clouds';
import { eastNorth } from '../../../../src/core/physics/frames/stand';
import { birthsOf, madeSoon } from '../../../../src/makers/built/made/core';
import { puffAt } from '../../../../src/engine/render/volume/clouds/puffs';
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
@group(0) @binding(3) var<storage, read> sky_store: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> found: array<vec4f>;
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
  const store = new Float32Array(16 + joinedBlock(block).length + live.length);
  store.fill(radiusM / 1000, 0, 16);
  store.set(joinedBlock(block), 16);
  store.set(live, 16 + joinedBlock(block).length);
  const prims = new Float32Array(20);
  prims.set([1, 0, 0, 0], 4);
  prims.set([...east, 0], 8);
  new Uint32Array(prims.buffer).set([0, 0, 4, 4 + joinedBlock(block).length / 4], 12);
  prims.set([...up, count], 16);
  const north = eastNorth(up)[1], local = points.map(atM => { const q = sub(atM, scale(up, radiusM)); return [east, north, up].map(axis => axis.reduce((sum, x, i) => sum + x * q[i]!, 0) / 1000); });
  const found = drawNative([phase, ...airLaws, ...steamModules, probe].join('\n'), [prims, store, Float32Array.from(local.flatMap(p => [...p, 0])), store, new Float32Array(4 * points.length)], [points.length, 1]);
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
  const behind = [100, 1500, 4000].flatMap(back => [30, 60, 120, 250, 400, 700, 1000, 1500].map(aside => add(add(from, way, back), side, aside) as Vector3)), ways = perKmAt(record, moment, behind);
  for (const [i, { wayM }] of ways.entries()) {
    if (!(wayM > 0)) continue;
    const round = Array.from({ length: 200 }, (_, k): Vector3 => { const z = 1 - (2 * k + 1) / 200, turn = 2.39996 * k, r = Math.sqrt(1 - z * z); return add(behind[i]!, [r * Math.cos(turn), r * Math.sin(turn), z], 0.98 * wayM) as Vector3; });
    expect(Math.max(...perKmAt(record, moment, round).map(({ perKm }) => perKm)), `${wayM} m`).toBe(0);
  }
  expect(ways.filter(({ wayM }) => wayM > 0).length).toBeGreaterThan(5);
  expect(len(way)).toBeCloseTo(1, 6);
}, 120_000);

it('spreads the cloud of the pad as far as in the photograph of STS-100', async () => {
  await madeSoon();
  const timeS = 21.5, all = birthsOf('winged-carrier', timeS, -30, timeS), rows = Array.from({ length: all.length / 14 }, (_, n) => [...all.slice(14 * n, 14 * n + 14)]), pad = rows.filter(row => row[0] === rows[0]![0]);
  const three = (row: number[], i: number) => row.slice(i, i + 3) as unknown as Vector3, puffs = pad.flatMap(row => puffAt({ bornS: row[1]!, atM: three(row, 2), drift: three(row, 5), grow: row[8]!, wideM: row[9]!, covers: row[10]!, longM: row[11]!, until: row[12]!, burnt: row[13]!, windMS: [0, 0, 0] }, timeS) ?? []);
  const up = unit(scale(puffs.reduce((sum, { atM }) => add(sum, atM) as Vector3, [0, 0, 0] as Vector3), 1 / puffs.length)), [east, north] = eastNorth(up), along = (v: Vector3, axis: Vector3) => v.reduce((sum, x, i) => sum + x * axis[i]!, 0);
  const width = (axis: Vector3) => Math.max(...puffs.map(({ atM, radiusM: own }) => along(atM, axis) + own)) - Math.min(...puffs.map(({ atM, radiusM: own }) => along(atM, axis) - own)), across = Math.max(width(east), width(north)), high = Math.max(...puffs.map(({ atM, radiusM: own }) => along(atM, up) + own)) - radiusM;
  console.log(JSON.stringify({ across, high, puffs: puffs.length }));
  // source: MEASURED, NASA KSC01pp0824: 740 m across and 190 m high, by a sphere of 18.3 m; held within a fifth and a quarter
  expect(Math.abs(across / 740 - 1)).toBeLessThan(0.2);
  expect(Math.abs(high / 190 - 1)).toBeLessThan(0.25);
});

it('is as wide in the mean as the smoke behind the boosters of STS-121 and STS-100', async () => {
  // source: MEASURED, metres behind the nozzles and across, each the mean over some 90 m: NASA KSC01pp0824 some 21 s after lift-off, and KSC-06pp1467 some 8 s after it, a second later here so that the cloud of the pad lies farther behind
  const seen = [[21.5, [[92, 41], [262, 85], [390, 87], [505, 83], [620, 97], [720, 105], [810, 136], [905, 137], [1000, 149]]], [9, [[60, 28], [93, 40]]]] as const, shares: number[] = [];
  for (const [timeS, rows] of seen) {
    const moment = steps(timeS), record = await trailMadeAt(moment), { ground, from, way } = nozzleAt(moment), fire = sceneOfDesign(design, moment).fires!.find(({ rides }) => rides === 'booster-right')!;
    const other = pointIn(fireFrame(sceneOfDesign(design, moment), fire)!, fire.plumes[0]!.at, ground) as Vector3, middle = scale(add(from, other), 0.5) as Vector3, apart = unit(sub(other, from)), look = unit([way[1] * apart[2] - way[2] * apart[1], way[2] * apart[0] - way[0] * apart[2], way[0] * apart[1] - way[1] * apart[0]]);
    const STEP = 3, sides = Array.from({ length: 101 }, (_, i) => STEP * (i - 50)), deep = Array.from({ length: 21 }, (_, k) => 6 * (k - 10));
    for (const [behindM, acrossM] of rows) {
      let all = 0;
      for (let w = -4; w <= 4; w++) {
        const found = perKmAt(record, moment, sides.flatMap(side => deep.map(depth => add(add(add(middle, way, behindM + 12 * w), apart, side), look, depth) as Vector3)));
        const hidden = sides.filter((_, i) => found.slice(21 * i, 21 * i + 21).reduce((sum, { perKm }) => sum + perKm * 0.006, 0) > 1);
        all += (hidden.length ? Math.max(...hidden) - Math.min(...hidden) + STEP : 0) / 9;
      }
      shares.push(all / acrossM);
    }
  }
  const mean = shares.reduce((sum, x) => sum + x, 0) / shares.length;
  console.log(JSON.stringify({ widths: seen.flatMap(([, rows]) => rows.map(([behindM, acrossM]) => ({ behindM, acrossM }))).map(({ behindM, acrossM }, i) => [behindM, acrossM, Math.round(acrossM * shares[i]!)]), shares: shares.map(x => +x.toFixed(2)), mean }));
  expect(Math.abs(mean - 1)).toBeLessThan(0.1);
  const low = shares.slice(5, 9).reduce((sum, x) => sum + x, 0) / 4;
  expect(Math.abs(low - 1), 'the old smoke of the slow craft').toBeLessThan(0.15);
}, 120_000);
