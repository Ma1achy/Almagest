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
import { FlatScene, WATER_VERTEX_WORDS } from '../../../../../src/engine/render/debug-picture/scene';
import { GROUND_SIDE } from '../../../../../src/engine/render/debug-picture/surface/sphere';
import { resolveWgslModule } from '../../../../../src/engine/render/gpu/wgsl-modules';
import type { GroundSamples } from '../../../../../src/engine/render/matter/gives';
import { cornerWaves, pageWaves, waterFaces, wavesOn } from '../../../../../src/engine/render/waters/record';
import { waterTile } from '../../../../../src/engine/render/waters/tile';
import { openWaters } from '../../../../../src/makers/land/waters/face';
import { waterLightAt } from '../../../../../src/makers/land/waters/light/incident';
import beckmann from '../../../../../src/core/physics/light/within/beckmann.wgsl?raw';
import erf from '../../../../../src/core/math/integration/erf.wgsl?raw';
import fresnelWgsl from '../../../../../src/core/physics/light/fresnel.wgsl?raw';
import mirror from '../../../../../src/engine/render/waters/surface/mirror.wgsl?raw';
import numbers from '../../../../../src/core/math/numbers.wgsl?raw';
import surface from '../../../../../src/engine/render/waters/surface/shade.wgsl?raw';
import wavesWgsl from '../../../../../src/engine/render/waters/surface/waves.wgsl?raw';
import { eastNorthAt } from '../../../../../src/makers/land/waters/compass';
import { evaluate3DLatticeModes, latticeSizeM } from '../../../../../src/makers/land/waters/sea/wave-modes';
import { steps } from '../../../../../src/universe/time/clock';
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
  const tile = valueOf(waterTile(page(bedM), water, (spot, reading) => waterLightAt({ incident }, spot, reading)));
  const waves = valueOf(pageWaves(water, 0n, tile));
  let words: readonly number[] = [], faces = 0;
  waterFaces(tile, tile.pointsM, waves, 0, 0, a => { faces++; words = words.length ? words : a.words; });
  expect(faces).toBeGreaterThan(0);
  // As the eye sees it from so far that every wave is in the spread: level water, and the slopes of all its waves.
  const much = words[7]!, spread = much * much * waves.rows.slice(2, 2 + waves.rows[1]![3]).reduce((s, m) => s + 0.5 * (m[0] ** 2 + m[1] ** 2) * m[2] ** 2, waves.rows[0]![3]);
  const level = [...unit(tile.pointsM[0]!), words[3]!, words[4]!, words[5]!, words[6]!, spread, ...words.slice(8)];
  return { water, words: level, corner: words, faces, tile, waves };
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
  let w = WaterAt(vec3f(${up.join(', ')}), given[0].w, given[0].xyz, given[1].w, given[1].xyz, given[4].w, given[2].xyz, given[2].w, given[3].xyz, given[3].w, water_loss(given[4], given[9], given[10], given[11]), given[5].w, given[5].xyz);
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
  const table = made.waveTable(open.waves.rows);
  waterFaces(open.tile, open.tile.pointsM, open.waves, table, 0, (a, b, c) => { for (const v of [a, b, c]) made.waterVertex(0, v.pointM, v.words); });
  const transfer: ArrayBuffer[] = [];
  page_.apply(structuredClone({ spaces: made.spaces, edits: made.take(transfer) }, { transfer }));
  expect(page_.water.count).toBe(3 * open.faces);
  expect([...page_.water.floats.slice(8, WATER_VERTEX_WORDS)]).toEqual(open.corner.map(Math.fround));
  expect([...page_.waves.floats.slice(0, 4 * open.waves.rows.length)]).toEqual(open.waves.rows.flat().map(x => Math.fround(x) + 0));
});

it('adds each page\'s waves as the processor adds them, and spreads what is too fine for the pixel', () => {
  const { waves } = open, originM = waves.originM, toward = unit(originM);
  const [east, north] = eastNorthAt(toward), radius = Math.hypot(...originM);
  const face = valueOf(openWaters({
    seed: 23, radiusM, gravityMS2: 9.8, ageGyr: 4.5, dayS: 86400, tiltRad: 0, waterShare: 0.7,
    warmthK: 288, pressurePa: 101325, airMolarMassKgMol: 0.029, bedHeightM: () => -100,
    climateAt: () => ({ warmthK: 288, windEastMS: 10, windNorthMS: 0, rainMYr: 1, currentWarmingK: 0, inlandShare: 0 }),
  }));
  const { wave } = valueOf(face.at({ dir: toward, footprintM: 0.02 }, 0n));
  expect(new Set(wave.modes.map(m => Math.atan2(m.sinDir, m.cosDir))).size).toBeGreaterThan(12);
  const steep = (m: (typeof wave.modes)[number]) => m.kPerM * m.shoalKScale * m.ampM * m.weight;
  const kept = wave.modes.filter(m => 2 * Math.PI / m.kPerM > waves.ripples.longestM).sort((a, b) => steep(b) - steep(a)).slice(0, 48).map(m => ({ ...m, ampM: m.ampM * m.weight, weight: 1 }));
  const spots = [[0, 0], [1.5, -2], [6, 3], [-11, 7], [20, 25]] as const;
  const rows = new Float32Array(waves.rows.flat());
  const code = `@group(0) @binding(0) var<storage, read> seaModes: array<vec4f>;
@group(0) @binding(1) var<storage, read> spots: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> answer: array<vec4f>;
fn sea_row(row: u32) -> vec4f { return seaModes[row]; }
${harmonic}
${wavesWgsl}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let p = spots[id.x]; let s = sea_tilt(0u, p.xy, water_round_foot(p.z), 1.0); answer[id.x] = vec4f(s.slope, s.spread, 0.0); }`;
  const read = (given: number[]) => {
    const out = new Float32Array(given.length);
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [given.length / 4, 1, 1], { 0: { 0: rows, 1: new Float32Array(given), 2: out } });
    return out;
  };
  const out = read(spots.flatMap(([e, n]) => [e, n, 0.001, 0]));
  let worst = 0, most = 0;
  spots.forEach(([e, n], i) => {
    const pointM = [0, 1, 2].map(c => toward[c]! * radius + east[c]! * e + north[c]! * n) as Vector3;
    const old = evaluate3DLatticeModes(pointM, latticeSizeM(radius), east, north, wave.seed, kept, 0n, true);
    worst = Math.max(worst, Math.abs(out[4 * i]! - old.slopeEast), Math.abs(out[4 * i + 1]! - old.slopeNorth));
    most = Math.max(most, Math.hypot(old.slopeEast, old.slopeNorth));
  });
  console.log('per pixel and processor slopes differ by', worst.toExponential(2), 'of slopes up to', most.toFixed(3));
  expect(most).toBeGreaterThan(0.03);
  expect(worst).toBeLessThan(0.02 * most);
  const far = read([0, 0, 1e5, 0]);
  expect([far[0], far[1]]).toEqual([0, 0]);
  expect(far[2]).toBeCloseTo(waves.farSpread, 6);
  expect(far[2]! / wave.totalSlopeVariance).toBeGreaterThan(0.95);
  expect(far[2]! / wave.totalSlopeVariance).toBeLessThan(1.05);
});

it('makes the same anchor on the shared edge when the two pages have different deepest corners', () => {
  const { tile, water, waves } = open;
  const reversed = { ...tile, corners: [...tile.corners].reverse(), pointsM: [...tile.pointsM].reverse() };
  const other = valueOf(pageWaves(water, 0n, reversed));
  const left = valueOf(cornerWaves(water, tile, waves));
  const right = valueOf(cornerWaves(water, reversed, other));
  expect(left[0]!.rows).not.toEqual(left[1]!.rows);
  expect(left.map(a => a.rows)).toEqual(right.reverse().map(a => a.rows));
  const vertices = new Set<number>();
  waterFaces(tile, tile.pointsM, waves, 0, 0, (a, b, c) => {
    for (const v of [a, b, c]) vertices.add(v.words[0]!);
  }, left.map((waves, table) => ({ waves, table })));
  expect(vertices.size).toBe(tile.pointsM.length);
});

it('runs the waves of an older reading on as a reading of the new date would have them', () => {
  const { tile, water, waves } = open, later = steps(3.25), run = wavesOn(waves, later), read = valueOf(pageWaves(water, later, tile));
  expect(run.moment).toBe(later);
  expect(wavesOn(waves, waves.moment)).toBe(waves);
  expect(run.rows).toHaveLength(read.rows.length);
  let moved = 0;
  run.rows.slice(2, 2 + waves.rows[1]![3]).forEach((row, i) => {
    const other = read.rows[2 + i]!, before = waves.rows[2 + i]!;
    expect(row.slice(0, 3)).toEqual(before.slice(0, 3));
    expect(Math.cos(row[3] - other[3])).toBeCloseTo(1, 6);
    moved = Math.max(moved, Math.abs(row[3] - before[3]));
  });
  expect(moved).toBeGreaterThan(0.5);
});

it('moves the waves of corners as their own reading at the new date would, though one place is read once for all its tiles', () => {
  const { tile, water, waves } = open, later = steps(3.25), known = new Map();
  const held = valueOf(cornerWaves(water, tile, waves, known)), again = valueOf(cornerWaves(water, tile, waves, known));
  const read = valueOf(cornerWaves(water, tile, valueOf(pageWaves(water, later, tile))));
  expect(again.every((one, i) => one === held[i])).toBe(true);
  held.forEach((one, i) => {
    const moved = wavesOn(one, later);
    expect(moved.bubbles).toBe(one.bubbles);
    moved.rows.slice(2, 2 + one.radPerS.length).forEach((row, mode) => { expect(Math.cos(row[3] - read[i]!.rows[2 + mode]![3])).toBeCloseTo(1, 6); });
    expect(one.moment).toBe(waves.moment);
  });
});
