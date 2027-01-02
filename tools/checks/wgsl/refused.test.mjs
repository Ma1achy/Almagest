import { expect, it } from 'vitest';
import { refusedPlaces, shaderTexts } from './refused.mjs';

it('finds what Chrome refuses in a shader, in a text of TypeScript, and two volumes on one number', () => {
  expect(refusedPlaces([['src/a.wgsl', 'let flags = left | A * u32(b) | c;']])).toHaveLength(1);
  const found = refusedPlaces([['src/b.ts', 'const one = 1;\nexport const code = `\nfn go(a: u32) -> u32 {\n  return a << 2u | ${one}u;\n}`;']]);
  expect(found).toHaveLength(1);
  expect(found[0]).toMatch(/^src\/b\.ts:4: /);
  expect(refusedPlaces([['src/c/part.ts', 'const a = { hookId: 8 };'], ['src/d/part.ts', 'const b = { hookId: 8 };']])).toHaveLength(1);
});

it('leaves bracketed shaders and the words of a page alone', () => {
  expect(refusedPlaces([['src/a.wgsl', 'let flags = left | (A * u32(b)) | c;'], ['src/b.ts', 'const says = `a | b * c`, path = `${a}/${b | c}`;']])).toEqual([]);
  expect(shaderTexts('src/b.ts', 'const says = `a | b * c`;')).toEqual([]);
});
