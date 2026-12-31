import { expect, it } from 'vitest';
import { blocksOf } from '../../../src/search/distance/catalogue';
import { FarStars } from '../../../src/search/distance/far';
import { openCatalogue } from '../../../src/universe/catalogue';
import { valueOf } from '../names/value';

it('lists the bright stars of a galaxy without keeping them, and the same as before', () => {
  const seed = 1, field = valueOf(new FarStars(openCatalogue({ seed }), seed).open({ level: 10, cell: [24, -26, -27], path: [0] }));
  const rows = valueOf(blocksOf(field, 'galaxy').block(0, 0, 0, 0)), { decoded } = field['draw'];
  expect(rows.count).toBeGreaterThan(1000);
  expect(decoded.has(field.bright)).toBe(false);
  const kept = field.candidates(0, 0, 0, 0);
  expect(rows.stars.map(star => [star.place, star.atPc, star.massSun, star.ageGyr, star.ironDex, star.lightLsunR]))
    .toEqual(kept.map(star => [star.in, star.at.map(x => x * field.unitPc), star.massSun, star.age, star.metals, star.light]));
});
