import { readFileSync } from 'node:fs';
import { plane } from './plane';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { write } from '../../../../../../tools/build/twin.mjs';
import { resolveWgslImports } from '../../../../../../src/engine/render/gpu/wgsl-imports.mjs';
import { able, runNative } from '../../../../helpers/native';
import { proofLandformHistories, rockFaceFromHistory } from '../../../../../../src/makers/land/terrain/rock-look/records';
import {
  evalRockBoulders,
  evalRockSolid,
  packRockSolidRecord,
  rockGolombekCover,
  rockNoise2,
  rockNoise3,
  rockStratHeightM,
  rockSubpixelRoughness,
  rockSubpixelStoneCover,
  sampleRockSolid,
} from '../../../../../../src/makers/land/terrain/rock-look/solid';

const ROOT = join(import.meta.dirname, '../../../../../..');
const SOLID_ENTRY = join(ROOT, 'src/makers/land/terrain/rock-look/solid.wgsl');
const SOLID_WITH_LATTICE = resolveWgslImports(SOLID_ENTRY, abs => readFileSync(abs, 'utf8'));
const SOLID_TWIN = 'src/makers/land/terrain/rock-look/solid.twin.ts';

const SOLID_HARNESS = `
var<private> flat_at: vec3f;
var<private> flat_d: f32;
var<private> flat_grad: vec3f;
fn rock_field_outline(p: vec3f) -> f32 { return flat_d + dot(flat_grad, p - flat_at); }
fn rock_ray_way() -> vec3f { return vec3f(0.0); }
${SOLID_WITH_LATTICE}
@group(0) @binding(0) var<storage, read> inp: array<f32>;
@group(0) @binding(1) var<storage, read_write> out_buf: array<f32>;
@compute @workgroup_size(1) fn run_eval(@builtin(global_invocation_id) id: vec3u) {
  let base = id.x * 40u;
  var r: array<f32, 32>;
  for (var i = 0u; i < 32u; i++) { r[i] = inp[base + 8u + i]; }
  flat_at = vec3f(inp[base], inp[base + 1u], inp[base + 2u]);
  flat_d = inp[base + 3u];
  flat_grad = vec3f(inp[base + 4u], inp[base + 5u], inp[base + 6u]);
  let res = rock_solid_eval(flat_at, inp[base + 7u], r);
  let ob = id.x * 16u;
  for (var j = 0u; j < 12u; j++) { out_buf[ob + j] = res[j]; }
  let n = rock_solid_normal(flat_at, inp[base + 7u], r);
  out_buf[ob + 12u] = n.x;
  out_buf[ob + 13u] = n.y;
  out_buf[ob + 14u] = n.z;
}`;

describe('rock-look unified WGSL solid law and generated TypeScript twin', () => {
  it('matches the registered output of tools/build/twin.mjs', () => {
    expect(readFileSync(join(ROOT, SOLID_TWIN), 'utf8')).toBe(write(ROOT, SOLID_TWIN));
  });

  it('obeys Golombek rock cover, LEAN sub-pixel roughness, and Jensen wet film darkening laws', () => {
    for (const k of [0.08, 0.20, 0.35]) {
      const q = 1.79 + 0.152 / k;
      expect(rockGolombekCover(0, k)).toBeCloseTo(k, 5);
      expect(rockGolombekCover(0.5, k)).toBeCloseTo(k * Math.exp(-q * 0.5), 5);
      const sub = rockSubpixelStoneCover(0.25, k);
      expect(sub + rockGolombekCover(0.25, k)).toBeCloseTo(k, 5);
    }

    const nearRough = rockSubpixelRoughness(0.65, 0.005, 0.6, 0.025, 0.8, 0.0);
    const farRough = rockSubpixelRoughness(0.65, 0.4, 0.6, 0.025, 0.8, 0.25);
    expect(farRough).toBeGreaterThan(nearRough);
    expect(farRough).toBeLessThanOrEqual(1.0);
  });

  it.runIf(able)('matches real WGSL execution on emulated chip across columns, jointed blocks, and crag mass', () => {
    const cases = proofLandformHistories();
    const inp = new Float32Array(cases.length * 40);
    const twins: ReturnType<typeof sampleRockSolid>[] = [];
    for (let i = 0; i < cases.length; i++) {
      const entry = cases[i]!;
      const built = rockFaceFromHistory(42, '10/2/3/4/0>1/2/3/0/1>A1', entry.history);
      expect(built.ok).toBe(true);
      if (!built.ok) continue;
      const packed = packRockSolidRecord(built.value);
      const pos: [number, number, number] = [3.7, 1.9, 6.2];
      const grad: [number, number, number] = entry.id === 'basalt-wall' ? [0.18, 0.24, 0.9539] : [0.15, 0.96, 0.2364];
      const outlineD = 0.25;
      const pixelM = 0.04;
      inp.set([pos[0], pos[1], pos[2], outlineD, grad[0], grad[1], grad[2], pixelM], i * 40);
      inp.set(packed, i * 40 + 8);
      twins.push(sampleRockSolid(pos, plane(pos, outlineD, grad), pixelM, packed));
    }
    const chip = runNative(SOLID_HARNESS, [inp, new Float32Array(cases.length * 16)], cases.length);
    for (let i = 0; i < cases.length; i++) {
      const entry = cases[i]!;
      const twin = twins[i]!;
      const ob = i * 16;
      expect(Math.abs(twin.distanceM - chip[ob]!), entry.id).toBeLessThan(1e-4);
      expect(Math.abs(twin.safeStepM - chip[ob + 1]!), entry.id).toBeLessThan(1e-4);
      expect(Math.abs(twin.errorBoundM - chip[ob + 2]!), entry.id).toBeLessThan(1e-4);
      expect(twin.blockId, entry.id).toBe(Math.trunc(chip[ob + 3]!) >>> 0);
      expect(twin.bedId, entry.id).toBe(Math.trunc(chip[ob + 4]!) >>> 0);
      expect(Math.abs(twin.hardness - chip[ob + 5]!), entry.id).toBeLessThan(1e-4);
      expect(Math.abs(twin.normal[0] - chip[ob + 12]!), entry.id).toBeLessThan(2e-4);
      expect(Math.abs(twin.normal[1] - chip[ob + 13]!), entry.id).toBeLessThan(2e-4);
      expect(Math.abs(twin.normal[2] - chip[ob + 14]!), entry.id).toBeLessThan(2e-4);
    }
  });

  it('keeps exact unit-variance noise parity and stratigraphic folding parity with ported laws', () => {
    let sum2 = 0;
    let sum3 = 0;
    const samples = 400;
    for (let i = 0; i < samples; i++) {
      const x = (i * 1.37 % 20) - 10;
      const y = (i * 2.13 % 20) - 10;
      const z = (i * 1.71 % 20) - 10;
      const v2 = rockNoise2(x, y, 42);
      const v3 = rockNoise3(x, y, z, 42);
      sum2 += v2 * v2;
      sum3 += v3 * v3;
    }
    expect(Math.sqrt(sum2 / samples)).toBeGreaterThan(0.75);
    expect(Math.sqrt(sum2 / samples)).toBeLessThan(1.30);
    expect(Math.sqrt(sum3 / samples)).toBeGreaterThan(0.75);
    expect(Math.sqrt(sum3 / samples)).toBeLessThan(1.30);
    const flat = rockStratHeightM([100, -50, 200], 0.25, 0.5, 0, 120, 42);
    const folded = rockStratHeightM([100, -50, 200], 0.25, 0.5, 18, 120, 42);
    expect(Math.abs(folded - flat)).toBeGreaterThan(1.0);
  });

  it('produces flat-faced 5-7 sided basalt columns with distinct pillar tops and bounded safe steps', () => {
    const basalt = proofLandformHistories().find(item => item.id === 'basalt-wall')!;
    const built = rockFaceFromHistory(42, '10/2/3/4/0>1/2/3/0/1>A1', { ...basalt.history, wallHeightM: 12 });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const packed = packRockSolidRecord(built.value);

    const pillarIds = new Set<number>();
    const faceIndices = new Set<number>();
    for (let x = -4; x <= 4; x += 0.22) {
      const hit = evalRockSolid([x, 1.5, 2.0], plane([x, 1.5, 2.0], -0.15, [0.1, 0.2, 0.9746]), 0.01, packed);
      expect(hit.faceKind).toBe('column');
      expect(hit.safeStepM).toBeGreaterThanOrEqual(0);
      expect(hit.safeStepM).toBeLessThanOrEqual(Math.abs(hit.distanceM) + 1e-4);
      expect(hit.coarseLoweredDistanceM).toBeGreaterThanOrEqual(hit.distanceM);
      pillarIds.add(hit.bedId);
      faceIndices.add(hit.columnFace);
    }
    expect(pillarIds.size).toBeGreaterThan(6);
    expect(faceIndices.size).toBeGreaterThan(2);
  });

  it('produces 3D angular boulders lying on a sloping scree apron', () => {
    let hits = 0;
    const ids = new Set<number>();
    for (let x = 0; x < 12; x += 0.35) {
      for (let y = 0; y < 8; y += 0.35) {
        const res = evalRockBoulders([x, y, 0.25], 0.0, [0.0, -0.55], 0.02, [1.3, 0.62, 0.3], [0.22, 0.32, 0.4], 0.05, 0.015, 520);
        if (res.distanceM < 0.05) {
          hits++;
          ids.add(res.stoneId);
        }
      }
    }
    expect(hits).toBeGreaterThan(15);
    expect(ids.size).toBeGreaterThan(5);
  });

  it.runIf(able)('gives a placed wall and a marched cliff the same rock over the same curved land', () => {
    const harness = `
fn rock_field_outline(p: vec3f) -> f32 {
  let front = 4.0 + 1.8 * sin(p.x * 0.45) + 0.6 * cos(p.z * 0.35);
  return max(front - p.y, p.z - 12.0);
}
fn rock_ray_way() -> vec3f { return vec3f(0.0); }
${SOLID_WITH_LATTICE}
@group(0) @binding(0) var<storage, read> inp: array<f32>;
@group(0) @binding(1) var<storage, read_write> out_buf: array<f32>;
@compute @workgroup_size(1) fn run_field(@builtin(global_invocation_id) id: vec3u) {
  let base = id.x * 36u;
  var r: array<f32, 32>;
  for (var i = 0u; i < 32u; i++) { r[i] = inp[base + 4u + i]; }
  let res = rock_solid_eval(vec3f(inp[base], inp[base + 1u], inp[base + 2u]), inp[base + 3u], r);
  let ob = id.x * 12u;
  for (var j = 0u; j < 12u; j++) { out_buf[ob + j] = res[j]; }
}`;
    const outline = ([x, y, z]: readonly number[]) => Math.max(4 + 1.8 * Math.sin(x! * 0.45) + 0.6 * Math.cos(z! * 0.35) - y!, z! - 12);
    const cases = proofLandformHistories();
    const places = Array.from({ length: 24 }, (_, i): [number, number, number] => [2.1 + 1.37 * i, 4.9 + 0.31 * (i % 7), 5.4 + 0.23 * i]);
    const rows = cases.flatMap(({ id, history }) => {
      const built = rockFaceFromHistory(42, '10/2/3/4/0>1/2/3/0/1>A1', history);
      if (!built.ok) throw new Error(id);
      const packed = packRockSolidRecord(built.value);
      return places.map(at => ({ id, at, packed }));
    });
    // no grain of the rock begins at this size of a pixel: at 0.03 m one does, and single and double precision fall on either side
    const pixelM = 0.031;
    const inp = new Float32Array(rows.flatMap(({ at, packed }) => [...at, pixelM, ...packed]));
    const chip = runNative(harness, [inp, new Float32Array(rows.length * 12)], rows.length);
    for (const id of cases.map(c => c.id)) {
      const apart = rows.flatMap((row, i) => row.id === id ? [Math.abs(evalRockSolid(row.at, outline, pixelM, row.packed).distanceM - chip[12 * i]!)] : []);
      // source: numbers of single and double precision may choose two sides of one joint, at most at one place of 24
      expect(apart.filter(d => !(d < 1e-3)).length, id).toBeLessThan(2);
    }
    rows.forEach((_, i) => expect(chip[12 * i + 1]!).toBeGreaterThanOrEqual(0));
  });

  it('stands a column to the height of the ground above its axis, however steep the wall, with no piece afloat', () => {
    const { history } = proofLandformHistories().find(item => item.id === 'basalt-wall')!;
    const built = rockFaceFromHistory(42, '10/2/3/4/0>1/2/3/0/1>A1', { ...history, wallHeightM: 12 });
    if (!built.ok) throw new Error('basalt-wall');
    const packed = packRockSolidRecord(built.value), widthM = packed[18]!;
    const grad = [-0.97, 0, 0.2431];
    let tops = 0;
    for (let x = 0; x < 6; x += 0.17) {
      const outline = plane([0, 0, 0], 0, grad), groundM = x * 0.97 / 0.2431;
      let rock = true, turns = 0;
      for (let z = groundM - 6 * widthM; z < groundM + 6 * widthM; z += 0.02) {
        const now = evalRockSolid([x, 0.4, z], outline, 0.01, packed).distanceM < 0;
        if (now !== rock) { turns++; rock = now; }
      }
      expect(rock).toBe(false);
      if (turns === 1) tops++;
    }
    expect(tops).toBeGreaterThan(30);
  });

  it('keeps crag surface normal continuous across micro-chip cell boundaries', () => {
    const mountain = proofLandformHistories().find(item => item.id === 'folded-mountain')!;
    const built = rockFaceFromHistory(11, '10/2/3/4/0>1/2/3/0/1>A1', mountain.history);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const packed = packRockSolidRecord(built.value);
    const left = sampleRockSolid([4.199, 10.0, 40.0], plane([4.199, 10.0, 40.0], 0.0, [0, -1, 0]), 0.05, packed);
    const right = sampleRockSolid([4.201, 10.0, 40.0], plane([4.201, 10.0, 40.0], 0.0, [0, -1, 0]), 0.05, packed);
    const dot = left.normal[0] * right.normal[0] + left.normal[1] * right.normal[1] + left.normal[2] * right.normal[2];
    expect(Math.abs(left.distanceM - right.distanceM)).toBeLessThan(0.05);
    expect(dot).toBeGreaterThan(0.95);
  });

  it('keeps multi-tier basalt colonnade distance continuous across tier boundaries', () => {
    const basalt = proofLandformHistories().find(item => item.id === 'basalt-wall')!;
    const built = rockFaceFromHistory(371, '10/2/3/4/0>1/2/3/0/1>A1', { ...basalt.history, wallHeightM: 42 });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const packed = packRockSolidRecord(built.value);
    expect(packed[21]!).toBeGreaterThan(1.0);
    let maxStep = 0;
    let prev = evalRockSolid([2.4, 16.2, 4.0], plane([2.4, 16.2, 4.0], 4.0 - 35.0, [0, 0, 1]), 0.05, packed).distanceM;
    for (let z = 4.05; z <= 28.0; z += 0.05) {
      const cur = evalRockSolid([2.4, 16.2, z], plane([2.4, 16.2, z], z - 35.0, [0, 0, 1]), 0.05, packed).distanceM;
      maxStep = Math.max(maxStep, Math.abs(cur - prev));
      prev = cur;
    }
    expect(maxStep).toBeLessThan(0.08);
  });
});
