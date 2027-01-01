import { expect, it } from 'vitest';
import { lateKindOf, lateKinds, sayLate } from '../../../../../src/session/inquiry/survey/kinds';

it('tells all that is late by kind, so that the one body that is missing is not lost behind the pages of the ground', () => {
  const ground = Array.from({ length: 2870 }, (_, i) => `ground place-l-meadow/place-l-meadow>0/3/0/0/11/world/1/14/${i}/5462`);
  const names = [...ground, 'ground detail 1', 'ground detail 2', 'planet-air 10/273/448/247/0>8/12/3/0/17>A5', 'globes'];
  expect(lateKinds(names).map(({ kind, count }) => [kind, count])).toEqual([['ground', 2870], ['ground detail', 2], ['planet-air', 1], ['globes', 1]]);
  expect(sayLate(names)).toContain('planet-air 10/273/448/247/0>8/12/3/0/17>A5');
  expect(lateKindOf('web 6/-2/-1/1')).toBe('web');
});
