import { expect, it } from 'vitest';
import { handCount } from '../../../../../src/core/workers/cores';
import { handsOf } from '../../../../../src/engine/run/jobs/crew';

it('gives the page and its frame worker together the hands that the cores leave', () => {
  for (const mobile of [false, true]) for (const cores of [1, 2, 3, 4, 6, 8, 11, 24]) {
    const both = handCount(cores, mobile), page = handsOf('page', both), frame = handsOf('frame worker', both);
    expect(page, `${cores} cores`).toBeGreaterThan(0);
    expect(frame, `${cores} cores`).toBeGreaterThanOrEqual(Math.min(page, both));
    expect(page + frame, `${cores} cores`).toBe(Math.max(2, both));
  }
  expect(['page', 'frame worker'].map(owner => handsOf(owner as 'page', handCount(11, false)))).toEqual([2, 5]);
});
