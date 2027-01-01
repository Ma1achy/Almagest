import { expect, it } from 'vitest';
import { askedShaders, shaderSites, unnamedSites } from './found.mjs';

const texts = source => shaderSites(source).map(({ text }) => text);

it('finds the text of every shader that a module gives the chip, in whatever way it is written', () => {
  expect(texts("d.createShaderModule({ label: 'a, b', code: srgb + '\\n' + own }); d.createShaderModule({ code: made('x', { y: [1, 2] }), label }); d.createShaderModule({ label, code });")).toEqual(["srgb + '\\n' + own", "made('x', { y: [1, 2] })", 'code']);
  expect(texts('d.createShaderModule({ code: `${erf}\\n${own(1, 2)}`, label })')).toEqual(['`${erf}\\n${own(1, 2)}`']);
});

it('lets a module hand out the very text that it gives the chip', () => {
  const made = askedShaders('/r').transform("const own = 'fn a() {}';\nexport const open = d => d.createShaderModule({ code: own });", '/r/src/own.gpu.ts');
  expect(made).toContain('export const shadersAskedHere = [() => (own)];');
  expect(askedShaders('/r').transform('export const a = 1;', '/r/src/a.ts')).toBeUndefined();
});

it('refuses a shader that no check compiles, a name that is gone and a text that is not there', () => {
  expect(unnamedSites(['a.ts code'], { 'a.ts code': ['one'] }, { one: '' })).toEqual([]);
  expect(unnamedSites(['a.ts code', 'b.ts code'], { 'a.ts code': ['one'] }, { one: '' })).toHaveLength(1);
  expect(unnamedSites([], { 'a.ts code': ['one'] }, { one: '' })).toHaveLength(1);
  expect(unnamedSites(['a.ts code'], { 'a.ts code': ['two'] }, { one: '' })).toHaveLength(1);
  expect(unnamedSites(['a.ts code'], { 'a.ts code': [] }, {})).toHaveLength(1);
});
