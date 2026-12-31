import { expect, it } from 'vitest';
import { mixedOperators } from './mixed.mjs';

it('finds the operators that Chrome refuses side by side, on the line where they meet', () => {
  expect(mixedOperators('fn a() {\n  let gone = edges >> AT & 15u;\n}')).toEqual({ line: 2, what: "a shift and '&'" });
  expect(mixedOperators('let gone = (r.gone >> quarter((x + 0.5) / N) & 1u) != 0u;')).toEqual({ line: 1, what: "a shift and '&'" });
  expect(mixedOperators('if (a == 0u ||\n b > 0.0 && c) {}')).toEqual({ line: 2, what: "'&&' and '||'" });
  expect(mixedOperators('let x = a | b & c;')).toEqual({ line: 1, what: "'&' and '|'" });
});

it('lets through what stands in parentheses or in an expression of its own', () => {
  for (const fine of ['let gone = (edges >> AT) & 15u;', 'if (a || (b && c)) {}', 'let v = f(a >> 8u, b & 255u);', 'let p = &data; let q = a >> 2u;',
    'let x: array<vec4<f32>, 4> = y; let z = a & b;', 'let k = a | b | c;', '// a >> b & c'])
    expect(mixedOperators(fine), fine).toBeUndefined();
});
