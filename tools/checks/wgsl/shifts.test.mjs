import { expect, it } from 'vitest';
import { lostBits } from './shifts.mjs';

const lost = (body, before = '') => lostBits(`${before}\nfn f(a: u32) -> u32 {\n  ${body}\n}`).map(({ word, by }) => `${word} << ${by}`);

it('finds constants whose bits are shifted away, which Chrome refuses', () => {
  expect(lost('return a | (SAFE << 28u);', 'const SAFE = 2u | (64u << 4u);')).toEqual(['SAFE << 28']);
  expect(lost('return 16u << 28u;')).toEqual(['16u << 28']);
  expect(lost('return MASK << 1u;', 'const MASK: u32 = 0xffffffffu;')).toEqual(['MASK << 1']);
});

it('lets through constants that keep their bits, and what is known only when the shader runs', () => {
  expect(lost('return (a << 28u) | (15u << 28u) | (MARK << 16u);', 'const MARK = 0xffffu;')).toEqual([]);
  expect(lost('return u32(SIDE) + a; // 16u << 28u', 'const SIDE = 4.0;')).toEqual([]);
});
