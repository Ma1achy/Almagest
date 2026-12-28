import { expect, it } from 'vitest';
// @ts-expect-error a tool without types
import { faultsOf, usedBy } from '../../../../../tools/checks/bindings/bindings.mjs';

const CODE = `
@group(0) @binding(0) var<uniform> frame: vec4f;
@binding(4) @group(0) var<storage, read> field: array<vec4f>;
@group(0) @binding(6) var noise: texture_3d<f32>; // the painted web read noise
@group(0) @binding(7) var smooth_edges: sampler;
@group(0) @binding(23) var cells_out: texture_storage_2d<rgba16float, write>;
@group(1) @binding(2) var<storage, read_write> counts: array<u32>;
fn web(at: vec3f) -> vec4f { return textureSampleLevel(noise, smooth_edges, at, 0.0); }
fn light(i: u32) -> vec4f { let noise = frame.x; return field[i] * noise; }
@compute @workgroup_size(8) fn cells(@builtin(global_invocation_id) id: vec3u) { textureStore(cells_out, id.xy, light(id.x)); /* web(vec3f()) */ }
@compute @workgroup_size(8) fn clouds(@builtin(global_invocation_id) id: vec3u) { counts[id.x] = u32(web(vec3f(id)).x); }`;
const cells = [{ binding: 0, kind: 'buffer' }, { binding: 4, kind: 'buffer' }, { binding: 23, kind: 'texture' }];

it('reads what an entry point uses through the functions it calls, and not what stands in a comment or under a local name', () => {
  const bindings = (entry: string) => (usedBy(CODE, 'compute', entry) as { group: number; binding: number }[]).map(u => `${u.group}/${u.binding}`).sort();
  expect(bindings('cells')).toEqual(['0/0', '0/23', '0/4']); expect(bindings('clouds')).toEqual(['0/6', '0/7', '1/2']);
});
it('passes a group that holds exactly that', () => { expect(faultsOf('cells', 0, usedBy(CODE, 'compute', 'cells'), cells)).toEqual([]); });
it('names the pass, the binding and what to do', () => {
  const used = usedBy(CODE, 'compute', 'cells'), faults = (entries: object[]) => faultsOf('cells', 0, used, entries) as string[];
  expect(faults([...cells, { binding: 6, kind: 'texture' }])).toEqual([expect.stringMatching(/^cells, group 0: binding 6 is given, but the text does not use it\. Take it out/)]);
  expect(faults(cells.slice(1))).toEqual([expect.stringMatching(/binding 0 \(frame, uniform buffer\) is used by the text, but not given\. Add it/)]);
  expect(faults([...cells.slice(0, 2), { binding: 23, kind: 'sampler' }])).toEqual([expect.stringMatching(/binding 23 \(cells_out\) is a storage texture in the text, but a sampler is given/)]);
});
