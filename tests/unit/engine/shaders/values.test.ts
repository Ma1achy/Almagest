// The check's second reading (tools/moves/values.mjs): a number may become a name only if it is the same number.
import { expect, it } from 'vitest';
// @ts-expect-error plain JavaScript, without types
import { differences } from '../../../../tools/moves/text.mjs';
// @ts-expect-error plain JavaScript, without types
import { valued } from '../../../../tools/moves/values.mjs';

const say = (a: string, b: string): string[] => differences(a, b, valued);
const f = (body: string, before = '') => `${before}\nvar<private> rows: array<vec4f, 64>;\nfn g(x: u32) -> u32 { return x; }\nfn f(at: u32, y: f32, k: i32) -> f32 { ${body} }`;

it.each([
  ['an index', 'return rows[at + 12u].x;', 'return rows[at + LIGHT].x;', 'const LIGHT: u32 = 12u;'],
  ['an index without a type', 'return rows[3].x;', 'return rows[ROW].x;', 'const ROW = 3u;'],
  ['a sum of names', 'return rows[at + 14u].x;', 'return rows[at + BASE + STEP * 2u].x;', 'const STEP = 3u; const BASE = STEP + 5u;'],
  ['names in brackets', 'return rows[8u * at].x;', 'return rows[(A + B) * at].x;', 'const A = 3u; const B = 5u;'],
  ['a mask', 'if ((at & 256u) != 0u) { return y; } return 0.0;', 'if ((at & BIT) != 0u) { return y; } return 0.0;', 'const BIT = 1u << 8u;'],
  ['a hexadecimal number', 'return y * f32(at & 255u);', 'return y * f32(at & LOW);', 'const LOW = 0xFFu;'],
  ['a fraction', 'return y * 0.5;', 'return y * HALF;', 'const HALF: f32 = 5e-1;'],
  ['a number below zero', 'return select(y, 1.0, k == (-1));', 'return select(y, 1.0, k == NONE);', 'const NONE = -1;'],
  ['an argument', 'return f32(g(7u));', 'return f32(g(SEVEN));', 'const SEVEN = 7;'],
  ['a case', 'switch at { case 2u: { return y; } default: { return 0.0; } }', 'switch at { case TWO: { return y; } default: { return 0.0; } }', 'const TWO = 2u;'],
])('lets %s pass', (_w, a, b, names) => {
  expect(say(f(a), f(b, names))).toEqual([]);
  expect(say(f(b, names), f(a))).toEqual([]);
  // The same names with the last number changed.
  const wrong = names.replace(/(\d)(u?);$/, (_m, d: string, u: string) => `${(Number(d) + 1) % 10}${u};`).replace('0xFFu', '0xFEu');
  expect(wrong).not.toBe(names);
  expect(say(f(a), f(b, wrong)).join()).toContain('changed: fn f');
});
it.each([
  ['the other name', 'return rows[A].x;', 'return rows[B].x;'], ['another order of work', 'return y - 2.0 * 3.0;', 'return (y - 2.0) * 3.0;'],
  ['x / 2 * 3 worked out', 'return f32(at / 2u * 3u);', 'return f32(at / 6u);'], ['x - 2 + 3 worked out', 'return f32(at - 2u + 3u);', 'return f32(at - 5u);'],
  ['another type of a new value', 'let q = 3; return y;', 'let q = 3u; return y;'], ['a sum of fractions worked out', 'return y + 0.1 + 0.2;', 'return y + 0.3;'],
  ['a whole for a fraction', 'let q = 7 / 2; return y;', 'let q = 7.0 / 2.0; return y;'], ['another type of builtin argument', 'return f32(max(1, 2));', 'return f32(max(1u, 2u));'],
])('does not let %s pass', (_w, a, b) => { const names = 'const A = 1u; const B = 2u;'; expect(say(f(a, names), f(b, names)).join()).toContain('changed: fn f'); });
it('keeps its hands off a local name and a member', () => {
  const names = 'const A = 1u;';
  expect(say(f('let A = at; return rows[A].x;', names), f('let A = at; return rows[1u].x;', names)).join()).toContain('changed: fn f');
  expect(say('struct S { A: u32 }\nconst A = 1u;\nfn h(s: S) -> u32 { return s.A; }', 'struct S { A: u32 }\nfn h(s: S) -> u32 { return s.A; }')).toEqual([]);
});
it('sizes and bindings', () => {
  expect(say('@group(0) @binding(3) var<storage> a: array<u32, 24>;', 'const N = 4u * 6u; const AT = 3; @group(0) @binding(AT) var<storage> a: array<u32, N>;')).toEqual([]);
});
