import { expect, it } from 'vitest';
// @ts-expect-error plain JavaScript, without types
import { against, filesOf, joined, partsOf } from '../../tools/checks/slop/promises.mjs';

const a = { file: 'a.ts', text: 'void one();' }, b = { file: 'b.ts', text: 'void two();' };
it('knows a place by its text, in whatever file', () => { expect(against([a, b], [b, { ...a, file: 'c.ts' }])).toEqual({ fresh: [], mended: [] }); });
it('names a new place, also a second one of the same text', () => { expect(against([a], [a, b, a])).toEqual({ fresh: [b, a], mended: [] }); });
it('names a mended one', () => { expect(against([a, b, a], [a])).toEqual({ fresh: [], mended: [b, a] }); });
it('gives each file of src to one part, and holds each part to its size', () => {
  const files: string[] = filesOf('.'), parts: string[][] = partsOf(files, (file: string) => file.length, 5000);
  expect(files).toContain('src/app/main.ts');
  expect(files.length).toBeGreaterThan(4000);
  expect(parts.flat()).toEqual(files);
  for (const part of parts) expect(part.reduce((bytes, file) => bytes + file.length, 0)).toBeLessThanOrEqual(5000);
  expect(partsOf(['big', 'small'], (file: string) => file === 'big' ? 9 : 1, 5)).toEqual([['big'], ['small']]);
});
it('fails when a part leaves a file out or reads it twice', () => {
  const part = (...names: string[]) => ({ files: names, found: names.map(file => ({ file })) });
  expect(joined(['a', 'b'], [part('a'), part('b')])).toEqual([{ file: 'a' }, { file: 'b' }]);
  expect(() => joined(['a', 'b'], [part('a')])).toThrow(/1 files were not read once.*b/);
  expect(() => joined(['a', 'b'], [part('a', 'b'), part('b')])).toThrow(/not read once/);
});
