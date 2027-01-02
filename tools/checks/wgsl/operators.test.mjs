import { expect, it } from 'vitest';
import { mixedOperators, operatorPlaces } from './operators.mjs';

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

// source: resolve.wgsl and compose.wgsl of a825eb1ca and 122864598, two lines that naga took and that left the page black
it('names the place of a mark chosen by a product beside a bit operator', () => {
  const file = 'src/engine/render/picture/planted.wgsl', ok = 'pixel.flags &= ~(A | (B * u32(c)));', files = new Map([[file, `${ok}\npixel.flags &= ~(A | B * u32(c));\nlet f = left | A * u32(m) | T;`], ['tests/planted.wgsl', 'let x = a | b * c;']]);
  expect(operatorPlaces(files).map(({ rule, line }) => [rule, line])).toEqual([['mixed-operators', 2], ['mixed-operators', 3]]);
});
