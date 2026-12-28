import { expect, it } from 'vitest';
import { totals } from './totals.mjs';

it('counts thin worlds across all runners and rejects a missing or overlapping range', () => {
  const range = (first, last, thin) => ({ worlds: { first, last, thin: Array(thin).fill('thin') } });
  const left = range(1, 50, 12);
  expect(totals([range(51, 100, 6), left], true)).toEqual({ ok: true, value: { worlds: 100, thin: 18 } });
  expect(totals([left, range(51, 100, 7)], true).error.kind).toBe('thin');
  expect(totals([left, range(52, 100, 0)], true).error.kind).toBe('worlds');
  expect(totals([left, range(50, 100, 0)], true).error.kind).toBe('worlds');
});
