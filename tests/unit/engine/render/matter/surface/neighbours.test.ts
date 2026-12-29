import { expect, it } from 'vitest';
import { materialFrame } from '../../../../../../src/kinds/land/planet/land/page/material';
import { surfaceCode } from '../../../../../../src/engine/render/matter/surface/shader';
import { MatterTable } from '../../../../../../src/engine/render/matter/table';
import { KINDS } from '../../../../../../src/engine/simulate/matter/kinds';
import { EYE } from '../../../../../../src/engine/render/matter/sheet.dev';
import { able, runNative } from '../../../../helpers/native';

const full = surfaceCode(materialFrame());
const code = full.slice(full.indexOf('const REC709_LUMA'), full.indexOf('fn sampleGround')) + `
@group(0) @binding(1) var<storage, read_write> readings: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x / 8u;
  let d = supportCorner(id.x % 8u);
  let cell = vec3i(-7400, 321, 480) + d;
  let p = vec3f(0.25 * f32(i % 33u) - 4.0, 0.0, 0.0);
  let area = groundSupport(cell, p - GROUND_CELL * vec3f(d));
  var cover: GroundCover;
  cover.weights[0] = 1.0;
  cover.rows[0] = i / 33u;
  let s = groundSkin(cover, area, 0.0, normalize(vec3f(cell-d)), 0.0005, Cause(0.0,1.0,1.0,0.4));
  var sum = 0.0;
  for (var k = 0u; k < 8u; k++) { sum += supportWeight(area, supportCorner(k)); }
  readings[id.x] = vec4f(s.matter.n, sum);
}`;

it.runIf(able)('agrees in all eight frames through a corner and never loses area', () => {
  const table = new MatterTable();
  table.add(KINDS.shingle());
  table.add(KINDS.granite());
  const n = 8 * 33 * table.materials.length;
  const data = runNative(code, [table.words(EYE), new Float32Array(n * 4)], n);
  for (let i = 0; i < n; i++) {
    expect(data[4 * i + 3]).toBeCloseTo(1, 6);
    for (let k = 0; k < 3; k++) expect(data[4 * i + k]).toBe(data[4 * (i - i % 8) + k]);
  }
  expect(new Set(data.filter((_, i) => i % 32 === 0)).size).toBeGreaterThan(33);
});

it.runIf(able)('keeps measured weathering in the kilometre pixel and turns sand ridges with the flow', () => {
  const table = new MatterTable();
  table.add(KINDS.granite());
  table.add(KINDS['dune sand']());
  const body = full.slice(full.indexOf('const REC709_LUMA'), full.indexOf('fn sampleGround')) + `
@group(0) @binding(1) var<storage, read_write> readings: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec3f(f32(id.x), 2.0, 0.0);
  let area = groundSupport(vec3i(0,0,200), vec3f(30.0) + p);
  var cover: GroundCover;
  cover.weights[0] = 1.0;
  let n = vec3f(0,0,1);
  let cause = Cause(0.0,1.0,1.0,0.0);
  cover.deposits.bed = vec4f(1.0,0.001,0.8,1.0);
  let rock = groundSkin(cover,area,0.0,n,1000.0,cause);
  let sand = unpack_material(1u);
  var along = sand;
  along.transportMS = vec3f(10,0,0);
  var across = sand;
  across.transportMS = vec3f(0,10,0);
  let a = rippleProfile(along,p.xy,vec2f(0));
  let b = rippleProfile(across,p.xy,vec2f(0));
  readings[id.x] = vec4f(rock.recipe.rough, rock.cause.age, abs(a.x) - abs(a.y), abs(b.y) - abs(b.x));
}`;
  const values = runNative(body, [table.words(EYE, 'surface'), new Float32Array(400)], 100);
  for (let i = 0; i < 100; i++) {
    expect(values[4*i]).toBeCloseTo(.8);
    expect(values[4*i+1]).toBe(1);
  }
  for (const channel of [2,3]) {
    const aligned = values.filter((v,i) => i % 4 === channel && v > 0);
    expect(aligned.length).toBeGreaterThan(80);
  }
});

it.runIf(able)('grades shingle across measured tide levels without changing the mean exposed beach', () => {
  const table = new MatterTable();
  table.add(KINDS.shingle(7));
  const body = full.slice(full.indexOf('const REC709_LUMA'), full.indexOf('fn sampleGround')) + `
@group(0) @binding(1) var<storage, read_write> readings: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let levelM = 2.0 * f32(id.x) - 1.0;
  var cover: GroundCover;
  cover.weights[0] = 1.0;
  cover.deposits.shoreM = vec4f(1.0,2.0,0.0,0.0);
  cover.deposits.climate.w = levelM;
  let n = vec3f(0,0,1);
  let c = Cause(0.0,1.0,1.0,0.0);
  var raised = 0.0;
  var beach = 0.0;
  for (var i = 0u; i < 4096u; i++) {
    let pointM = vec3f(25.0 + 0.007 * f32(i), 50.0 + 0.017 * f32(i), 0.0);
    let area = groundSupport(vec3i(0,0,10000), pointM);
    let skin = groundSkin(cover,area,levelM,n,0.0001,c);
    raised += skin.contact.heightM;
    for (var k = 0u; k < 4u; k++) {
      if (skin.matter.sub[k] == skin.recipe.sub.w) { beach += skin.matter.share[k]; }
    }
  }
  let far = groundSkin(cover,groundSupport(vec3i(0,0,10000),vec3f(50)),levelM,n,1000.0,c);
  readings[id.x] = vec4f(raised / 4096.0, beach / 4096.0, far.matter.share.w, far.recipe.shoreGrade);
}`;
  const values = runNative(body, [table.words(EYE, 'surface'), new Float32Array(12)], 3);
  expect(values[3]).toBe(-1);
  expect(values[7]).toBe(1);
  expect(values[11]).toBe(0);
  expect(values[4]).toBeGreaterThan(values[0]!);
  for (const offset of [0,4,8]) {
    expect(values[offset+2]).toBeCloseTo(values[2]!, 5);
    expect(values[offset+1]).toBeCloseTo(values[2]!, 1);
  }
});

it.runIf(able)('keeps the light of every constituent beyond the four inspection slots', () => {
  const table = new MatterTable();
  for (const make of [KINDS.granite, KINDS.soil, KINDS.shingle, KINDS.snow, KINDS.basalt]) table.add(make());
  const body = full.slice(full.indexOf('const REC709_LUMA'), full.indexOf('fn sampleGround')) + `
@group(0) @binding(1) var<storage, read_write> readings: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let area = groundSupport(vec3i(0,0,10000), vec3f(50));
  let n = vec3f(0,0,1);
  let cause = Cause(0.0,1.0,1.0,0.5);
  var cover: GroundCover;
  var mean = vec3f(0.0);
  for (var i = 0u; i < 5u; i++) {
    let row = (i + id.x) % 5u;
    cover.rows[i] = row;
    cover.weights[i] = 0.2;
    var alone: GroundCover;
    alone.rows[0] = row;
    alone.weights[0] = 1.0;
    let single = groundSkin(alone,area,0.0,n,1000.0,cause);
    mean += matter_skin(single.matter).sent * 0.2;
  }
  let broad = groundSkin(cover,area,0.0,n,1000.0,cause);
  let truncated = matter_skin(broad.matter).sent;
  readings[id.x] = vec4f(abs(broad.optics.sent - mean),length(truncated - mean));
}`;
  const values = runNative(body, [table.words(EYE, 'surface'), new Float32Array(20)], 5);
  for (let i = 0; i < 5; i++) {
    expect(Math.max(...values.slice(4*i, 4*i+3))).toBeLessThan(1e-6);
    expect(values[4*i + 3]).toBeGreaterThan(.001);
  }
});
