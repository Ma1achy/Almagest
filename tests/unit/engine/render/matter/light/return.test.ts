import { expect, it } from 'vitest';
import { matterCode } from '../../../../../../src/engine/render/matter/compose';
import { EYE } from '../../../../../../src/engine/render/matter/sheet.dev';
import { MatterTable } from '../../../../../../src/engine/render/matter/table';
import { sections } from '../../../../../../src/engine/simulate/matter/sections';
import { able, runNative } from '../../../../helpers/native';

it.runIf(able)('conserves diffuse returns, uses the actual glint boundary and accounts for transmitted light once', () => {
  const table = new MatterTable();
  table.add(sections.quartz);
  const code = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = vec3f(0,0,1);
  var m = matter_of(unpack_material(0u), n);
  m.shade = 1.0;
  m.rough = select(0.1, 1.0, id.x == 1u);
  m.wet = 1.0;
  surfaceOptics.enabled = 1.0;
  surfaceOptics.coat = 1.0;
  surfaceOptics.thinM = 0.0001;
  let skin = matter_skin(m);
  var s: Skin;
  s.n = n;
  s.glint_n = n;
  s.glint_rough = 0.2;
  s.rough = 0.2;
  s.glint = 1.0;
  s.clear = 1.0;
  s.front = f32(id.x) * 0.1;
  let spec = surface_sun(s,n,0.0,n);
  let light = cavityBounce(0.125 * f32(id.x),vec3f(1.0));
  result[id.x] = vec4f(light.x, spec.x, skin.sent.x, skin.sent.x + skin.through.x + skin.warm.x);
}`;
  const values = runNative(code, [table.words(EYE, 'surface'), new Float32Array(8)], 2);
  expect(values[0]).toBe(0);
  expect(values[4]).toBeCloseTo(1, 6);
  expect(values[1]).toBe(0);
  expect(values[5]).toBeGreaterThan(0);
  expect(values[2]).toBeCloseTo(values[6]!, 6);
  expect(values[3]).toBeCloseTo(1, 5);
});
