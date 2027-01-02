import { expect, it, vi } from 'vitest';
import * as structure from '../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { FarStars } from '../../../src/search/distance/far';
import { addressRow, NOW, openCatalogue } from '../../../src/universe/catalogue';
import { NONE } from '../../../src/universe/common';
import { nowIn } from '../../../src/universe/time/now';
import { valueOf } from '../names/value';

it('opens the cells of a galaxy once for all stars asked of it', () => {
  const sky = openCatalogue({ seed: 1 }), far = new FarStars(sky, 1), rows = sky.around(NOW.origin, 24, NOW, 1e11);
  const home = Array.from({ length: rows.count }, (_, i) => addressRow(rows, i)).find(g => g.path.length === 1)!;
  const record = valueOf(sky.recordNow(home, nowIn(NONE).eta)), stars = far.field(home)!.ring([0, 0, 0], 0).filter(star => star.in[0] > 0).slice(0, 5);
  expect(stars).toHaveLength(5);
  const build = vi.spyOn(structure, 'buildGalaxyStructureContext');
  for (const star of stars) expect(far.ofCell(record, star.in)?.star.massSun).toBe(star.massSun);
  expect(build).toHaveBeenCalledTimes(1);
});
