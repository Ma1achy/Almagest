import { expect, it } from 'vitest';
import { withPart, type Mark } from '../../../../../src/engine/render/things/shader-part';

const part = (at: Partial<Record<Mark, string>>, module = '// mine') => ({ id: 'a test', module, at });
it('take a function\'s name, a line before the next, or the next line', () => {
  expect(withPart('// #wraps gas\nfn a(x: f32) -> f32 { return a_b(x); }\n', part({ gas: 'inner' }))).toBe('fn inner(x: f32) -> f32 { return a_b(x); }\n\n// mine');
  expect(withPart('  // #place noise_fade\n  let l = 1;\n', part({ noise_fade: 'one();\ntwo();' }))).toBe('  one();\n  two();\n  let l = 1;\n\n// mine');
  expect(withPart('  // #instead star_map_disc\n  let disc = 1;\n', part({ star_map_disc: 'let disc = 2;' }))).toBe('  let disc = 2;\n\n// mine');
});
it('are refused when they are wrong', () => {
  expect(() => withPart('fn a() {}\n', part({ gas: 'inner' }))).toThrow('lost the place "gas"');
  expect(() => withPart('// #wraps gsa\nfn a() {}\n', part({}))).toThrow('nobody knows'); expect(() => withPart('// #place gas\nfn a() {}\n', part({}))).toThrow('nobody knows');
  expect(() => withPart('// #wraps gas\nfn a() {}\n// #wraps gas\nfn b() {}\n', part({}))).toThrow('twice');
  expect(() => withPart('// #wraps gas\nlet a = 1;\n', part({ gas: 'inner' }))).toThrow('before a function');
  expect(() => withPart('// #wraps gas\n// #wraps star_bound\nfn b() {}\n', part({}))).toThrow('right before another');
});
