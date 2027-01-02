import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { KNOWN, knownBy, knownIn } from '../../../../../src/session/inquiry/known';

it('names a known fault from what a tool says, and none for what is new', () => {
  const said: readonly (readonly [string, string])[] = [
    ["The ground of A1 is refused as a whole: Error: No job 'deposits' of 'stuffs'", 'job-under-old-card'],
    ['The ground of world moved by 1.29 m in the median from coarse to solved', 'stages-of-two-worlds'],
    ['The light was last laid 3 s ago without things: the pass was refused', 'laying-without-things'],
    ['oak casts shade and stands in depth but is not drawn', 'things-shaded-not-drawn'],
    ['12 rays gave light that is no number', 'light-no-number'],
    ['The wind of the climate of world stands at its most of 24 m/s over 9% of its places', 'wind-at-its-cap'],
    ['88 points of light are left out', 'list-full-in-silence'],
    ['render nothing draws and reckons nothing, yet took 176 ms', 'stall-taken-for-work'],
    ['galaxies left out of the picture, so the view volume shows nothing of it', 'level-left-out'],
    ['Newer matter, such as waters, air or clouds, has waited 120 s for the picture to take it', 'matter-at-the-door'],
    ['No pixel shows water, but 70% of the ground of Earth lies under it', 'sea-not-in-the-picture'],
  ];
  for (const [says, id] of said) expect(knownIn(says).map(fault => fault.id), says).toContain(id);
  expect(new Set(said.map(([, id]) => id)).size).toBe(KNOWN.filter(({ signs }) => signs.length).length);
  expect(knownIn('60 ground: 50 planet/relief is waiting for a hand')).toEqual([]);
  expect(knownIn('The moon is made of cheese')).toEqual([]);
});
it('finds a fault by its symptom in plain words', () => {
  expect(knownBy('the sea is white from orbit')[0]?.id).toBe('wind-at-its-cap');
  expect(knownBy('trees cast shade but cannot be seen')[0]?.id).toBe('things-shaded-not-drawn');
});
it('keeps for every fault a test that is there', () => {
  for (const { id, tests } of KNOWN) { expect(tests.length, id).toBeGreaterThan(0); for (const file of tests) expect(existsSync(file), `${id}: ${file}`).toBe(true); }
});
