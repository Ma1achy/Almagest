import { expect, it } from 'vitest';
import { casesInPart } from './cases';

const names = ['yard', 'coast', 'dawn', 'sail'];
const files = { './parts/dawn.test.ts': {}, './parts/yard.test.ts': {} };

it('covers the catalogue once in case order, including cases added between parts', () => {
  const part = (name: string) => casesInPart(names, files, `file:///parts/${name}.test.ts`);
  expect(part('yard')).toEqual(['yard', 'coast']);
  expect([...part('yard'), ...part('dawn')]).toEqual(names);
});

it('refuses a lost start, repeated boundary, unknown case or unlisted part', () => {
  expect(() => casesInPart(names, { 'dawn.test.ts': {} }, 'dawn.test.ts')).toThrow(/Start a single part at yard/);
  expect(() => casesInPart(names, { ...files, 'dawn.test.ts': {} }, 'yard.test.ts')).toThrow(/distinct case/);
  expect(() => casesInPart(names, { ...files, 'moon.test.ts': {} }, 'yard.test.ts')).toThrow(/moon part/);
  expect(() => casesInPart(names, files, 'sail.test.ts')).toThrow(/including sail/);
});
