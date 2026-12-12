import { ScalarData, WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import types from '../../src/shaders/photometric/splat-types.wgsl?raw';

// wgsl_reflect uses signed JS shifts and double precision products. That
// loses hash bits and confines the resulting noise to half its range.
class DustExec extends WgslExec {
  override _evalBinaryOpValue(...args: Parameters<WgslExec['_evalBinaryOpValue']>) {
    const [node, ctx] = args;
    if (node.operator === '>>' || node.operator === '*') {
      const left = this.evalExpression(node.left, ctx);
      if (left?.typeInfo.name === 'u32') {
        const a = this._getScalarValue(left);
        const b = this._getScalarValue(this.evalExpression(node.right, ctx));
        return new ScalarData(
          node.operator === '>>' ? a >>> b : Math.imul(a, b) >>> 0,
          left.typeInfo,
        );
      }
    }
    return super._evalBinaryOpValue(...args);
  }
}

// Run the actual shader maths without a device or a second CPU implementation.
export function sampleDust(body: string, count = 4, inputs = new Float32Array(1)): Float32Array {
  const code = `
    ${types.slice(types.indexOf('fn phase_from_seed_u32'), types.indexOf('fn eval_dust_filament_3d('))}
    ${types.slice(types.indexOf('fn dust_axes'), types.indexOf('fn eval_dust_filament_3d_tex'))}
    @group(0) @binding(0) var<storage, read_write> result: array<f32>;
    @group(0) @binding(1) var<storage, read> samples: array<f32>;
    @compute @workgroup_size(1) fn main() {
      ${body}
    }`;
  const result = new Float32Array(count);
  new DustExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [result, inputs] });
  return result;
}
