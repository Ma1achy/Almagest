// The named places of the march (volume/marks.ts): all there, each once, and a part that finds no place is refused.
import { expect, it } from 'vitest';
import source from '../../src/shaders/photometric/stellar-source.wgsl?raw';
import stars from '../../src/shaders/photometric/tile-cull-count.wgsl?raw';
import field from '../../src/shaders/photometric/dust-field.wgsl?raw';
import { MARKS, withPart, type Mark } from '../../src/photometric/volume/marks';
import { MARCH_WGSL } from '../../src/photometric/volume/march-wgsl';
import { SAMPLE_WGSL } from '../../src/photometric/volume/sample-wgsl';

const march = `${field}\n${SAMPLE_WGSL}\n${MARCH_WGSL}`, part = (at: Partial<Record<Mark, string>>, module = '// mine') => ({ id: 'a test', module, at });
it('stand once each, and the plain text keeps its code', () => {
  const names = [...`${march}\n${source}\n${stars}`.matchAll(/^[ \t]*\/\/ #(?:wraps|place|instead) (\w+)$/gm)].map(m => m[1]).sort();
  expect(names).toEqual(Object.keys(MARKS).sort());
  expect(withPart(march, part({}))).toBe(`${march}\n// mine`); expect(withPart(source, part({}))).toBe(`${source}\n// mine`); expect(withPart(stars, part({}))).toBe(`${stars}\n// mine`);
});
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
