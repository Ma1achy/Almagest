import { expect, it } from 'vitest';
import { matterCode } from '../../../../../src/engine/render/matter/compose';
import { EYE } from '../../../../../src/engine/render/matter/sheet.dev';
import { MatterTable } from '../../../../../src/engine/render/matter/table';
import { KINDS } from '../../../../../src/engine/simulate/matter/kinds';
import { fragments, sections } from '../../../../../src/engine/simulate/matter/sections';
import { able, runNative } from '../../../helpers/native';

it.runIf(able)('resolves sand between stones and cuts worn faces with the same tool as worked metal', () => {
  const table = new MatterTable();
  const bed = KINDS.shingle();
  table.add({ ...bed, own: bed.own.map((v,i) => i === 2 ? 0 : v), reliefM: 0 });
  const loose = fragments(sections.granite);
  expect(loose.sub[3]).toBe(bed.sub[3]);
  table.add(loose);
  const shader = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec3f(f32(id.x % 512u), f32(id.x / 512u),0) * 0.00006;
  let n = vec3f(0,0,1);
  let c = Cause(0,0.5,1,1);
  let fine = mat_at(0u,p,n,0.00004,c);
  let depthM = heightM;
  let far = mat_at(0u,p,n,0.01,c);
  let face = mat_at(1u,p,n,0.00004,c);
  result[id.x] = vec4f(fine.n.xy,depthM,far.n.z);
}`;
  const data = runNative(shader, [table.words(EYE,'surface'), new Float32Array(8192*4)],8192);
  for (const i of [0,1,2]) expect.soft(new Set(data.filter((_,j) => j%4 === i)).size).toBeGreaterThan(50);
  expect(new Set(data.filter((_,j) => j%4 === 3))).toEqual(new Set([1]));
  expect(shader.match(/scratchCuts\(/g)?.length).toBeGreaterThanOrEqual(3);
});

