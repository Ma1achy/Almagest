import { expect, it } from 'vitest';
import { limitPlaces } from './limits.mjs';

const found = text => limitPlaces(new Map([['tests/unit/a.test.ts', text]])).map(p => p.what);
it('finds a private limit in every form a test takes, and lets longer ones stand', () => {
  expect(found("it('a', () => {}, 60_000);")).toEqual(['sets 60_000 ms']);
  expect(found("it.each([1])('a %i', async () => {}, 300000);")).toEqual(['sets 300000 ms']);
  expect(found('beforeAll(() => {}, 1000);')).toEqual(['sets 1000 ms']);
  expect(found("it('a', () => {}, 900000); it('b', () => { setTimeout(f, 20); });")).toEqual([]);
});
