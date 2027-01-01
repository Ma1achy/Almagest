import { expect, it } from 'vitest';
import { fallbackPlaces } from './fallbacks.mjs';

const found = body => fallbackPlaces(new Map([['src/a.ts', `export function a(read: Answer<number>) { ${body} }`]])).map(({ what }) => what);

it('finds a value that takes the place of a failure without a word', () => {
  expect(found('return read.ok ? read.value : 0;')).toEqual(['takes 0 where read failed']);
  expect(found('return !read.ok ? [] : [read.value];')).toEqual(['takes [] where read failed']);
  expect(found('if (!read.ok) return undefined; return read.value;')).toEqual(['takes undefined where read failed']);
});

it('allows a failure that is handed on or told', () => {
  expect(found('return read.ok ? succeeded(read.value) : read;')).toEqual([]);
  expect(found('if (!read.ok) tell(read.error); return read.ok ? read.value : 0;')).toEqual([]);
  expect(found('if (!read.ok) return failed(read.error); return read.value;')).toEqual([]);
});
