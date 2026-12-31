import { expect, it } from 'vitest';
import { WORLDS } from '../../../../src/makers/land/planet-sites/living/record';
import { WorldChains } from '../../../../src/session/things/chains';

it('learns how long a kind of world takes from its asking to its standing, and guesses before that', () => {
  const chains = new WorldChains(), wet = WORLDS.wet, dry = { ...wet, water: 0, pressure: 0, tectonics: undefined };
  const guessS = chains.waitS(wet);
  expect(guessS).toBeGreaterThan(1);
  chains.stood('a', 3);
  chains.began('a', wet, 10);
  chains.began('a', wet, 12);
  chains.stood('a', 18);
  chains.stood('a', 90);
  expect(chains.waitS(wet)).toBe(8);
  expect(chains.waitS(dry)).toBe(guessS);
  chains.began('b', wet, 100);
  chains.stood('b', 104);
  expect(chains.waitS(wet)).toBe(6);
});
