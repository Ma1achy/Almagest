import { expect, it } from 'vitest';
import { mixedOperators } from './operators.mjs';

const pairs = body => mixedOperators(`fn f(a: u32, b: u32, c: bool, d: bool) -> u32 {\n  ${body}\n}`).map(({ pair }) => pair.join(' '));

it('finds operators that Chrome refuses to mix without parentheses', () => {
  expect(pairs('let x = a >> b & 15u;')).toEqual(['>> &']);
  expect(pairs('if (a == 0u || c && d) { return 0u; }')).toEqual(['|| &&']);
  expect(pairs('let x = a & b | 1u;')).toEqual(['& |']);
  expect(pairs('let x = a << b + 1u;')).toEqual(['<< +']);
});

it('lets through what reads one way only', () => {
  expect(pairs('let x = (a >> b) & 15u; let y = a + b * 2u; let z = c && (d || a < b); let p = array<vec2<f32>, 2>(); g(&x, a & 1u);')).toEqual([]);
});
