import { fromHalf, toHalf } from '../../../../../src/core/memory/f16';
import { it, expect } from 'vitest';
import { matterCode } from '../../../../../src/engine/render/matter/compose';
import { EYE } from '../../../../../src/engine/render/matter/sheet.dev';
import { MatterTable } from '../../../../../src/engine/render/matter/table';
import { KINDS } from '../../../../../src/engine/simulate/matter/kinds';
import { shoreSpecimens } from '../../../../../src/engine/simulate/matter/specimens';
import { able, runNative } from '../../../helpers/native';

it.runIf(able)('resolves different fine grains, shells and root relief between the larger pieces', () => {
  const table = new MatterTable();
  for (const row of [KINDS['seabed sand'](), KINDS.soil()]) {
    table.add({ ...row, reliefM: 0, own: row.own.map((v,i) => i === 2 ? 0 : v) });
  }
  const shader = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  var row = unpack_material(id.x / 16384u);
  let p = vec3f(f32(id.x % 128u), f32(id.x / 128u % 128u),0) * 0.00031;
  let n = vec3f(0,0,1);
  let c = Cause(0,0.5,1,0.5);
  let m = mat_young(row,p,n,0.00004,c);
  let highM = heightM;
  row.own[9] = 0.0;
  let bare = mat_young(row,p,n,0.00004,c);
  result[id.x] = vec4f(m.share.xy, highM - heightM, dot(m.share,vec4f(1)));
}`;
  const data = runNative(shader,[table.words(EYE,'surface'),new Float32Array(131072)],32768);
  const band = (i: number,k: number) => data.slice(65536*i,65536*(i+1)).filter((_,j) => j%4 === k);
  for (const i of [0,1]) {
    expect.soft(Math.max(...band(i,0))).toBeGreaterThan(.5);
    expect.soft(Math.max(...band(i,1))).toBeGreaterThan(.5);
    expect.soft(Math.min(...band(i,3))).toBeCloseTo(1,5);
    expect.soft(Math.max(...band(i,3))).toBeCloseTo(1,5);
  }
  expect.soft(Math.max(...band(0,0))).toBeGreaterThan(.95);
  expect.soft(Math.max(...band(1,2))).toBeGreaterThan(.0001);
});

it.runIf(able)('builds deeper living cover in crevices, with a graded margin, and resolves individual silt grains', () => {
  const table = new MatterTable();
  for (const label of ['moss','lichen','silt']) table.add(shoreSpecimens.get(label + ' on shingle')!);
  const shader = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let row = unpack_material(id.x / 4096u);
  let p = vec3f(f32(id.x % 64u), f32(id.x / 64u % 64u),0) * 0.002;
  let n = vec3f(0,0,1);
  var young = matter_of(row,n);
  let c = Cause(0,0.5,1,1);
  let top = mat_aged(row,young,p,0.000005,c);
  heightM = 0.0;
  young.open = 0.2;
  let crack = mat_aged(row,young,p,0.000005,c);
  result[id.x] = vec4f(top.film_um,crack.film_um,heightM,length(crack.n.xy));
}`;
  const data = runNative(shader,[table.words(EYE,'surface'),new Float32Array(49152)],12288);
  const band = (i: number,k: number) => data.slice(16384*i,16384*(i+1)).filter((_,j) => j%4 === k);
  for (const i of [0,1]) {
    const count = (v: Float32Array) => v.filter(x => x > 0).length;
    expect.soft(count(band(i,1))).toBeGreaterThan(count(band(i,0)));
    expect.soft(Math.max(...band(i,2))).toBeGreaterThan(0);
    expect.soft(new Set(band(i,1)).size).toBeGreaterThan(1024);
  }
  expect(Math.max(...band(2,3))).toBeGreaterThan(.1);
});

it.runIf(able)('scatters broken shell arcs in either direction without making every grain a shell', () => {
  const table = new MatterTable();
  table.add(KINDS['seabed sand']());
  const shader = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<vec2f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let row = unpack_material(0u);
  let p = vec3f(f32(id.x % 256u), f32(id.x / 256u),0) * 0.001;
  var m = matter_of(row,vec3f(0,0,1));
  m.share = slot(row,3u);
  let arc = inclusions(row,p,0.0001,m,1.0);
  let cell = cells3(p / rockFabric(row).shellM, row.seed + 41u);
  result[id.x] = vec2f(arc.share.x,cell.to.x);
}`;
  const data = runNative(shader,[table.words(EYE,'surface'),new Float32Array(131072)],65536);
  const arcs = data.filter((_,i) => i%2 === 1 && data[i-1]! > .5);
  expect.soft(arcs.length / 65536).toBeLessThan(.01);
  expect.soft(arcs.filter(x => x < 0).length).toBeGreaterThan(arcs.length / 4);
  expect.soft(arcs.filter(x => x > 0).length).toBeGreaterThan(arcs.length / 4);
});

it.runIf(able)('counts a single grain as sediment only and aggregates above it as clods', () => {
  const table = new MatterTable();
  table.add(KINDS.soil());
  const code = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> floorShare: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  var row = unpack_material(0u);
  let grains = 1.0 + f32(id.x) * 0.5;
  row.piece.x = grains * rockFabric(row).grainM / (2.0 * CLAST_RADIUS);
  let m = mat_grains(row, vec3f(0), vec3f(0,0,1), 1.0, Cause(0.0, 0.5, 1.0, 0.0));
  floorShare[id.x] = m.share.w;
}`;
  const [one, between, two] = runNative(code, [table.words(EYE, 'surface'), new Float32Array(3)], 3);
  expect(one).toBe(1 - fromHalf(toHalf(KINDS.soil().own[7]!)));
  expect(one).toBeGreaterThan(between!);
  expect(between).toBeGreaterThan(two!);
});
