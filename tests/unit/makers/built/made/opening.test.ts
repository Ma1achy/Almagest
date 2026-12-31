import { expect, it } from 'vitest';
import { aboutScene, opening, placesOf, runsOf } from '../../../../../src/makers/built/made/core';

// source: src/makers/built/made/pictures.ts `moon`, with another sun so that no other test has opened it, and the smallest scene with a ground of its own
const MOON = 'craft moon id=moon-lander sunaz=-120 sunup=14', SEA = 'base sea';
const told = (line: string) => [aboutScene(line), placesOf(line), runsOf(line, 12000)];

it('rests while a scene opens, also when another opens between its rests, and makes the same scene', () => {
  const whole = [told(MOON), told(SEA)];
  let rests = 0;
  const both = [opening(MOON), opening(SEA)];
  while (both.map(one => one.next()).some(({ done }) => !done)) rests++;
  expect(rests).toBeGreaterThan(1);
  expect([told(MOON), told(SEA)]).toEqual(whole);
});
