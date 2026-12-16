import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import raster from '../../src/shaders/photometric/tile-radiative-raster.wgsl?raw';

// Seven equal column intervals, one optical depth per scene unit.
export function sampleDust(depth: number): Float32Array {
  const code = `
    const dv_start_lo = vec4f(0,1,2,3);
    const dv_start_hi = vec4f(4,5,6,7);
    const dv_inv_lo = vec4f(1);
    const dv_inv_hi = vec4f(1);
    const dv_amount_lo = vec4f(1);
    const dv_amount_hi = vec4f(1,1,1,0);
    ${raster.match(/fn dv_tau[\s\S]*?\n}/)![0]}
    @group(0) @binding(0) var<storage, read_write> result: array<f32>;
    @compute @workgroup_size(1) fn main() {
      let tau = dv_tau(${depth.toFixed(6)});
      result[0] = tau;
      result[1] = exp(-tau);
    }`;
  const result = new Float32Array(2);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [result] });
  return result;
}
