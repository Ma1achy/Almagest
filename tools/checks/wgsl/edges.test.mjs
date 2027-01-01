import { expect, it } from 'vitest';
import { roughEdges } from './edges.mjs';

const calls = (body, name = 'a.wgsl') => roughEdges(`fn f(x: f32) -> f32 {\n  ${body}\n}`, name).map(({ line, call }) => `${line} ${call}`);

it('finds the calls that a chip may leave without a value', () => {
  expect(calls('return log(1.0 + x);')).toEqual(['2 log']);
  expect(calls('return log2(vec3f(1.0) + x).x;')).toEqual(['2 log2']);
  expect(calls('return sqrt(-2.0 * log(x));')).toEqual(['2 sqrt']);
  expect(calls('return acos(x) + asin(min(x, 1.0));')).toEqual(['2 acos', '2 asin']);
  expect(calls('return pow(1.0 - max(x, 0.0), 5.0);')).toEqual(['2 pow']);
});

it('lets through what always has a value, and the home of the helpers', () => {
  expect(calls('let a = log(x + 1e-9); let b = acos(clamp(x, -1.0, 1.0)); // log(1.0 + x)\n return pow(1.0 - x, 2.0) + sqrt(x);')).toEqual([]);
  expect(calls('return log(1.0 + x);', 'core/math/numbers.wgsl')).toEqual([]);
});
