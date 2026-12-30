import { expect, it } from 'vitest';
import galaxy from '../../../../../../../src/makers/cosmos/galaxy/laws/plug';
import stars from '../../../../../../../src/makers/cosmos/galaxy/subsystems/stars/plug';
import type { TreeStar } from '../../../../../../../src/makers/cosmos/galaxy/subsystems/stars/gives';
import { nextTurn } from '../../../../../../../src/core/workers/turn';
import { numberOf, readNumber } from '../../../../../../../src/names/number';
import { Finder, SEARCH_BATCH } from '../../../../../../../src/search/find/match';
import { FarStars, resolveStar } from '../../../../../../../src/search/distance/far';
import { catalogueStar } from '../../../../../../../src/search/distance/reading';
import ages from '../../../../../../../src/session/ages/plug';
import { facesFor } from '../../../../../../../src/session/plug/faces';
import { addressRow, keyOf, NOW, openCatalogue } from '../../../../../../../src/universe/catalogue';
import { NONE } from '../../../../../../../src/universe/common';
import { valueOf } from '../../../../../names/value';

const moment = 0n;

for (const seed of [1, 11, 29]) {
  const sky = openCatalogue({ seed });
  const far = new FarStars(sky, seed);
  const finder = new Finder(sky, seed, async (galaxy, star) => far.star(galaxy, star));
  const take = facesFor([galaxy, stars, ages], { seed, how: NONE });
  const rows = sky.around(NOW.origin, 24, NOW, 1e11);
  const galaxies = Array.from({ length: rows.count }, (_, i) => addressRow(rows, i)).filter(g => g.path.length === 1).slice(0, 20);
  it('has twenty distinct galaxy addresses for seed ' + seed, () => {
    expect(new Set(galaxies.map(keyOf)).size).toBe(20);
  });
  for (const home of galaxies) it('agrees on a thousand stars for seed ' + seed + ' in ' + keyOf(home), async () => {
    const address = keyOf(home);
    await nextTurn();
    const field = valueOf(far.open(home));
    await nextTurn();
    const tree = valueOf(await valueOf(await take(stars)('star-tree')).of({ address, moment }));
    await nextTurn();
    const history = valueOf(await take(ages)('ages'));
    const branches = tree.branches!;
    const sample = new Map<string, TreeStar>();
    function add(row: TreeStar) {
      if (sample.has(row.address)) expect(row).toEqual(sample.get(row.address));
      else sample.set(row.address, row);
    }
    for (const group of branches.clusters.slice(0, 4)) {
      add(valueOf(group.member(0)));
      add(valueOf(group.member(group.count - 1)));
    }
    let node = branches.cells[0]!;
    while (node.children().length) node = node.children().reduce((a, b) => a.count > b.count ? a : b);
    for (const row of node.stars().slice(0, 100)) add(row);
    for (const row of tree.near([0, 0, 0], 2, 20)) add(row as TreeStar);
    for (const star of field.ring([0, 0, 0], 0).slice(0, 400)) add(catalogueStar(address, field.unitPc, star));
    for (const star of field.block(0, 0, 0, 0)) {
      if (sample.size === 1000) break;
      add(catalogueStar(address, field.unitPc, star));
    }
    expect(sample.size).toBe(1000);
    for (const [i, row] of Array.from(sample.values()).reverse().entries()) {
      if (i % SEARCH_BATCH === 0) await nextTurn();
      const number = numberOf({ galaxy: home, star: { in: row.place } })!;
      expect(readNumber(number)).toEqual({ galaxy: home, star: row.place });
      const star = valueOf(field.lookup(row.place));
      expect(star.massSun).toBe(row.massSun);
      const visit = resolveStar({ seed, moment, where: { galaxy: home, star } }, sky, NONE);
      expect(catalogueStar(address, field.unitPc, visit!)).toEqual(row);
      expect(catalogueStar(address, field.unitPc, star)).toEqual(row);
      expect(valueOf(branches.star(row.address))).toEqual(row);
      if (row.lightLsunR > 0) {
        const hits = [];
        for await (const hit of finder.ask(number)) if ('where' in hit) hits.push(hit);
        expect(hits[0]?.number, row.address).toBe(number);
        expect(catalogueStar(address, field.unitPc, hits[0]!.where.star!)).toEqual(row);
      }
      const dated = valueOf(await history.of({ address: row.address, moment }));
      expect(dated.catalogue).toEqual(row);
      expect(dated.ageGyr).toBe(row.ageGyr);
    }
  });
}
