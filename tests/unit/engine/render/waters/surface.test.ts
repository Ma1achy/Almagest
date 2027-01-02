import froth from '../../../../../src/engine/render/waters/foam/froth.wgsl?raw';
import harmonic from '../../../../../src/engine/render/clear/harmonic.wgsl?raw';
import glitter from '../../../../../src/engine/render/clear/glitter.wgsl?raw';
import attenuation from '../../../../../src/engine/render/clear/attenuation.wgsl?raw';
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { CELLS, direction, nodeAt } from '../../../../../src/core/math/geometry/cube';
import { scale, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { fresnel } from '../../../../../src/core/physics/light/fresnel.twin';
import { failed, succeeded } from '../../../../../src/core/result';
import type { Spot } from '../../../../../src/universe/address/faces';
import { FlatScene, WATER_VERTEX_WORDS, waterRows } from '../../../../../src/engine/render/debug-picture/scene';
import { GROUND_SIDE } from '../../../../../src/engine/render/debug-picture/surface/sphere';
import { resolveWgslModule } from '../../../../../src/engine/render/gpu/wgsl-modules';
import type { GroundSamples } from '../../../../../src/engine/render/matter/gives';
import { layWater } from '../../../../../src/engine/render/waters/lay';
import { nameWater, packWater } from '../../../../../src/engine/render/waters/pack';
import { tileWaves } from '../../../../../src/engine/render/waters/record';
import { waterTile } from '../../../../../src/engine/render/waters/tile';
import { openWaters } from '../../../../../src/makers/land/waters/face';
import { waterLightAt } from '../../../../../src/makers/land/waters/light/incident';
import beckmann from '../../../../../src/core/physics/light/within/beckmann.wgsl?raw';
import erf from '../../../../../src/core/math/integration/erf.wgsl?raw';
import fresnelWgsl from '../../../../../src/core/physics/light/fresnel.wgsl?raw';
import mirror from '../../../../../src/engine/render/waters/surface/mirror.wgsl?raw';
import numbers from '../../../../../src/core/math/numbers.wgsl?raw';
import surface from '../../../../../src/engine/render/waters/surface/shade.wgsl?raw';
import { valueOf } from '../../../names/value';

const radiusM = 6_000_000;
const at = direction(0, nodeAt(8, 128 * CELLS), nodeAt(8, 128 * CELLS));
const sunUp: Vector3 = unit([at[0] + 0.7, at[1] + 0.5, at[2] + 0.3]);

function page(bedM: number): GroundSamples {
  const pointsM: Vector3[] = [];
  for (let y = 0; y <= GROUND_SIDE; y++) for (let x = 0; x <= GROUND_SIDE; x++) {
    pointsM.push(scale(direction(0, nodeAt(8, (128 + x / GROUND_SIDE) * CELLS), nodeAt(8, (128 + y / GROUND_SIDE) * CELLS)), radiusM + bedM));
  }
  return { tile: { face: 0, level: 8, i: 128, j: 128 }, radiusM, pointsM, names: [], shares: new Float32Array() };
}

// The record of one corner as the picture draws it, from the world's own waters.
function record(windMS: number, bedM: number) {
  const face = valueOf(openWaters({
    seed: 23, radiusM, gravityMS2: 9.8, ageGyr: 4.5, dayS: 86400, tiltRad: 0, waterShare: 0.7,
    warmthK: 288, pressurePa: 101325, airMolarMassKgMol: 0.029, bedHeightM: () => bedM,
    climateAt: () => ({ warmthK: 288, windEastMS: windMS, windNorthMS: 0, rainMYr: 1, currentWarmingK: 0, inlandShare: 0 }),
  }));
  const incident = () => succeeded({ directNmgy: [100, 100, 100] as Vector3, sun: sunUp, angularRadiusRad: 0.00465, shadow: 0, skyNmgy: [20, 25, 35] as Vector3 });
  const water = { at: (spot: Spot) => {
    const got = face.at({ dir: spot.direction, footprintM: spot.cellM }, 0n);
    return got.ok ? succeeded(got.value) : failed({ kind: 'outside-law', law: 'waters', says: got.error.kind } as const);
  } };
  const ground = page(bedM), tile = valueOf(waterTile(ground, water, (spot, reading) => waterLightAt({ incident }, spot, reading)));
  const waves = tileWaves(ground, tile), packed = packWater(tile, waves), faces = packed.order.length / 3;
  nameWater(packed, 0, 0);
  const first = WATER_VERTEX_WORDS * packed.order[0]!, words = [...packed.floats.slice(first + 8, first + WATER_VERTEX_WORDS)];
  expect(faces).toBeGreaterThan(0);
  // As the eye sees it from so far that every wave is in the spread: level water, and the slopes of all its waves.
  const level = [...unit(tile.pointsM[0]!), words[3]!, words[4]!, words[5]!, words[6]!, waves[0]!.slopeVariance, ...words.slice(8)];
  return { water, words: level, corner: words, packed, faces, tile, waves, ground };
}

const sources = {
  'core/physics/light/within/beckmann.wgsl': beckmann,
  'engine/render/waters/foam/froth.wgsl': froth,
  'engine/render/clear/harmonic.wgsl': harmonic,
  'engine/render/clear/glitter.wgsl': glitter,
  'engine/render/clear/attenuation.wgsl': attenuation, 'core/math/numbers.wgsl': numbers, 'core/math/integration/erf.wgsl': erf, 'core/physics/light/fresnel.wgsl': fresnelWgsl, 'engine/render/waters/surface/mirror.wgsl': mirror, 'engine/render/waters/surface/shade.wgsl': surface };
const LOOKS = 8;
// Looks from 8 deg to 80 deg above the water, toward and across the sun; under water, up from below at the same slopes.
function shade(words: readonly number[], under: boolean) {
  const up = unit(at), east = unit([-up[1], up[0], 0]);
  const north: Vector3 = [up[1] * east[2] - up[2] * east[1], up[2] * east[0] - up[0] * east[2], up[0] * east[1] - up[1] * east[0]];
  const eyes = new Float32Array(4 * LOOKS);
  for (let i = 0; i < LOOKS; i++) {
    const elevation = (8 + 72 * (i >> 1) / 3) * Math.PI / 180, bearing = i % 2 ? Math.PI / 2 : Math.PI;
    const v = [0, 1, 2].map(k => Math.sin(elevation) * up[k]! * (under ? -1 : 1) + Math.cos(elevation) * (Math.cos(bearing) * east[k]! + Math.sin(bearing) * north[k]!));
    eyes.set([...v, 3], 4 * i);
  }
  const code = `${resolveWgslModule('engine/render/waters/surface/shade.wgsl', sources)}
@group(0) @binding(0) var<storage, read> given: array<vec4f, 12>;
@group(0) @binding(1) var<storage, read> eyes: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> answer: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let w = WaterAt(vec3f(${up.join(', ')}), given[0].w, given[0].xyz, given[1].w, given[1].xyz, given[4].w, given[2].xyz, given[2].w, given[3].xyz, given[3].w, water_loss(given[4], given[9], given[10], given[11]), given[5].w, given[5].xyz, 0.0, 1.0, 1.0);
  let eye = eyes[id.x];
  var seen: WaterSeen;
  if (dot(eye.xyz, w.up) >= 0.0) { seen = water_above(w, eye.xyz); } else { seen = water_under(w, eye.xyz, eye.w); }
  answer[2u * id.x] = vec4f(seen.light, 1.0);
  answer[2u * id.x + 1u] = vec4f(seen.lets, 1.0);
}`;
  const out = new Float32Array(8 * LOOKS);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [LOOKS, 1, 1], { 0: { 0: new Float32Array(words), 1: eyes, 2: out } });
  return Array.from({ length: LOOKS }, (_, i) => ({ light: [...out.slice(8 * i, 8 * i + 3)], lets: [...out.slice(8 * i + 4, 8 * i + 7)], eye: [...eyes.slice(4 * i, 4 * i + 3)] }));
}

const open = record(10, -100), surf = record(14, -0.6), still = record(1, -4);
// The broken water of a fall, as a record: the waters do not give falls yet, so only its foam is set.
const fall = { ...still, words: still.words.map((x, i) => i === 11 ? 0.85 : i === 15 ? 0.8 : x) };
const brightness = (c: number[]) => 0.212639 * c[0]! + 0.715169 * c[1]! + 0.072192 * c[2]!;
const mean = (of: ReturnType<typeof shade>) => of.reduce((s, x) => s + brightness(x.light), 0) / of.length;

it('holds what the corners of each water are', () => {
  const read = (w: readonly number[]) => ({ depthM: w[3]!, spread: w[7]!, foam: w[11]!, fresh: w[15]! });
  const all = { open: read(open.words), surf: read(surf.words), still: read(still.words) };
  console.log('records', JSON.stringify(all));
  expect(all.open.depthM).toBeGreaterThan(50);
  expect(all.surf.depthM).toBeLessThan(3);
  expect(all.open.spread).toBeGreaterThan(all.still.spread);
  expect(all.surf.foam).toBeGreaterThan(all.still.foam);
  expect(WATER_VERTEX_WORDS).toBe(8 + open.corner.length);
});

it.each([['open sea', open], ['surf', surf], ['still water', still], ['broken water', fall]] as const)(
  '%s: finite, nothing made from nothing, and the bed comes through only in shallows', (name, made) => {
    const seen = shade(made.words, false);
    for (const { light, lets } of seen) for (let c = 0; c < 3; c++) {
      expect(Number.isFinite(light[c]!)).toBe(true);
      expect(light[c]!).toBeGreaterThanOrEqual(0);
      expect(lets[c]!).toBeGreaterThanOrEqual(0);
      expect(lets[c]!).toBeLessThanOrEqual(1);
    }
    console.log(name, 'brightness', mean(seen).toFixed(3), 'bed through', brightness(seen[6]!.lets).toFixed(3));
  });

it('lets the bed of a shallow through, its red least, and none of the open sea\'s', () => {
  const down = (made: typeof open) => shade(made.words, false)[7]!.lets;
  expect(Math.max(...down(open))).toBeLessThan(0.02);
  const shallow = down(still);
  expect(shallow[2]!).toBeGreaterThan(shallow[0]!);
  expect(brightness(shallow)).toBeGreaterThan(0.2);
});

it('is the old sea\'s froth and floe where they cover the water whole', () => {
  // source: cloud/ocean-2 render.rs froth and floe, at this record, the lace's lumps off
  const words = open.words, n = words.slice(0, 3), sun = words.slice(4, 7), beam = words.slice(8, 11), sky = words.slice(12, 15), up = unit(at);
  const d = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  const oldFroth = [0, 1, 2].map(c => (beam[c]! * Math.max(Math.max(d(n, sun), 0) * 0.7 + 0.3 * Math.max(sun.length && d(up, sun), 0), 0.15) + sky[c]!) * Math.min(Math.max(0.32 + 0.26 * 0.8 + 0.10, 0.08), 0.85) / Math.PI);
  // source: the snow of the old sea, 0.86, 0.87, 0.885 of red, green and blue, in the bands of the cones (colour.test.ts holds them to the law)
  const oldFloe = [0.86648, 0.86856, 0.88332].map((al, c) => al / Math.PI * (beam[c]! * Math.max(d(n, sun), 0) + sky[c]! * (0.5 + 0.5 * d(n, up)) + 0.3 * al * sky[c]! * (1 - d(n, up))));
  for (const [set, old] of [[{ 11: 1, 15: 0.8 }, oldFroth], [{ 23: 1 }, oldFloe]] as const) {
    const whole = words.map((x, i) => (set as Record<number, number>)[i] ?? x);
    const worst = Math.max(...shade(whole, false).flatMap(s => s.light.map((x, c) => Math.abs(x - old[c]!) / old[c]!)));
    console.log('old and new cover differ by', worst.toExponential(1));
    expect(worst).toBeLessThan(1e-4);
  }
});

it('from below shows the old sea\'s bright circle: sky inside it, the water mirrored whole outside', () => {
  const calm = still.words.map((x, i) => i === 7 ? 1e-6 : i === 11 ? 0 : i === 8 || i === 9 || i === 10 ? 0 : i === 0 ? unit(at)[0]! : i === 1 ? unit(at)[1]! : i === 2 ? unit(at)[2]! : x);
  const ior = calm[19]!, sky = calm.slice(12, 15), deep = calm.slice(20, 23), extinction = calm.slice(16, 19);
  // The old sea lost light at one rate in each band, so this water does too.
  const [r, g, b] = extinction as [number, number, number];
  calm.splice(36, 12, 0, 0, 0, r, r, g, b, g, 0, 0, 0, b);
  const seen = shade(calm, true);
  let worst = 0, mirrored = 0, open_ = 0;
  for (const { light, eye } of seen) {
    const up = unit(at), c = Math.abs(eye[0]! * up[0] + eye[1]! * up[1] + eye[2]! * up[2]), back = fresnel(c, 1 / ior);
    // source: cloud/alien-seas-2 dive/trace.rs through kinds/land/planet/living/sea/water.wgsl deep_out: (1 - back) n^2 sky / pi, the rest the water's own
    for (let k = 0; k < 3; k++) {
      const inside = deep[k]! * 0.94 * sky[k]! / Math.PI, window = back < 1 ? (1 - back) * ior * ior * sky[k]! / Math.PI : 0;
      const old = (back * inside + window) * Math.exp(-extinction[k]! * 3) + inside * (1 - Math.exp(-extinction[k]! * 3));
      worst = Math.max(worst, Math.abs(light[k]! - old) / Math.max(old, 1e-3));
    }
    if (back >= 1) mirrored++; else open_++;
  }
  console.log('under: old and new differ by', worst.toExponential(1), 'mirrored', mirrored, 'window', open_);
  expect(mirrored).toBeGreaterThan(0);
  expect(open_).toBeGreaterThan(0);
  expect(worst).toBeLessThan(1e-3);
});

it('carries its corners from the worker to the page unchanged', () => {
  const made = new FlatScene(), page_ = new FlatScene();
  layWater(made, [{ key: 'one', frame: 0, water: open.packed }]);
  const transfer: ArrayBuffer[] = [];
  page_.apply(structuredClone({ spaces: made.spaces, edits: made.take(transfer) }, { transfer }));
  expect(page_.water.count).toBeGreaterThanOrEqual(3 * open.faces);
  expect(page_.water.count % 3).toBe(0);
  expect([...page_.water.floats.slice(8, WATER_VERTEX_WORDS)]).toEqual([...open.packed.floats.slice(WATER_VERTEX_WORDS * open.packed.order[0]! + 8, WATER_VERTEX_WORDS * (open.packed.order[0]! + 1))]);
  const { rows } = open.waves[0]!;
  expect([...page_.waves.floats.slice(0, 4 * rows.length)].map(x => x + 0)).toEqual(rows.flat().map(x => Math.fround(x) + 0));
});

it('tells the waves of a corner the same for every tile that meets there', () => {
  const { tile, ground, waves } = open, reversed = { ...tile, corners: [...tile.corners].reverse(), groundM: [...tile.groundM].reverse() };
  expect(waves[0]!.rows).not.toEqual(waves[1]!.rows);
  expect(tileWaves(ground, reversed).reverse().map(({ rows }) => rows)).toEqual(waves.map(({ rows }) => rows));
});

it('tells the whole slope of the sea to a pixel that draws none of it', () => {
  for (const { waves, tile } of [open, still]) expect(waves[0]!.slopeVariance / tile.corners[0]!.reading.wave.totalSlopeVariance).toBeCloseTo(1, 1);
});

it('sends a tile once while it stands, whatever comes and goes beside it', () => {
  const scene = new FlatScene(), one = open.packed, other = packWater(still.tile, still.waves), third = packWater(open.tile, open.waves);
  const lay = (...tiles: [string, typeof one][]) => { scene.clear(); layWater(scene, tiles.map(([key, water]) => ({ key, frame: 0, water }))); scene.take([]); return scene.water.version; };
  const rows = () => [...scene.water.words.subarray(0, scene.water.count * scene.water.stride)];
  lay(['a', one], ['b', other], ['c', third]);
  const whole = rows(), all = lay(['a', one], ['b', other], ['c', third]);
  expect(lay(['c', third], ['a', one], ['b', other])).toBe(all);
  const without = lay(['a', one], ['c', third]);
  expect(rows().slice(0, one.order.length * WATER_VERTEX_WORDS)).toEqual(whole.slice(0, one.order.length * WATER_VERTEX_WORDS));
  expect(without - all, 'only the place of the one that left is written').toBeLessThanOrEqual(2 * other.order.length);
  for (let at = 0; at < scene.water.count; at++) expect(scene.water.floats[at * WATER_VERTEX_WORDS + waterRows.float('boundary') + 2]).toBeGreaterThan(0);
  lay(['a', one], ['b', other], ['c', third]);
  expect(rows()).toEqual(whole);
});

it('lays no water in a quarter that finer tiles hide', () => {
  const whole = packWater(open.tile, open.waves), part = packWater(open.tile, open.waves, 0, 0b0010);
  expect(part.order.length / whole.order.length).toBe(.75);
});
