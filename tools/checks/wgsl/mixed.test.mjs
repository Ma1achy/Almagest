import { expect, it } from 'vitest';
import { mixedOperators } from './mixed.mjs';

const body = text => `fn f(a: u32, b: u32, c: bool, d: bool) -> bool {\n  ${text}\n}`;

it('finds the mixes that Chrome refuses', () => {
  for (const planted of ['let x = a >> b & 15u;', 'let x = a & b | 1u;', 'let x = (a >> b & 1u) != 0u;', 'return c || d && c;', 'if (a == 0u || c && d) { }'])
    expect(mixedOperators(body(planted))?.line, planted).toBeDefined();
});

it('leaves what is written with parentheses, and types, alone', () => {
  for (const good of ['let x = (a >> b) & 15u;', 'let x = a | b | 1u;', 'return c || (d && c);', 'let x = (a & 1u) != 0u && (b >> 1u) == 0u;',
    'var x: array<vec2<f32>, 4>; let y = &x;', 'let x = f(a >> 1u, a & b);'])
    expect(mixedOperators(body(good)), good).toBeUndefined();
});
