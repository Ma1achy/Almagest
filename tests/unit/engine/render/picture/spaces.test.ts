import { describe, expect, it } from 'vitest';
import { valueOf } from '../../../names/value';
import { able } from '../../../helpers/native';
import { NONE } from '../../../../../src/universe/common';
import { childFrame, PC_PER_KM } from '../../../../../src/core/physics/frames/coordinates';
import type { Vector3 } from '../../../../../src/core/math/vec';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import type { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import type { FlatFrame } from '../../../../../src/engine/render/frame/hosts';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { createSurfaceHitGrid, LightScene, writeSurfaceHit, type BodyShaderPart } from '../../../../../src/engine/render/picture/contract';
import { defaultViewRows, PRIM_KIND } from '../../../../../src/engine/render/picture/pack';
import { airHost, airPart, type AirSpace } from '../../../../../src/engine/render/volume/air/part';
import { airExtentKm } from '../../../../../src/engine/render/volume/air/record';
import { GalaxyCells } from '../../../../../src/engine/render/volume/galaxies/cells';
import { GALAXY_HOOK, galaxyPart } from '../../../../../src/engine/render/volume/galaxies/part';
import { marchedParts } from '../../../../../src/engine/render/volume/galaxies/matter';
import type { DrawnNebula } from '../../../../../src/engine/render/volume/nebulae/contract';
import { farthest } from '../../../../../src/engine/render/volume/nebulae/reach';
import { nebulaRows } from '../../../../../src/engine/render/volume/nebulae/rows';
import { TreeOnChip } from '../../../../../src/engine/render/volume/tree/chip';
import type { Shell } from '../../../../../src/makers/cosmos/galaxy/physics/remnant/shells';
import { catalogueGalaxyLaws } from '../../../../../src/makers/cosmos/galaxy/laws/catalogue';
import { sceneFrame } from '../../../../../src/universe/time/scene-frames';
import { transport, transportProgram } from '../../../../../src/kinds/land/planet/living/air/transport';
import { oldEarthAir } from '../../../kinds/land/weather/earth-air';
import { openGalaxy } from '../volume/galaxies/run';
import { drawSplit, finish, immediate, type SplitFrame } from './split';

const W = 128, H = 64, FOCAL = 90, KPC_M = 3.0857e19, R = 6.371e6;
const GALAXY_EYE: Vector3 = [0.12, 0.2, -0.3];

async function galaxy() {
  const laws = await catalogueGalaxyLaws({ seed: 1, how: NONE }).of({ address: '10/273/448/247/0', moment: 0n });
  const open = openGalaxy(marchedParts(valueOf(laws).structure)[0]!, 128), cells = new GalaxyCells(open.matter.peaks), chip = new TreeOnChip(open.tree.tree, 0, cells, 'one');
  const nebula: DrawnNebula = { address: 'one', at: [0.12, 0.2, 0.004], radius: 0.06, radiusPc: 90, phase: [0, 0, 0], dustToGas: 0, groupsW: [[0, 0, 0], [1, 2, 3], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]],
    sheet: { shell: { id: 'one', kind: 0, slope: 0.05, field: [0, 0, 1], along: 1 } as Shell } };
  cells.hold({ key: 'one', count: 1, rows: Float64Array.from([...nebula.at, farthest(nebula)]) });
  chip.sync();
  const none = { first: () => undefined, sheet: () => undefined }, { radius } = open.matter;
  return { least: [-radius, -radius, -radius] as Vector3, edge: 2 * radius, blocks: [
    { key: 'matter', revision: 0, data: open.matter.rows }, { key: 'colour', revision: 0, data: open.colour }, { key: 'tree', revision: 0, data: chip.data },
    { key: 'nebulae', revision: 0, data: nebulaRows({ key: 'one', list: [nebula] }, open.colour, 1e-2, none) }] };
}

async function earthAir(cellM = 500, layerM = 250, cloud = 0) {
  const air = oldEarthAir(), cells = { width: 8, layers: 4, data: new Float32Array(64 * 17).fill(cloud, 64, 64 + 256), cellM, layerM, sea: false, ice: false, rain: false };
  air[9] = 4.8e-5;
  const lamp = { id: 'sun', eastNorthUp: [0.3, -0.7, 0.648] as Vector3, radiusRad: air[8]!, fluxWm2Um: [...air.slice(14, 18)], reflected: false };
  return valueOf(valueOf(transport(valueOf(await transportProgram()), air, [lamp], cells, 60, 11)).pack!());
}

type Made = { readonly stars: Awaited<ReturnType<typeof galaxy>>; readonly air: Float32Array };
let kept: Promise<Made> | undefined;
const made = () => kept ??= Promise.all([galaxy(), earthAir()]).then(([stars, air]) => ({ stars, air }));

function picture({ stars, air }: Made, bodies: readonly { readonly eye: Vector3; readonly solid: boolean; readonly toBall?: Vector3 }[]) {
  const channels = valueOf(channelsOf(visibleBands)), scene = new LightScene({ width: W, height: H, focalPx: FOCAL }, visibleBands, channels), flat = new FlatScene();
  const root = sceneFrame(1), rows = [Object.assign(defaultViewRows(scene.view), { 0: GALAXY_EYE[0], 1: GALAXY_EYE[1], 2: GALAXY_EYE[2] })];
  flat.spaces.push({ frame: root, cell: [0, 0, 0] });
  scene.add({ kind: 'custom-volume', address: 'galaxy', emitterId: 0, frame: 0, unitM: KPC_M, hookId: GALAXY_HOOK, least: stars.least, edge: stars.edge, params: [3, 3, 3, 0], more: [0, 0, 0, 0], blocks: stars.blocks });
  bodies.forEach(({ eye, solid, toBall }, i) => {
    const address = 'body' + i, key = flat.volumes.hold({ key: address, revision: 1, data: air });
    const space: AirSpace = { frame: childFrame(root, { id: address, kind: 'body', unitPc: PC_PER_KM / 1000 }), cell: [0, 0, 0],
      airColumns: [{ address, key, radiusM: R, outerKm: airExtentKm(air), east: [1, 0, 0], up: [0, -1, 0], toBall }] };
    flat.spaces.push(space);
    rows.push(Object.assign(defaultViewRows(scene.view), { 0: eye[0], 1: eye[1], 2: eye[2] }));
    const centreM = eye.map(x => -x) as unknown as Vector3;
    if (solid) scene.add({ kind: 'surface', address: address + '>ground', shape: { type: 'sphere', centreM, radiusM: R }, emittedWm2Sr: [0.4, 0.3, 0.2], reflectedWm2Sr: [0, 0, 0], transmission: [0, 0, 0] });
  });
  valueOf(airHost().giveLight!({ scene: flat } as FlatFrame, scene, channels));
  const floats = Float32Array.from(rows.flatMap(row => [...row])), view = { rows: { floats, count: rows.length, stride: 24 }, eye: (i: number) => [...rows[i]!.slice(0, 3)] } as unknown as FlatView;
  return { scene, view };
}

const lamp = (scene: LightScene, address: string, at: Vector3, watts: number) =>
  scene.add({ kind: 'point', address, centreM: at, radiusM: 0, irradianceWm2: [1, 1, 1].map(x => x * watts / (4 * Math.PI * at.reduce((sum, m) => sum + m * m, 0))) as Vector3 });

function apart(a: Float32Array, b: Float32Array, drawn: (x: number, y: number) => boolean = () => true, before?: Float32Array) {
  const most = [0, 0], peak = [0, 1, 2].map(c => Math.max(...Array.from({ length: W * H }, (_, i) => b[12 * i + c]!)));
  for (let i = 0; i < W * H; i++) if (drawn(i % W, Math.floor(i / W))) for (let c = 0; c < 3; c++) {
    const light = Math.abs(b[12 * i + c]!);
    // source: the share of a point is kept as its root in ten bits, so half a step of it is the root of the share in 1023 parts of the light before the air (radiance.wgsl)
    const dimmed = before && light ? Math.max(1, Math.sqrt(before[12 * i + c]! / light)) : 1;
    most[0] = Math.max(most[0]!, Math.abs(a[12 * i + c]! - b[12 * i + c]!) / (dimmed * light + 1e-4 * peak[c]!));
    most[1] = Math.max(most[1]!, Math.abs(a[12 * i + 4 + c]! - b[12 * i + 4 + c]!));
  }
  return { light: most[0]!, through: most[1]! };
}

const SPACE: Vector3 = [0, 0, -3 * R];
const views: Readonly<Record<string, readonly { readonly eye: Vector3; readonly solid: boolean }[]>> = {
  'from space': [{ eye: SPACE, solid: true }],
  'from the ground': [{ eye: [0, -(R + 60), 0], solid: true }],
  'behind a nearer world': [{ eye: [0.9 * R, 0, -3 * R], solid: true }, { eye: [-1.4 * R, 0, -9 * R], solid: true }],
};

function lit(made: Made, name: string) {
  const { scene, view } = picture(made, views[name]!), near = name === 'from the ground';
  if (!near) lamp(scene, 'before', [0.02 * R, 0.01 * R, 0.5 * R], 1e15);
  lamp(scene, 'within', near ? [500, -900, 6000] : [-0.9324 * R, -0.1628 * R, 2.664 * R], near ? 1e8 : 1e15);
  lamp(scene, 'behind', [2.2 * R, -1.6 * R, 5 * R], 1e16);
  scene.add({ kind: 'volume', address: 'smoke', shape: { type: 'sphere', centreM: near ? [-800, -500, 5000] : [-0.5 * R, -0.9 * R, 2.4 * R], radiusM: near ? 900 : 0.3 * R },
    emissionWm3Sr: near ? [1e-5, 2e-5, 3e-5] : [1e-8, 2e-8, 3e-8], extinctionPerM: near ? [2e-4, 2e-4, 2e-4] : [1e-7, 1e-7, 1e-7], scatteringWm3Sr: [0, 0, 0] });
  return { scene, view };
}

it.runIf(able).each(Object.entries(views))('gives the split march the light of the single march, %s', async (name, bodies) => {
  const { scene, view } = lit(await made(), name);
  const seen = (frame: SplitFrame) => finish(scene, drawSplit(scene, view, frame), 1, false, view);
  const single = seen({ deep: [galaxyPart, airPart], body: [], runs: 0 });
  const split = seen({ deep: [galaxyPart], body: [airPart], runs: bodies.length });
  const without = seen({ deep: [galaxyPart], body: [], runs: 0 });
  expect(apart(without, single).light).toBeGreaterThan(0.1);
  const { light, through } = apart(split, single, undefined, without);
  const plain = apart(split, single).light;
  let seenApart = 0;
  for (let i = 0; i < W * H; i++) {
    const total = (from: Float32Array) => from[12 * i]! + from[12 * i + 1]! + from[12 * i + 2]!, whole = total(single);
    if (whole > 0) seenApart = Math.max(seenApart, Math.abs(total(split) - whole) / whole);
  }
  console.log(name, 'of its rounding', light, 'of each band of the pixel', plain, 'of the whole pixel', seenApart);
  expect(light).toBeLessThan(1e-3);
  expect(seenApart).toBeLessThan(1e-3);
  expect(through).toBeLessThan(1e-6);
}, 600000);

it.runIf(able)('marches a body whose entry found no room in the lists of its tiles', async () => {
  const { scene, view } = lit(await made(), 'from the ground'), frame = { deep: [galaxyPart], body: [airPart], runs: 1 };
  const whole = drawSplit(scene, view, frame), crowded = drawSplit(scene, view, { ...frame, lose: PRIM_KIND.customVolume });
  const without = drawSplit(scene, view, { ...frame, body: [], runs: 0 });
  expect(apart(without, whole).through).toBeGreaterThan(0.01);
  expect(apart(crowded, whole).through).toBeLessThan(1e-6);
}, 600000);

it.runIf(able)('marches a body the same in several batches of tiles that share one buffer', async () => {
  const { scene, view } = lit(await made(), 'from the ground'), frame = { deep: [galaxyPart], body: [airPart], runs: 1 };
  const whole = drawSplit(scene, view, frame);
  expect(apart(drawSplit(scene, view, { ...frame, batches: [{ first: 1, count: 1 }, { first: 0, count: 1 }] }), whole)).toEqual({ light: 0, through: 0 });
}, 600000);

it.runIf(able)('breaks when the outer march does not skip what a body has marched', async () => {
  const { scene, view } = lit(await made(), 'from space');
  const frame = { deep: [galaxyPart], body: [airPart], runs: 1 };
  const right = finish(scene, drawSplit(scene, view, frame), 1, false, view), wrong = finish(scene, drawSplit(scene, view, { ...frame, edit: code => code.replace('<= laidM) { pic_slot', '< 0.0) { pic_slot') }), 1, false, view);
  expect(apart(wrong, right).light).toBeGreaterThan(0.01);
}, 600000);

it.runIf(able)('leaves the seeded galaxy alone and stops at the bed inside the body march', async () => {
  const data = await made();
  const sky = picture(data, []);
  const deep = [galaxyPart];
  const stars = finish(sky.scene, drawSplit(sky.scene, sky.view, { deep, body: [], runs: 0, edit: immediate }), 1, false, sky.view);
  expect(stars.some((x, i) => i % 12 === 0 && x > 0)).toBe(true);
  let sparse: Float32Array | undefined;
  for (let phase = 0; phase < 16; phase++) {
    sparse = drawSplit(sky.scene, sky.view, { deep, body: [], runs: 0, stride: 4, phase, sparse, edit: code => code.replaceAll(/pic_ray_px = max[^;]*;/g, '') });
  }
  // source: compose.wgsl pic_nested_rank and pic_ray_px, the first ray of each four by four pixels takes the mean of the light over two pixels
  const seen = finish(sky.scene, sparse!, 1, true, sky.view), first = (x: number, y: number) => x % 4 === 0 && y % 4 === 0;
  expect(apart(seen, stars, (x, y) => !first(x, y))).toEqual({ light: 0, through: 0 });
  const firsts = (picture: Float32Array) => picture.reduce((sum, light, i) => sum + (i % 12 === 0 && first(i / 12 % W, Math.floor(i / 12 / W)) ? light : 0), 0);
  expect(firsts(seen) / firsts(stars)).toBeCloseTo(1, 1);

  const { scene, view } = picture(data, [{ eye: [0, -(R + 60), 0], solid: false }]);
  const grid = createSurfaceHitGrid(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    writeSurfaceHit(grid, x, y, { distanceM: 30, emittedWm2Sr: [1, 1, 1], reflectedWm2Sr: [0, 0, 0], transmission: [0, 0, 0] });
  }
  scene.surfaceHits = grid;
  const frame = { deep, body: [airPart], runs: 1 };
  const before = finish(scene, drawSplit(scene, view, { ...frame, edit: immediate }), 1, false, view);
  const walked = drawSplit(scene, view, frame);
  expect(walked[4]).toBeGreaterThan(0);
  expect(walked[4]).toBeLessThan(1);
  expect(apart(finish(scene, walked, 1, true, view), before).light).toBeLessThan(1e-6);
}, 600000);

it.runIf(able)('brings every ray through the air to its end, near a world and far from it', async () => {
  const data = { ...await made(), air: await earthAir(60_000, 1_000, 1e-6) }, frame = { deep: [], body: [airPart], runs: 1, reading: 2 };
  const steps = (eye: Vector3, edit?: (code: string) => string) => {
    const { scene, view } = picture(data, [{ eye, solid: false }]);
    const words = new Uint32Array(drawSplit(scene, view, { ...frame, edit }).buffer);
    return { most: Math.max(...words.filter((_, i) => i % 12 === 7).map(word => word & 0xffff)), cut: words.filter((word, i) => i % 12 === 11 && word & 256).length };
  };
  const still = (code: string) => code.replace(/bd\.y = ray_step\([^\n]*\n/, '\n').replaceAll('t += ray_step(t, ds, 0.0)', 't += ds');
  const stuck = steps([0, 0, -3 * R], code => still(code).replace(/RAY_PLAIN_STEPS: f32 = [\d.]+/, 'RAY_PLAIN_STEPS: f32 = 1e9'));
  expect(stuck.most, 'the ceiling ends the ray').toBe(1024);
  expect(stuck.cut, 'and says so').toBeGreaterThan(0);
  expect(steps([0, 0, -3 * R], still).most, 'without the least step a ray stands on the lowest cell until its steps double').toBeGreaterThan(800);
  const crowded = steps([0, 0, -3 * R], code => still(code).replace('ray_worked = ', 'ray_worked = 1000u + '));
  expect(crowded.most, 'what the list took is not there for the air').toBeLessThanOrEqual(24);
  expect(crowded.most).toBeGreaterThan(0);
  for (const far of [1.02, 1.3, 3, 8]) {
    const { most, cut } = steps([0, 0, -far * R]);
    expect(most, far + ' radii').toBeLessThan(256);
    expect(cut).toBe(0);
  }
}, 600000);

// source: a world of the Earth's mass and size that turns once in 3.5 hours, solved by cosmos/strange/shape.ts
const WIDE_M = 6.8417e6, LOW_M = 5.5244e6;
it.runIf(able)('draws over the equator and the pole of a flattened world the air of a round one', async () => {
  const stuff = await made(), frame: SplitFrame = { deep: [galaxyPart], body: [airPart], runs: 1 };
  const light = (eye: Vector3, toBall?: Vector3, parts = frame) => {
    const { scene, view } = picture(stuff, [{ eye, solid: false, toBall }]);
    const seen = finish(scene, drawSplit(scene, view, parts), 1, false, view);
    return Array.from({ length: 3 }, (_, k) => seen[12 * ((H / 4) * (k + 1) * W + W / 2) + 1]!);
  };
  const round = light([0, -(R + 60), 0]), over = (axisM: number, acrossM: number): number[] => light([0, -(axisM + 60), 0], [R / acrossM, R / axisM, R / WIDE_M]);
  expect(Math.min(...round)).toBeGreaterThan(0);
  for (const there of [over(WIDE_M, LOW_M), over(LOW_M, WIDE_M)]) for (const [i, value] of there.entries()) expect(Math.abs(value / round[i]! - 1)).toBeLessThan(0.3);
  const high: Vector3 = [0, -(WIDE_M + 60), 0], airless = light(high, undefined, { ...frame, body: [], runs: 0 });
  for (const [i, value] of light(high).entries()) expect(Math.abs(value - airless[i]!)).toBeLessThan(0.01 * Math.max(...round));
}, 600000);

// what the dust between the planets is to a ray that ends on a world: it lies from the eye to the ground and gives next to no light
const haze = (end: string): BodyShaderPart => ({ id: 'haze', space: 'body', hookId: 8, spanFn: 'haze_span', goFn: 'haze_go', beginFn: 'haze_begin', readingFn: 'haze_reading', modules: [`
fn haze_begin() {}
fn haze_reading(reading: u32) -> u32 { return 0u; }
fn haze_span(slot: u32, primOff: u32, frameRay: vec3f, eyeF: vec3f, opaqueM: f32, seed: f32) -> vec2f { return vec2f(1.0, ${end}); }
fn haze_go(slot: u32, primOff: u32, toM: f32, last: bool) -> VolumePart { return VolumePart(vec3f(0.0), vec3f(1.0), 1u); }`] });

describe.runIf(able).each([['a ground of pixels', true], ['a ball', false]] as const)('matter that reaches from the eye to %s', (_, pixels) => {
  it.each([['to the ground itself', 'min(opaqueM, 1e13)'], ['a rounding before it', 'min(opaqueM * 0.9999999, 1e13)'], ['through it', '1e13']])('takes no light from the air of the world when it joins, %s', async (_, end) => {
    const bodies = [{ eye: SPACE, solid: !pixels }], drawn = (joins: boolean) => {
      const { scene, view } = picture({ ...stuff, air: stuff.air }, [...bodies, ...joins ? [{ eye: SPACE, solid: false }] : []]);
      if (pixels) scene.surfaceHits = ground();
      if (joins) {
        const own = scene.customVolumes.findIndex(({ hookId, frame }) => hookId === airPart.hookId && frame === 2);
        scene.customVolumes.splice(own, 1);
        scene.add({ kind: 'custom-volume', address: 'dust', emitterId: 0, frame: 2, unitM: 1, hookId: 8, least: [-1e13, -1e13, -1e13], edge: 2e13, params: [0, 0, 0, 0], blocks: [] });
      }
      return finish(scene, drawSplit(scene, view, { deep: [galaxyPart], body: joins ? [airPart, haze(end)] : [airPart], runs: joins ? 2 : 1 }), 1, pixels, view);
    };
    const stuff = await made(), before = drawn(false), after = drawn(true), { light, through } = apart(after, before);
    expect(Math.max(...Array.from({ length: W * H }, (_, i) => hitsGround(i) ? before[12 * i + 2]! : 0)), 'the world has an air').toBeGreaterThan(0);
    expect(light).toBeLessThan(1e-3);
    expect(through).toBeLessThan(1e-3);
  }, 600000);
});

function hitsGround(i: number): number {
  const way = [i % W + 0.5 - W / 2, Math.floor(i / W) + 0.5 - H / 2, FOCAL], long = Math.hypot(...way), along = 3 * R * FOCAL / long, past = 9 * R * R - along * along;
  return past < R * R ? along - Math.sqrt(R * R - past) : 0;
}
function ground() {
  const grid = createSurfaceHitGrid(W, H);
  for (let i = 0; i < W * H; i++) if (hitsGround(i)) writeSurfaceHit(grid, i % W, Math.floor(i / W), { distanceM: hitsGround(i), emittedWm2Sr: [0.4, 0.3, 0.2], reflectedWm2Sr: [0, 0, 0], transmission: [0, 0, 0] });
  return grid;
}

it.runIf(able).each([['a ground of pixels', true], ['a ball', false]] as const)('takes no step through the air of a world that lies behind %s', async (_, pixels) => {
  const stuff = await made(), steps = (eyes: readonly Vector3[]) => {
    const { scene, view } = picture(stuff, eyes.map((eye, i) => ({ eye, solid: !pixels && i === 0 })));
    if (pixels) scene.surfaceHits = ground();
    return new Uint32Array(drawSplit(scene, view, { deep: [], body: [airPart], runs: eyes.length, reading: 2 }).buffer).filter((_, i) => i % 12 === 7).map(word => word & 0xffff);
  };
  const behind: Vector3 = [0, 0, -9 * R], one = steps([SPACE]), two = steps([SPACE, behind]), alone = steps([behind]);
  const overGround = [...one.keys()].filter(hitsGround), sum = (all: Uint32Array) => overGround.reduce((total, i) => total + all[i]!, 0);
  if (!pixels) expect(alone.reduce((a, b) => a + b, 0), 'the other world has an air').toBeGreaterThan(0);
  expect(sum(one)).toBeGreaterThan(0);
  expect(sum(two)).toBe(sum(one));
}, 600000);
