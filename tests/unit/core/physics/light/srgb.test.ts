import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import srgbWgsl from '../../../../../src/engine/render/shaders/srgb.wgsl?raw';
import { REC709_LUMA, linearToSrgb, linearToSrgbScalar, rec709Luma, srgbToLinear, srgbToLinearScalar } from '../../../../../src/core/physics/light/srgb.twin';

const exactLinearToSrgb = (x: number) => {
  const v = Math.min(1, Math.max(0, x));
  return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
};
const exactSrgbToLinear = (x: number) => {
  const v = Math.min(1, Math.max(0, x));
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

it('matches IEC 61966-2-1 transfer and exact Rec.709 D65 luminance weights', () => {
  expect(REC709_LUMA[0]! + REC709_LUMA[1]! + REC709_LUMA[2]!).toBeCloseTo(1, 7);
  expect(rec709Luma([1, 1, 1])).toBeCloseTo(1, 7);
  expect(rec709Luma([1, 0, 0])).toBeCloseTo(0.212639006, 7);
  expect(rec709Luma([0, 1, 0])).toBeCloseTo(0.715168679, 7);
  expect(rec709Luma([0, 0, 1])).toBeCloseTo(0.072192315, 7);

  for (const x of [-0.1, 0, 0.001, 0.0031308, 0.0031309, 0.05, 0.18, 0.5, 1, 1.2]) {
    expect(linearToSrgbScalar(x)).toBeCloseTo(exactLinearToSrgb(x), 6);
    expect(srgbToLinearScalar(x)).toBeCloseTo(exactSrgbToLinear(x), 6);
    if (x >= 0 && x <= 1) expect(srgbToLinearScalar(linearToSrgbScalar(x))).toBeCloseTo(x, 6);
  }
  expect(linearToSrgb([0, 0.0031308, 0.5]).map(v => Math.fround(v)))
    .toEqual([0, 0.0031308, 0.5].map(linearToSrgbScalar));
  expect(srgbToLinear([0, 0.04045, 0.5]).map(v => Math.fround(v)))
    .toEqual([0, 0.04045, 0.5].map(srgbToLinearScalar));
});

it('matches the WGSL shader on an emulated chip', () => {
  const samples = [0, 0.002, 0.0031308, 0.04045, 0.18, 0.5, 1.0];
  const code = `${srgbWgsl}
@group(0) @binding(0) var<storage, read> input: array<f32>;
@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let x = input[id.x];
  let rgb = vec3f(x, x * 0.5, 1.0 - x);
  let enc = linear_to_srgb(rgb);
  out[id.x] = vec4f(linear_to_srgb_scalar(x), srgb_to_linear_scalar(x), rec709_luma(rgb), enc.y);
}`;
  const out = new Float32Array(4 * samples.length);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [samples.length, 1, 1], {
    0: { 0: new Float32Array(samples), 1: out },
  });
  samples.forEach((x, i) => {
    const rgb = [x, Math.fround(x * 0.5), Math.fround(1 - x)];
    expect(out[4 * i]).toBeCloseTo(linearToSrgbScalar(x), 6);
    expect(out[4 * i + 1]).toBeCloseTo(srgbToLinearScalar(x), 6);
    expect(out[4 * i + 2]).toBeCloseTo(rec709Luma(rgb), 6);
    expect(out[4 * i + 3]).toBeCloseTo(linearToSrgb(rgb)[1]!, 6);
  });
});
