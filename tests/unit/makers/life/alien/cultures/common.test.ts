import { expect, it } from 'vitest';
import { common } from '../../../../../../src/makers/life/alien/cultures/common';
import { COMMON } from '../../../../../../src/makers/life/alien/cultures/make';
import recorded from '../../../../../../src/makers/life/alien/cultures/common.json';

it('preserves the common materials and parts', () => {
  expect(COMMON).toStrictEqual(recorded);
});

it.each(['refl', 'tran', 'emit'])('identifies a malformed %s colour by material', field => {
  const material = { refl: [1, 1, 1], [field]: [1, 1] };
  expect(() => common({ stuff: { sample: material }, things: {} })).toThrow(`Broken promise: expected three values for sample.${field}`);
});

it('names the design and variable when a nested range lacks an end', () => {
  const sample = { parts: [], vars: { height: [1, [2]] } };
  expect(() => common({ stuff: {}, things: { sample } })).toThrow('Broken promise: expected a pair for sample.height');
});
