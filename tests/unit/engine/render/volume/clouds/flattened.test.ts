import { expect, it } from 'vitest';
import { drawNative } from '../../../../helpers/native';
import { valueOf } from '../../../../names/value';
import { add, cross, dot, len, scale, sub, unit, type Vector3 } from '../../../../../../src/core/math/vec';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../../src/core/physics/frames/coordinates';
import { eastNorth } from '../../../../../../src/core/physics/frames/stand';
import { airLaws } from '../../../../../../src/engine/render/volume/air/laws';
import { joinedBlock } from '../../../../../../src/engine/render/picture/volume-store';
import { cloudBlock, steamModules } from '../../../../../../src/engine/render/volume/clouds/block';
import { liveRows, type Flame } from '../../../../../../src/engine/render/volume/clouds/live';
import { packPuffVolume, type Born } from '../../../../../../src/engine/render/volume/clouds/puffs';
import phase from '../../../../../../src/engine/render/shaders/phase.wgsl?raw';
import type { VolumeSpace } from '../../../../../../src/engine/render/volume/march/layout';
import { alongAxes, levelUp, placedOver, type Figured } from '../../../../../../src/makers/land/planet-sites/land/ground/datum-radius';
import { toBall } from '../../../../../../src/makers/cosmos/strange/radius';
import type { RisingSteam } from '../../../../../../src/makers/land/terrain/site';
import { packSurfaceSteam } from '../../../../../../src/session/worlds/design/steam';
import { seconds, steps } from '../../../../../../src/universe/time/clock';

// source: OURS, a world of the size of the Earth, one part in twenty flatter from pole to pole
const radiusM = 6_371_000, axisM = radiusM / 0.95 ** (1 / 3);
const world = { radiusM, land: { datum: { figure: { kind: 'maclaurin', meanRadiusM: radiusM, axisXM: axisM, axisYM: axisM, axisZM: 0.95 * axisM, lobeSeparationM: 0 } } } } as unknown as Figured;
const ball = toBall(world)!, moment = steps(10), HIGH = 50;
const declared = `
@group(0) @binding(0) var<storage, read> prim_data: array<vec4f>;
@group(0) @binding(1) var<storage, read> volume_store: array<vec4f>;
@group(0) @binding(2) var<storage, read> points: array<vec4f>;
@group(0) @binding(3) var<storage, read> sky_store: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> found: array<vec4f>;`, probe = `
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let at = points[id.x].xyz;
  let region = cloudRegion(0u, at, vec3f(0.0, 1.0, 0.0), 0.0);
  if (!region.present) { found[id.x] = vec4f(0.0); return; }
  found[id.x] = vec4f(vox_read(region.cfg, 0u, region.axes * at + region.offsetKm).depth);
}`;

const contactCases: readonly (readonly [string, Vector3])[] = [['the equator', [1, 0, 0]], ['the pole', [0, 0, 1]]];

it.each(contactCases)('keeps the first steam cell at the ground at %s of a strongly flattened world', (_, direction) => {
  const shape = { radiusM, planet: { flattening: 0.3 } };
  const ball = toBall(shape)!, [east, north] = eastNorth(direction);
  const heightsM = [-5, 1, 15, 35];
  const steam: RisingSteam = { lowM: 0, topM: 20, middle: [0, 0], halfM: 10, finestM: 1,
    lossPerM: (eastM, northM, heightM) => Math.max(Math.abs(eastM), Math.abs(northM)) < 10 && heightM >= 0 && heightM <= 20 ? 1 : 0 };
  const at = (up: Vector3): readonly [number, number, boolean] => [radiusM * dot(up, east), radiusM * dot(up, north), dot(up, direction) > 0];
  const record = packSurfaceSteam(shape, { steam, at, middle: direction }, 1, direction);
  const groundM = radiusM / len(alongAxes(direction, ball));
  const sampleM = heightsM.map(heightM => len(alongAxes(scale(direction, groundM + heightM), ball)) - radiusM);
  const points = Float32Array.from(sampleM.flatMap(z => [0, 0, z / 1000, 0]));
  const frame = childFrame(universeFrame(), { id: 'flat', kind: 'body', unitPc: PC_PER_KM / 1000 });
  const space: VolumeSpace = { cell: [0, 0, 0], frame, volumes: [record] };
  const { block, count } = valueOf(cloudBlock(space, frame.id, 1))!;
  const store = new Float32Array(16 + joinedBlock(block).length), prims = new Float32Array(20);
  store.fill(radiusM / 1000, 0, 16);
  store.set(joinedBlock(block, 4), 16);
  prims.set([1, 0, 0, 0], 4);
  prims.set([...east, 0], 8);
  new Uint32Array(prims.buffer).set([0, 0, 4, 0], 12);
  prims.set([...direction, count], 16);
  const found = drawNative([declared, phase, ...airLaws, ...steamModules, probe].join('\n'), [prims, store, points, store, new Float32Array(points.length)], [heightsM.length, 1]);
  expect([found[0], found[12]]).toEqual([0, 0]);
  expect(found[4]).toBeGreaterThan(0);
  expect(found[8]).toBeGreaterThan(0);
});

it.each([['the equator', 0], ['45 degrees', Math.PI / 4], ['the pole', Math.PI / 2]])('stands smoke and flame over the pad at %s of a flattened world', (_, latitude) => {
  const direction: Vector3 = [Math.cos(latitude), 0, Math.sin(latitude)], padM = placedOver(world, direction, 0), over = levelUp(world, direction), smokeM = add(padM, over, HIGH) as Vector3;
  const born: Born[] = [{ bornS: seconds(moment) - 5, atM: smokeM, drift: [0, 0, 0], grow: 0, wideM: 20, covers: 1e5, longM: 0, until: -768, burnt: 0, windMS: [0, 0, 0] }];
  const record = packPuffVolume({ born, up: direction, cellM: 5, untilS: 20, toBall: ball }, radiusM, direction);
  const middleM = alongAxes(add(record.leastM, record.sizeM, 0.5) as Vector3, ball.map(x => 1 / x) as Vector3);
  expect(len(sub(middleM, smokeM))).toBeLessThan(1);

  // source: air/part.wgsl airSpan and airToBall, where the march of the air takes a true place to be
  const up = unit(alongAxes(direction, ball)), [east] = eastNorth(up), axes = [east, cross(up, east), up] as const;
  const marched = (atM: Vector3) => { const q = sub([0, 1, 2].map(i => ball[i]! * atM[i]!) as Vector3, scale(up, radiusM)); return axes.map(axis => dot(axis, q as Vector3) / 1000) as Vector3; };
  const flame: Flame = { fromM: smokeM, toM: padM, radiusM: 1, wSrUm: [1, 1, 1, 1] }, rows = liveRows([flame], moment, { east, up, radiusM, toBall: ball });
  expect(1000 * len(sub([rows[4]!, rows[5]!, rows[6]!], marched(smokeM)))).toBeLessThan(1);
  expect(Math.abs(1000 * marched(padM)[2])).toBeLessThan(1);

  const frame = childFrame(universeFrame(), { id: 'flat', kind: 'body', unitPc: PC_PER_KM / 1000 }), space: VolumeSpace = { cell: [0, 0, 0], frame, volumes: [record] };
  const { block, count, live: moving } = valueOf(cloudBlock(space, 'flat', 1))!, live = liveRows([], moment, { east, up, radiusM, toBall: ball }, moving), store = new Float32Array(16 + joinedBlock(block).length + live.length), prims = new Float32Array(20);
  store.fill(radiusM / 1000, 0, 16);
  store.set(joinedBlock(block, 4), 16);
  store.set(live, 16 + joinedBlock(block).length);
  prims.set([1, 0, 0, 0], 4);
  prims.set([...east, 0], 8);
  new Uint32Array(prims.buffer).set([0, 0, 4, 4 + joinedBlock(block).length / 4], 12);
  prims.set([...up, count], 16);
  const aside = unit(cross(over, [0.3, 1, 0.2])), places = [smokeM, add(smokeM, over, 45), add(smokeM, over, -45), add(smokeM, aside, 45), add(smokeM, aside, -45)].map(at => marched(at as Vector3));
  const found = drawNative([declared, phase, ...airLaws, ...steamModules, probe].join('\n'), [prims, store, Float32Array.from(places.flatMap(p => [...p, 0])), store, new Float32Array(4 * places.length)], [places.length, 1]);
  expect(found[0]).toBeGreaterThan(0);
  expect(places.slice(1).map((_, i) => found[4 * (i + 1)])).toEqual([0, 0, 0, 0]);
});
