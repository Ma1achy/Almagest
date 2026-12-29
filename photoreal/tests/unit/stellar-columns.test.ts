import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { STELLAR_PATTERN_FLOATS } from '../../src/photometric/stellar-volume';
import common from '../../src/shaders/photometric/dust-volume-common.wgsl?raw';
import source from '../../src/shaders/photometric/stellar-source.wgsl?raw';

it('invalidates only columns whose local model or band words changed', () => {
  const code = [
    common.slice(0, common.indexOf('fn dv_index')),
    source.slice(source.indexOf('@group(0) @binding(0)'), source.indexOf('@group(0) @binding(2)')),
    source.slice(source.indexOf('struct ColumnKey'), source.indexOf('// Per column')),
  ].join('\n');
  const shader = new WgslParser().parse(code);
  const stride = 28 + STELLAR_PATTERN_FLOATS;
  const model = new Float32Array(4 * stride);
  const bands = new Uint32Array(128);
  const keys = new Uint32Array(4 * 58);
  const check = () => {
    new WgslExec(shader).dispatchWorkgroups('check_columns', 4, {
      0: { 0: model, 1: bands, 7: keys },
    });
    return [0, 1, 2, 3].map(i => keys[58 * i + 1]);
  };
  expect(check()).toEqual([1, 1, 1, 1]);
  expect(check()).toEqual([0, 0, 0, 0]);
  bands[32 + 31] = 0x3f800000;
  model[2 * stride + 27] = 8;
  model[4 * stride - 2] = 1;
  expect(check()).toEqual([0, 1, 1, 1]);
  bands[32 + 31] = 0x3f800001;
  model[12] = 3; // Rigid translation leaves the local integral invariant.
  bands[7] = 42; // Global maximum is not a population spectrum.
  expect(check()).toEqual([0, 1, 0, 0]);
  keys.fill(0); // Host invalidation on star map regeneration.
  expect(check()).toEqual([1, 1, 1, 1]);
});
