import { expect, it } from 'vitest';
import { bareCallPlaces } from './bare-calls.mjs';

const LAW = ['src/core/math/vec.ts', 'export function unit(a: V, length = magnitude(a)): V { return a; }\nexport const turn = (a: V, by?: number) => a;\nexport const len = (a: V) => 1;\nexport const add = (a: V, b: V) => a;'];
const of = text => bareCallPlaces(new Map([LAW, ['src/makers/a/b.ts', text]])).map(({ line, what }) => [line, what]);

it('finds a law with an optional second argument that is handed bare to a list', () => {
  expect(of('const a = 1;\nconst b = list.map(unit);')).toEqual([[2, 'hands unit bare to a list']]);
  expect(of('const b = [\n  1,\n].flatMap(turn, 3);')).toEqual([[3, 'hands turn bare to a list']]);
});
it('passes one that is called for each, one that takes a single argument or two, and another name', () => {
  for (const text of ['list.map(a => unit(a));', 'list.map(len);', 'list.map(add);', 'list.map(unity);', 'unit(list.map(len));']) expect(of(text)).toEqual([]);
});
