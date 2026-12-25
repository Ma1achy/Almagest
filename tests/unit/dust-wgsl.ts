import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { MARCH_WGSL as march } from '../../src/photometric/volume/march-wgsl';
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

// Execute the march's rate selection with the same WGSL interpreter as dv_tau.
export function terminationRates(): Float32Array {
  const code = `
    alias Light = vec3f;
    ${march.match(/fn b_lo.*\n/)![0]}
    ${march.match(/fn l_lo.*\n/)![0]}
    ${march.match(/fn dv_termination_rate[\s\S]*?\n}/)![0]}
    @group(0) @binding(0) var<storage, read_write> result: array<f32>;
    @compute @workgroup_size(1) fn main() {
      let k = vec3f(0.2, 0.8, 1.0);
      result[0] = dv_termination_rate(k, false);
      result[1] = dv_termination_rate(k.zxy, false);
      result[2] = dv_termination_rate(k.yzx, false);
      result[3] = dv_termination_rate(k, true);
      result[4] = dv_termination_rate(vec3f(1.0, 0.0, 0.5), false);
    }`;
  const result = new Float32Array(5).fill(NaN);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [result] });
  return result;
}
