import { expect, it } from 'vitest';
import { missingBrackets } from './brackets.mjs';

const lines = text => missingBrackets(text).map(({ line }) => line);

it('finds operators that WGSL does not bind to one another', () => {
  expect(lines('let gone = page.edges >> AT & 15u;')).toEqual([1]);
  expect(lines('\nif (a == 0u || b > 0.0 && c != 0u) { return; }')).toEqual([2]);
  expect(lines('let x = a & b == 0u;')).toEqual([1]);
  expect(lines('let x = a << b + 1u;')).toEqual([1]);
  expect(lines('let x = a & b | c;')).toEqual([1]);
});

it('leaves bracketed, unary and template uses alone', () => {
  expect(lines(`let gone = (page.edges >> AT) & 15u; if (a == 0u || (b > 0.0 && c != 0u)) { return; }
    var a: array<vec4<f32>>; let p = &a; let q = -a * -b; f(&a, *p + 1.0); let s = x >> 4u == 2u; let t = a & b & c;
    @group(0) @binding(1) var<storage, read> rows: array<vec4<f32>>; let i = vec2<u32>(a >> 1u, b & 3u);`)).toEqual([]);
});
