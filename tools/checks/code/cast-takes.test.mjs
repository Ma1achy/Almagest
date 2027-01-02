import { expect, it } from 'vitest';
import { castTakes } from './cast-takes.mjs';

const of = (text, file = 'tests/unit/a/b.test.ts') => castTakes(new Map([[file, text]])).map(({ key, line }) => `${key}:${line}`);

it('finds each cast of stand-ins, also one that goes by unknown', () => {
  expect(of('const a = f as Take;\nconst b = (async () => 1) as unknown as Take;')).toEqual(['unit/a/b.test.ts:1', 'unit/a/b.test.ts:2']);
});
it('passes a typed take, another type, a word in a text, the source and the one home', () => {
  expect(of('const a: Take = f, b = g as Taken, c = "x as Take";')).toEqual([]);
  expect(of('const a = f as Take;', 'src/session/a.ts')).toEqual([]);
  expect(of('const a = f as Take;', 'tests/unit/names/stand-in.ts')).toEqual([]);
});
