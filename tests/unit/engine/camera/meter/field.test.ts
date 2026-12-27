import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import shader from '../../../../../src/engine/camera/meter/auto-exposure-hist.wgsl?raw';
import bins from '../../../../../src/engine/camera/meter/bins.wgsl?raw';
import { AUTO_EXPOSURE_MIN_LOG2 } from '../../../../../src/engine/camera/optics';

// Exercise the shader's single-frame field reduction. Serialize the 4x4
// block contributions here so the interpreter needs no workgroup atomics.
function fieldMean(samples: number[]) {
  const code = `
    const AUTO_EXPOSURE_MIN_LOG2 = ${AUTO_EXPOSURE_MIN_LOG2}.0;
    @group(0) @binding(0) var<storage, read> samples: array<f32>;
    @group(0) @binding(1) var<storage, read_write> result: array<f32>;
    var<private> sh_counts: array<u32, 256>;
    fn wide_meter() -> bool { return false; }
    ${bins.slice(bins.indexOf('fn level_width'))}
    ${shader.slice(shader.indexOf('// A dark lane can cover'),shader.indexOf('fn level_percentile'))}
    @compute @workgroup_size(1)
    fn main() {
      for (var k=0u; k<${samples.length}u; k++) {
        let value = samples[k];
        let i = level_bin(value);
        sh_counts[64u+i] += 1u;
        if (i > 0u) { sh_counts[128u+i] += level_offset(value,i); }
      }
      result[0] = field_mean();
    }`;
  const result = new Float32Array(1);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, {
    0: [new Float32Array(samples),result],
  });
  return result[0]!;
}

it('meters extended light in linear flux and retains the area of a dark lane', () => {
  // 100 equal-area blocks. Trim two at each end, including the isolated star.
  const samples = [...Array(50).fill(0), ...Array(49).fill(8), 65536];
  expect(fieldMean(samples)).toBeCloseTo(4,5);
  expect(fieldMean(samples.reverse())).toBeCloseTo(4,5);
  expect(fieldMean([0,0,0])).toBe(0);
});

it('tracks uniform light within and across half-stop histogram bins', () => {
  for (const surface of [0.031, 0.032, 1.07, 1.39, 1.42, 550]) {
    expect(Math.abs(fieldMean([surface])/surface - 1)).toBeLessThan(.001);
  }
});
