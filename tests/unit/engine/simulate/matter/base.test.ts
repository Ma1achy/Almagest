import { expect, it } from 'vitest';
import { matterOf } from '../../../../../src/core/physics/matter/base.twin';
import { materialRow, NONE } from '../../../../../src/core/physics/matter/types';

it('starts a surface with its own mixture and the decoded physical thickness', () => {
  const row = materialRow({ sub: [4, 3, 2, 1], share: [.1, .2, .3, .4], thickM: .0003, film: 5, filmUm: .4 });
  const surface = matterOf(row, [0, 1, 0]);
  expect(surface).toEqual({
    sub: row.sub, share: row.share, n: [0, 1, 0], rough: row.rough,
    kelvin: 0, shade: 1, open: 1, wet: 0, film: row.film, filmUm: row.filmUm,
    thickM: row.thickM, below: NONE, lamp: [0, 0],
  });
  expect(surface.sub).not.toBe(row.sub);
  expect(surface.share).not.toBe(row.share);
});
