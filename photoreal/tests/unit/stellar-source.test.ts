import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { STELLAR_PATTERN_FLOATS } from '../../src/photometric/stellar-volume';
import common from '../../src/shaders/photometric/dust-volume-common.wgsl?raw';
import source from '../../src/shaders/photometric/stellar-source.wgsl?raw';

it('rebuilds only the integrals of a system whose local model changed', () => {
  const code = [
    common.slice(0, common.indexOf('fn dv_index')),
    source.slice(source.indexOf('@group(0) @binding(0)'), source.indexOf('@group(0) @binding(1)')),
    source.slice(source.indexOf('struct ModelKey'), source.indexOf('var<workgroup> volumes')),
  ].join('\n');
  const shader = new WgslParser().parse(code);
  const stride = 28 + STELLAR_PATTERN_FLOATS;
  const model = new Float32Array(4 * stride);
  const keys = new Uint32Array(4 * 34);
  const check = () => {
    new WgslExec(shader).dispatchWorkgroups('check_model', 4, {
      0: { 0: model, 7: keys },
    });
    return [0, 1, 2, 3].map(i => keys[34 * i + 1]);
  };
  expect(check()).toEqual([1, 1, 1, 1]);
  expect(check()).toEqual([0, 0, 0, 0]);
  model[2 * stride + 27] = 8;
  model[4 * stride - 2] = 1;
  expect(check()).toEqual([0, 0, 1, 1]);
  model[12] = 3; // Rigid translation leaves the local integral invariant.
  expect(check()).toEqual([0, 0, 0, 0]);
  keys.fill(0); // Host invalidation on star map regeneration.
  expect(check()).toEqual([1, 1, 1, 1]);
});
