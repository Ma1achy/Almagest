import { expect, it } from 'vitest';
import { asText } from '../../../../src/ui/verbs.mjs';
import { encode } from '../../../../tools/look/artifacts.mjs';

it('refuses a function in an answer and says where it stands', () => {
  for (const text of [asText, encode]) expect(() => text({ rows: [{ id: 'a', make: () => 1 }] })).toThrow('The answer holds a function at make, beside id');
});
it('writes large, endless and packed numbers as text can hold them', () => {
  expect(asText({ big: 3n, far: Infinity, many: new Float32Array([1, 2]) })).toBe('{"big":"3","far":"Infinity","many":[1,2]}');
});
