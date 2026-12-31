import { expect, it } from 'vitest';
import { hoardPlaces } from './hoards.mjs';

const of = (text, file = 'src/makers/a/b.ts') => hoardPlaces(new Map([[file, text]])).map(({ key }) => key);

it('finds a map that a function fills and nothing empties', () => {
  expect(of('const made = new Map<string, number>();\nexport const read = (k: string) => { made.set(k, 1); };')).toEqual(['src/makers/a/b.ts: made']);
});
it('passes a map that is emptied, bounded by another, filled once, or not of a maker', () => {
  expect(of('const made = new Map();\nexport const read = k => { if (made.size > 9) made.clear(); made.set(k, 1); };')).toEqual([]);
  expect(of('const made = new Map();\nexport const read = k => putBounded(made, k, 1, 9);')).toEqual([]);
  expect(of('const made = new Map();\nfor (const k of LIST) made.set(k, 1);')).toEqual([]);
  expect(of('const made = new Map();\nexport const read = k => { made.set(k, 1); };', 'src/session/a.ts')).toEqual([]);
});
