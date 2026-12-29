import { it, expect } from 'vitest';
import { RECIPES } from '../../../../../src/engine/simulate/matter/kinds';
import { FAMILIES } from '../../../../../src/engine/simulate/matter/families';
import { MatterTable } from '../../../../../src/engine/render/matter/table';
import { matterCode } from '../../../../../src/engine/render/matter/compose';
import { EYE } from '../../../../../src/engine/render/matter/sheet.dev';
import { able, runNative } from '../../../helpers/native';

it.runIf(able)('gives the resolved fibres, seams and deposits their own relief in the surface shader', () => {
  const table = new MatterTable();
  const rows = ['oak bark','dark hide','fur ground','glass cloth','window glass','leaf','planks','ice','dry mud','brick','old snow','copper roof','rusted iron'] as const;
  for (const id of rows) table.add(RECIPES[id]());
  const shader = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<vec4f>;
fn detail(r: MaterialRow, p: vec3f, fp: f32) -> vec4f {
  let n = vec3f(0,0,1);
  let c = Cause(0.0,0.5,1.0,1.0);
  heightM = 0.0;
  var m: Matter;
  switch r.family {
${FAMILIES.map((f,i) => '    case '+i+'u: { m = mat_'+f.id+'(r,p,n,fp,c); }').join('\n')}
    default: {}
  }
  let aged = mat_aged(r,m,p,fp,c);
  return vec4f(aged.n, heightM);
}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  var row = unpack_material(id.x / 4096u);
  let p = vec3f(f32(id.x % 64u), f32(id.x / 64u % 64u),0.0) * 0.00317;
  let fine = detail(row, p, 0.00005);
  row.layers = 0u;
  result[id.x] = abs(fine - detail(row,p,0.00005));
}`;
  const count = 4096 * rows.length;
  const data = runNative(shader, [table.words(EYE,'surface'), new Float32Array(count*4)], count);
  expect(data.every(Number.isFinite)).toBe(true);
  for (const [index,name] of rows.entries()) {
    const delta = data.slice(index * 16384,(index+1)*16384);
    expect.soft(Math.max(...delta.filter((_,i) => i%4 < 3)),name).toBeGreaterThan(.001);
    expect.soft(Math.max(...delta.filter((_,i) => i%4 === 3)),name).toBeGreaterThan(1e-7);
  }
});

