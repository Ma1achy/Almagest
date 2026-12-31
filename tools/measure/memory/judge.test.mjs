import { expect, it } from 'vitest';
import { judge } from './judge.mjs';

const at = (view, takenMB, usedMB) => ({ view, takenMB, usedMB }), start = at('at the start', 500, 400);

it('passes a flight that fills and empties again', () => {
  expect(judge([start, at('a', 2500, 2000), at('a', 1800, 1500), at('b', 2600, 1600), at('c', 2000, 1400)]).pass).toBe(true);
});
it('names the place where three quarters are passed, where the page died, and a sum that climbs', () => {
  expect(judge([start, at('a', 3300, 3000)])).toMatchObject({ pass: false, says: expect.stringContaining('3300 MB taken at a') });
  expect(judge([start, at('a', 3000, 2900)], { ended: true })).toMatchObject({ pass: false, says: expect.stringContaining('died at a') });
  expect(judge([start, at('a', 1000, 900), at('b', 1300, 1200), at('c', 1600, 1500)])).toMatchObject({ pass: false, says: expect.stringContaining('900, 1200, 1500') });
});
