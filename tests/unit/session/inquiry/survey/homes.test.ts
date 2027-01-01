import { expect, it } from 'vitest';
import { HomeMoves, homeSays } from '../../../../../src/session/inquiry/survey/homes';

it('keeps when the home of the eye changed, and not its first', () => {
  let nowMs = 0;
  const homes = new HomeMoves(() => nowMs);
  for (const [atMs, address] of [[1, ''], [2, 'a'], [3, 'a'], [9, 'b']] as const) { nowMs = atMs; homes.see(address); }
  expect(homes.moves).toEqual([{ atMs: 2, from: '', to: 'a' }, { atMs: 9, from: 'a', to: 'b' }]);
  expect(homeSays(homes.moves[0]!, 'at 2 ms')).toBe('home changed at 2 ms from the web of galaxies to a');
});
