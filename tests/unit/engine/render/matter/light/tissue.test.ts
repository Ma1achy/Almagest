import { expect, it } from 'vitest';
import { able, runNative } from '../../../../helpers/native';
import { reachableShader } from '../../../../../../src/engine/render/matter/surface/reachable';
import { oldWgsl } from '../../../../../../src/engine/render/matter/dress/text';
import { matterCode } from '../../../../../../src/engine/render/matter/compose';
import { rgbStuffsWgsl } from '../../../../../../src/engine/render/matter/compose';
import leafLight from '../../../../../../src/engine/render/matter/light/leaf.wgsl?raw';
import lattice from '../../../../../../src/core/random/lattice.wgsl?raw';

it.runIf(able)('uses the same fibre paths with inferred and supplied absorption', () => {
  const code = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  var s: Skin;
  s.rough = 0.4;
  s.n = vec3f(0,0,1);
  s.sent = vec3f(.1,.4,.8);
  let phi = f32(id.x) * 6.2831853 / 64.0;
  let sun = normalize(vec3f(.1,sin(phi),cos(phi)));
  tissue.strand = vec3f(1,0,0);
  let first = matter_sun(s,sun,0.0,s.n);
  tissue.takes = fibreAbsorption(s.sent,s.rough);
  tissue.spread = vec4f(s.rough,s.rough,0,0);
  tissue.film.w = 1.0;
  tissue.colours = mat3x3f(vec3f(1,0,0),vec3f(0,1,0),vec3f(0,0,1));
  result[id.x] = length(first - matter_sun(s,sun,0.0,s.n));
}`;
  const difference = runNative(code, [new Uint32Array(4), new Float32Array(64)], 64);
  expect(Math.max(...difference)).toBeLessThan(1e-5);
});

it.runIf(able)('preserves neutral lossless tissue through relief and tapered edges', () => {
  const code = reachableShader(lattice + '\n' + rgbStuffsWgsl() + '\n' + leafLight + '\n' + oldWgsl, ['old_dress']) + `
@group(0) @binding(0) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  var m: OldMat;
  m.kind = 8u;
  m.refl = vec3f(.6);
  m.tran = vec3f(.4);
  m.spot = 1.0;
  m.nv = .01;
  let p = vec2f(f32(id.x % 16u), f32(id.x / 16u)) / 15.0;
  let d = old_dress(m,vec3f(1),1.0,p,vec3f(p,0),vec3f(0,0,1),.00001);
  result[id.x] = vec4f(d.refl + d.tran, d.refl.x - d.refl.z);
}`;
  const values = runNative(code, [new Float32Array(1024)], 256);
  for (const [i, value] of values.entries()) expect(value).toBeCloseTo(i % 4 === 3 ? 0 : 1, 5);
});
