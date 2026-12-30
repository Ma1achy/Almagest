import { expect, it } from 'vitest';
import { sections } from '../../../../../src/engine/simulate/matter/sections';
import { matterCode } from '../../../../../src/engine/render/matter/compose';
import { MatterTable } from '../../../../../src/engine/render/matter/table';
import { EYE } from '../../../../../src/engine/render/matter/sheet.dev';
import { able, runNative } from '../../../helpers/native';

it('keeps both generations of granite and gneiss within the requested millimetre range', () => {
  for (const row of [sections.granite, sections.gneiss]) {
    for (const sizeM of [row.piece.length, row.own[1]!]) {
      expect.soft(sizeM).toBeGreaterThanOrEqual(.001);
      expect.soft(sizeM).toBeLessThanOrEqual(.005);
    }
  }
});

it.runIf(able)('locks the surface across grain boundaries while exposing cleaved feldspar and dispersed mica', () => {
  const table = new MatterTable();
  for (const row of [sections.granite, sections.gneiss]) table.add({ ...row, reliefM: 0 });
  const shader = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let row = unpack_material(id.x / 8192u);
  let p = vec3f(f32(id.x % 128u), 0, f32(id.x / 128u % 64u)) * 0.0011;
  let n = vec3f(0,-1,0);
  let m = mat_crystal(row,p,n,0.00005,Cause(0,0.5,0,0));
  result[id.x] = vec4f(abs(heightM), m.share.w, m.share.y + m.share.z, m.rough);
}`;
  const data = runNative(shader, [table.words(EYE,'surface'),new Float32Array(65536)],16384);
  for (const [i, row] of [sections.granite, sections.gneiss].entries()) {
    const channel = (k: number) => data.slice(32768*i,32768*(i+1)).filter((_,j) => j%4 === k);
    expect.soft(Math.max(...channel(0))).toBeLessThan(.00005);
    expect.soft(channel(1).reduce((a,b) => a+b)/8192).toBeCloseTo(row.share[3],1);
    const feldspar = channel(2);
    const faces = channel(3).filter((_,j) => feldspar[j]! > .95);
    expect.soft(Math.min(...faces)).toBeLessThan(row.rough / 2);
  }
});

it.runIf(able)('limits laths to a small share, fills some cavities and gives fissile faces a smoother plane', () => {
  const table = new MatterTable();
  for (const row of [sections.basalt, sections.slate, sections.sandstone]) table.add(row);
  const shader = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let row = unpack_material(id.x / 8192u);
  let p = vec3f(f32(id.x % 128u), f32(id.x / 128u % 64u), 0) * 0.00067;
  let m = mat_young(row,p,vec3f(0,0,1),0.00005,Cause(0,0.5,1,0));
  result[id.x] = vec4f(m.share.y, m.share.w, m.open, m.rough);
}`;
  const data = runNative(shader, [table.words(EYE,'surface'),new Float32Array(98304)],24576);
  const channel = (i: number,k: number) => data.slice(32768*i,32768*(i+1)).filter((_,j) => j%4 === k);
  const laths = channel(0,0).filter(x => x > .5);
  expect.soft(laths.length).toBeGreaterThan(0);
  expect.soft(laths.length).toBeLessThan(.04 * 8192);
  expect.soft(Math.max(...channel(0,1))).toBeGreaterThan(.5);
  expect.soft(Math.min(...channel(0,2))).toBeLessThan(.7);
  expect.soft(Math.min(...channel(1,3))).toBeLessThan(.3);
  expect.soft(Math.max(...channel(2,0))).toBeLessThan(.8);
});

it.runIf(able)('keeps cortex on the outside of the fragment and ripples on the broken face', () => {
  const table = new MatterTable();
  table.add(sections.flint);
  const shader = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<vec2f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = vec3f(0,0,1);
  var piece: Section;
  piece.id = id.x;
  piece.part = 1.0;
  piece.sizeM = 0.05;
  let base = matter_of(unpack_material(0u),n);
  let m = throughRock(piece,base,flat_of(vec3f(0),n),n,0.00004,Cause(0,0.5,1,0));
  result[id.x] = vec2f(m.share.w, length(m.n.xy));
}`;
  const data = runNative(shader,[table.words(EYE,'surface'),new Float32Array(4096)],2048);
  expect(Math.max(...data.filter((_,j) => j%2 === 0))).toBe(0);
  expect(Math.max(...data.filter((_,j) => j%2 === 1))).toBeGreaterThan(.12);
});

it.runIf(able)('sections sparse basalt laths in three dimensions, independently of the viewing plane', () => {
  const table = new MatterTable();
  table.add(sections.basalt);
  const shader = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<vec2f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let row = unpack_material(0u);
  let p = vec3f(f32(id.x % 128u), f32(id.x / 128u), 0) * 0.0004;
  let a = inclusions(row,p,0.00005,matter_of(row,vec3f(0,0,1)),1.0);
  let b = inclusions(row,p,0.00005,matter_of(row,vec3f(1,0,0)),1.0);
  result[id.x] = vec2f(abs(a.share.y-b.share.y),a.share.y+a.share.w);
}`;
  const data = runNative(shader,[table.words(EYE,'surface'),new Float32Array(32768)],16384);
  expect.soft(Math.max(...data.filter((_,i) => i%2 === 0))).toBe(0);
  const pale = data.filter((_,i) => i%2 === 1).reduce((s,x) => s+x)/16384;
  expect.soft(pale).toBeLessThan(.02);
  expect.soft(pale).toBeCloseTo(sections.basalt.share[1] + sections.basalt.share[3],2);
});
