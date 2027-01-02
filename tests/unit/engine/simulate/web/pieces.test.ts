import { expect, it } from 'vitest';
import { catalogueTile, catalogueTileSteps } from '../../../../../src/engine/simulate/web/work';
import { openCatalogue } from '../../../../../src/universe/catalogue';
import { TODAY } from '../../../../../src/universe/time/now';

it('rests between the fields above a first tile, and two tiles made by turns are the same as each alone', () => {
  const tiles = [{ level: 6, cell: [17, 8, -6] as const }, { level: 6, cell: [-9, 4, 3] as const }].map(({ level, cell }) => ({ level, cell: [...cell] as [number, number, number] }));
  const alone = tiles.map(tile => catalogueTile(openCatalogue({ seed: 1, fieldRoom: 90e6 }), tile, TODAY));
  const sky = openCatalogue({ seed: 1, fieldRoom: 90e6 }), works = tiles.map(tile => catalogueTileSteps(sky, tile, TODAY)), made: unknown[] = [];
  let before = 0, first = true;
  for (let left = works.length; left;) works.forEach((work, i) => {
    if (made[i]) return;
    const fields = sky.web.made, step = work.next(), more = sky.web.made - fields;
    expect(more, 'no piece makes two fields').toBeLessThan(2);
    if (more) first = false;
    if (first) before++;
    if (step.done) { made[i] = step.value; left--; }
  });
  expect(made).toEqual(alone);
  expect(before, 'the fields above the widest tile rest one by one too').toBeGreaterThan(2);
});
