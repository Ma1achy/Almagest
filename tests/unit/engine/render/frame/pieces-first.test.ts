import { expect, it } from 'vitest';
import { PiecesFirst } from '../../../../../src/engine/render/frame/pieces-first';

it('lets a processor draw for one part in five while pieces are late, and at once when they are in', () => {
  const turn = new PiecesFirst();
  expect(turn.holds(9, 0)).toBe(false);
  turn.begin(0);
  expect(turn.holds(9, 5)).toBe(true);
  turn.end(100);
  expect(turn.holds(9, 499)).toBe(true);
  expect(turn.holds(0, 101)).toBe(false);
  expect(turn.holds(9, 501)).toBe(false);
});
