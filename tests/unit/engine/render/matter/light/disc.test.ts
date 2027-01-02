import { expect, it } from 'vitest';
import { able, runNative } from '../../../../helpers/native';
import { matterCode } from '../../../../../../src/engine/render/matter/compose';

it.runIf(able)('holds the peak, half width and reflected energy against a sampled stellar disc', () => {
  const code = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<vec2f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = vec3f(0,0,1);
  let theta = (f32(id.x % 512u) + 0.5) * (1.57079633 / 512.0);
  let v = vec3f(sin(theta),0,cos(theta));
  let width = select(0.005, 0.05, id.x >= 512u);
  let a = LEAST_ROUGH;
  let quick = ggx_lobe(n,a,n,width,v,1.0,v.z);
  var exact = 0.0;
  for (var i = 0u; i < 2048u; i++) {
    let angle = 2.39996323 * f32(i);
    let z = 1.0 - (1.0 - cos(width)) * ((f32(i) + 0.5) / 2048.0);
    let ray = vec3f(sqrt(1.0 - z*z) * vec2f(cos(angle),sin(angle)),z);
    exact += ggx_lobe(n,a,ray,0.0,v,z,v.z);
  }
  result[id.x] = vec2f(quick,exact / 2048.0);
}`;
  const data = runNative(code, [new Uint32Array(4), new Float32Array(2048)], 1024);
  for (const offset of [0,1024]) {
    const metrics = (channel: number) => {
      const samples = Array.from({ length: 512 }, (_, i) => data[offset + 2*i + channel]!);
      const energy = samples.reduce((sum, x, i) => sum + x * Math.sin(Math.PI * (i + .5) / 512), 0);
      return [samples[0]!, samples.findIndex(x => x < samples[0]! / 2), energy];
    };
    const reference = metrics(1);
    const errors = metrics(0).map((x,i) => Math.abs(x / reference[i]! - 1));
    console.log('DISC_ERRORS', offset, errors);
    expect(errors[0]).toBeLessThan(.003);
    expect(errors[1]).toBeLessThan(.01);
    expect(errors[2]).toBeLessThan(.003);
  }
});
