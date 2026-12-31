import { expect, it } from 'vitest';
import numbers from '../../../../src/core/math/numbers.wgsl?raw';
import { able, runNative } from '../../helpers/native';

// source: WGSL 15.7.4.1, a log of a number from .5 to 2 may be wrong by 2^-21
const rough = numbers.replace(/\blog\(/g, 'rough_log(') + 'fn rough_log(x: f32) -> f32 { return log(x) - select(0.0, 4.76837158e-7, x >= 0.5 && x <= 2.0); }';
const ask = (code: string, line: string, of: readonly number[]) => [...runNative(`@group(0) @binding(0) var<storage, read> given: array<f32>;
@group(0) @binding(1) var<storage, read_write> told: array<f32>;
${code}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let x = given[id.x]; told[id.x] = ${line}; }`, [Float32Array.from(of), new Float32Array(of.length)], of.length)];

it.runIf(able)('gives the logarithm of one and a little more, never below nought, with the roughest log that a chip may have', () => {
  const xs = [0, 1e-30, 1e-9, 1e-7, 1e-5, 1e-3, .0199, .0201, .5, 3, 1e6];
  for (const code of [numbers, rough]) ask(code, 'log_one_plus(x)', xs).forEach((y, i) => { expect(y).toBeGreaterThanOrEqual(0); expect(Math.abs(y - Math.log1p(xs[i]!))).toBeLessThan(3e-5 * Math.log1p(xs[i]!) + 1e-38); });
});

it.runIf(able)('gives a normal draw a radius for every share, the least and the whole too', () => {
  const least = .5 / 2 ** 24, xs = [0, least, 1.5 / 2 ** 24, 1e-5, .1, .5, .979, .981, 1 - 2 ** -22, 1 - 2 ** -24, 1];
  for (const code of [numbers, rough]) ask(code, 'normal_radius(x)', xs).forEach((y, i) => { expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThan(7); if (i) expect(y).toBeCloseTo(Math.sqrt(-2 * Math.log(Math.fround(xs[i]!))), 4); });
});
