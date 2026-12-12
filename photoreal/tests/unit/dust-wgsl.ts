import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import types from '../../src/shaders/photometric/splat-types.wgsl?raw';
import raster from '../../src/shaders/photometric/tile-radiative-raster.wgsl?raw';

// A smooth periodic fixture isolates the integration rule from the GPU bake.
// Only the browser test measures the resulting sky and its brightness.
export function sampleDust(body: string, count = 4): Float32Array {
  const code = `
    ${types.slice(types.indexOf('fn dust_axes'), types.indexOf('fn eval_dust_filament_3d_tex'))}
    fn dust_texture(q: vec3f) -> vec4f {
      return vec4f(0.5 + 0.18 * sin(q * 6.2831853), 0.5);
    }
    ${raster.slice(raster.indexOf('fn dust_sample'))}
    @group(0) @binding(0) var<storage, read_write> result: array<f32>;
    @compute @workgroup_size(1) fn main() {
      ${body}
    }`;
  const result = new Float32Array(count);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [result] });
  return result;
}
