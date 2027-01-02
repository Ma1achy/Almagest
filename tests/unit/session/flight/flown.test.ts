import { expect, it } from 'vitest';
import { flyVisits } from '../../../../src/session/flight/flown';
import { valueOf } from '../../names/value';

const FIRST_COUNTED = {
  cold: { latePxS: 8093.4, holes: 6 },
  warm: { latePxS: 349.9, holes: 0 },
  reload: { latePxS: 8093.4, holes: 6 },
} as const;
const BUDGET = {
  cold: { latePxS: 3182, holes: 0 },
  warm: { latePxS: 5.3, holes: 0 },
  reload: { latePxS: 151.5, holes: 0 },
} as const;

const MOST_SWAPPED = 43;

it('flies from the web to the ground cold, warm and after a reload within the budget of lateness', async () => {
  const visits = valueOf(await flyVisits(1));
  for (const { makers, ...all } of visits) {
    console.log(JSON.stringify(all));
    for (const maker of makers) console.log('  ' + JSON.stringify(maker));
  }
  expect(visits.map(v => v.visit)).toEqual(['cold', 'warm', 'reload']);
  for (const { visit, latePxS, holes, lateAtRest, swapped } of visits) {
    expect(latePxS, visit).toBeLessThanOrEqual(BUDGET[visit].latePxS);
    expect(holes, visit).toBeLessThanOrEqual(BUDGET[visit].holes);
    expect(latePxS, visit).toBeLessThan(FIRST_COUNTED[visit].latePxS / 2);
    expect(lateAtRest, visit).toBe(0);
    expect(swapped.share, visit).toBeLessThanOrEqual(MOST_SWAPPED);
  }
}, 240_000);
