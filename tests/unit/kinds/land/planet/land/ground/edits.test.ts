import { expect, it } from 'vitest';
import { CELLS, STORE } from '../../../../../../../src/core/math/geometry/cube';
import { record } from '../../../../../../../src/core/tape/record.dev';
import { groundOfCell } from '../../../../../../../src/engine/run/fields/near';
import { pageOf } from '../../../../../../../src/kinds/land/planet/land/page/work';
import { sheet, world, type Land } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { WORLDS } from '../../../../../../../src/makers/land/planet-sites/living/record';
import { makeGroundTile } from '../../../../../../../src/names/place/ground-tile';
import { HOME } from '../../../../../../../src/universe/address/home';

const star = { seed: 101, at: [0, 0, 0], light: 1, age: 4.6, metals: 0, in: [2, 1, 2, 0, 4] } as const;
const ground = { face: 0, level: 1, i: 0, j: 0 };
const tile = makeGroundTile({ galaxy: HOME, star: { ...star, at: [...star.at], in: [...star.in] }, body: 'A1', ground },
  [{ x: CELLS + 1, y: CELLS + 1, deltaM: 7.25 }]);
const radiusM = 1737e3;
const land = { seed: 543, gravity: 1.6, oldestGyr: 3.5 };

it.each<Land>([land, { ...land, made: 'moon' }, { ...land, planet: WORLDS.wet }])('applies a change on the shared corner at every level', recipe => {
  const changed = { ...recipe, edits: [tile] };
  for (const level of [0, 1, 2]) {
    const center = CELLS / 2 * 2 ** level;
    const at = (l: Land) => sheet(world(l, radiusM), 0, level, center, center, 2, 1).h;
    const a = at(recipe), b = at(changed);
    expect(b[0]! - a[0]!).toBeCloseTo(7.25, 8);
    expect(b[1]! - a[1]!).toBeCloseTo(level === 2 ? 7.25 / 2 : 0, 8);
  }
  const height = (l: Land) => groundOfCell(l, radiusM, { frame: 'A1', level: 1, at: [0, 1, 1] }).relief([1, 0, 0]);
  expect(height(changed) - height(recipe)).toBeCloseTo(7.25, 8);
});

it('applies the edit before packing a made page and sampling a patch', () => {
  const read = (recipe: Land) => {
    const job = { ...ground, i: 1, j: 1, radiusM, land: recipe };
    const page = pageOf(job).page, patch = pageOf({ ...job, side: 4 }).page;
    if (!('midM' in page && 'heightM' in patch)) throw new Error('Expected a page and a patch');
    return [page.midM + page.height[2 * (STORE + 1)]!, patch.heightM[0]!];
  };
  const a = read({ ...land, made: 'moon' }), b = read({ ...land, made: 'moon', edits: [tile] });
  for (let i = 0; i < a.length; i++) expect(b[i]! - a[i]!).toBeCloseTo(7.25, 2);
});

it('adds the same edit at the true radius of a small body, through the finest metre scale', () => {
  const radiusM = 6000;
  const recipe: Land = { seed: 409, gravity: 0.004, oldestGyr: 4.4,
    small: { body: { seed: 409, massKg: 1e15, radiusM, dayS: 24000, ageGyr: 4.4, from: 'belt', icy: false }, stuff: 'S' } };
  const a = world(recipe, radiusM), b = world({ ...recipe, edits: [tile] }, radiusM);
  const { steps } = record(() => sheet(a, 0, 4, 512, 512, 3, 3));
  expect(steps.map(s => s.name)).toEqual(['shape', 'craters', 'wear: fine relief', 'made']);
  for (const level of [0, 4, 11, 16]) {
    const mid = CELLS / 2 * 2 ** level;
    const before = sheet(a, 0, level, mid, mid, 3, 3), after = sheet(b, 0, level, mid, mid, 3, 3);
    expect(after.h[0]! - before.h[0]!).toBeCloseTo(7.25, 8);
    expect(after.age).toEqual(before.age);
    expect(after.rubble).toEqual(before.rubble);
  }
});
