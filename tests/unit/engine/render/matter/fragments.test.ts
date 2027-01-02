import { it, expect } from 'vitest';
import { substance } from '../../../../../src/core/physics/matter/substances';
import { KINDS } from '../../../../../src/engine/simulate/matter/kinds';
import { matterCode } from '../../../../../src/engine/render/matter/compose';
import { EYE } from '../../../../../src/engine/render/matter/sheet.dev';
import { MatterTable } from '../../../../../src/engine/render/matter/table';
import { able, runNative } from '../../../helpers/native';

it.runIf(able)('cuts loose and laid pieces through their own mineral assemblages and flattens fissile chips', () => {
  const table = new MatterTable();
  for (const make of [KINDS.shingle, KINDS.cobbles]) {
    for (const rock of ['granite', 'slate']) {
      const row = make();
      table.add({ ...row, sub: [substance(rock), ...row.sub.slice(1)] as [number,number,number,number], share: [1,0,0,0] });
    }
  }
  const code = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> results: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec3f(vec2f(f32(id.x % 128u), f32(id.x / 128u % 128u)) / 512.0, 0);
  let row = id.x / 16384u;
  let m = mat_at(row,p,vec3f(0,0,1),0.0002,Cause(0,0.5,1,0.3));
  var mica = 0.0;
  var feldspar = 0.0;
  for (var j = 0u; j < 4u; j++) {
    if (m.sub[j] == ${substance('biotite')}u) { mica += m.share[j]; }
    if (m.sub[j] == ${substance('orthoclase')}u) { feldspar += m.share[j]; }
  }
  results[id.x] = vec4f(mica, feldspar, heightM, m.open);
}`;
  const count = 4 * 16384;
  const values = runNative(code, [table.words(EYE, 'surface'), new Float32Array(count * 4)], count);
  const channel = (row: number, k: number) => values.slice(65536 * row, 65536 * (row + 1)).filter((_,i) => i % 4 === k);
  for (const row of [0,2]) {
    for (const k of [0,1]) {
      expect.soft(Math.max(...channel(row,k))).toBeGreaterThan(.8);
      expect.soft(Math.max(...channel(row+1,k))).toBe(0);
    }
  }
  const meanHeight = (row: number) => channel(row,2).reduce((a,b) => a + b) / 16384;
  expect.soft(meanHeight(1)).toBeLessThan(meanHeight(0) * .75);
  expect(values.every(Number.isFinite)).toBe(true);
});

it.runIf(able)('separates coarse and fine drift crests and chips only the exposed edge of a fragment', () => {
  const table = new MatterTable();
  table.add(KINDS.shingle());
  const shader = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  var row = unpack_material(0u);
  let p = vec3f(vec2f(f32(id.x % 64u),f32(id.x / 64u)) * 0.025,0);
  row.transportMS = vec3f(1,0,0);
  let n = vec3f(0,0,1);
  row.shoreGrade = select(-1.0,1.0,id.x >= 4096u);
  let m = mat_grains(row,p,n,0.025,Cause(0,0.5,1,0));
  let high = heightM;
  let edge = impactCut(p.xy,vec2f(0,1),0.0,0.01,0.0001,id.x);
  let centre = impactCut(p.xy,vec2f(0,1),0.03,0.01,0.0001,id.x);
  result[id.x] = vec4f(high, edge.x, length(edge.yz), centre.x);
}`;
  const data = runNative(shader, [table.words(EYE,'surface'), new Float32Array(8192 * 4)],8192);
  const mean = (k: number, first: number) => data.slice(first,first+16384).filter((_,i) => i%4 === k).reduce((a,b) => a+b)/4096;
  expect(mean(0,16384) - mean(0,0)).toBeGreaterThan(.003);
  expect(mean(1,0)).toBeGreaterThan(0);
  expect(mean(2,0)).toBeGreaterThan(0);
  expect(mean(3,0)).toBe(0);
});
