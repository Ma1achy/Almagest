import { expect, it } from 'vitest';
import list from '../../../../../src/makers/land/local-ground/kept.json';
import { keptOf, spotOf } from '../../../../../src/makers/land/local-ground/kept';

it('finds every kept place, with a camera or without one', () => {
  for (const [id, raw] of Object.entries(list)) {
    expect(spotOf(id), id).toEqual({ at: raw.at, level: raw.level });
    expect(keptOf(id).ok, id).toBe('eye' in raw);
  }
  expect(spotOf('nowhere')).toBeUndefined();
});
