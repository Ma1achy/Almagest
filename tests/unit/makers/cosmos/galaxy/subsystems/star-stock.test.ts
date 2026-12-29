import { expect, it } from 'vitest';
import { Word, RADIATIVE_SPLAT_3D_FLOATS as stride } from '../../../../../../src/makers/cosmos/galaxy/types';
import { wordOf } from '../../../../../../src/universe/address';
import { SINGLE_STAR_LEVEL } from '../../../../../../src/session/galaxy/star';
import { VT_LEVEL_MAX, vtCellIndex } from '../../../../../../src/universe/web/lattice';
import { findPlace } from '../../../../../../src/app/measure/routes/places.dev';
import { FarStars } from '../../../../../../src/search/distance/far';
import type { StarCell, StellarBranches, TreeStar } from '../../../../../../src/makers/cosmos/galaxy/subsystems/stars/gives';
import { openCatalogue, keyOf } from '../../../../../../src/universe/catalogue';
import { valueOf } from '../../../../names/value';

function owner(branches: StellarBranches, star: TreeStar): StarCell {
  let cells = branches.cells;
  for (;;) {
    const node = cells.find(node => node.cell.every((n, i) => n === Math.floor(star.atPc[i]! / node.edgePc)))!;
    if (!node.children().length) return node;
    cells = node.children();
  }
}

it('accounts for the kept places in the same stellar volume as their drawing', () => {
  const { seed } = valueOf(findPlace('planet'));
  const far = new FarStars(openCatalogue({ seed }), seed);
  for (const id of ['planet', 'ground']) {
    const { where } = valueOf(findPlace(id));
    const field = valueOf(far.open(where.galaxy));
    const tree = valueOf(field.branches());
    const row = valueOf(field.read(where.star!.in));
    const leaf = owner(tree, row);
    const [level, x, y, z] = row.place;
    const block = valueOf(tree.block(level, x, y, z));
    console.log(id, row.address, 'block', block.count, block.massSun, block.lightLsunR,
      'leaf', leaf.level, leaf.count, leaf.massSun, leaf.lightLsunR);
    expect(leaf.stars().some(star => star.address === row.address)).toBe(true);
  }
});

it('includes every worker ring member in the leaves of the same tree', () => {
  const seed = 11;
  const home = { level: 10, cell: [263, 248, 270] as [number, number, number], path: [0] };
  const field = valueOf(new FarStars(openCatalogue({ seed }), seed).open(home));
  const tree = valueOf(field.branches());
  const ring = field.ring([.5, 0, 0], 0);
  expect(ring.length).toBeGreaterThan(0);
  let rejected = 0;
  for (let level = SINGLE_STAR_LEVEL; level <= VT_LEVEL_MAX; level++) {
    const x = vtCellIndex(.5, level);
    const points = field.refiner.cell(level, x, 0, 0);
    const words = new Uint32Array(points.buffer, points.byteOffset, points.length);
    const expected = valueOf(tree.block(level, x, 0, 0)).stars.filter(row => row.progenitorMassSun === undefined);
    const ids = Array.from({ length: points.length / stride }, (_, i) => words[i * stride + Word.seed_id]);
    expect(ids).toEqual(expected.map(row => wordOf(row.place)));
    rejected += field.refiner.candidates(level, x, 0, 0).length / stride - ids.length;
  }
  expect(rejected).toBeGreaterThan(0);
  const absent = ring.filter(star => {
    const row = valueOf(field.read(star.in));
    return !owner(tree, row).stars().some(other => other.address === row.address);
  });
  console.log(keyOf(home), 'ring', ring.length, 'absent', absent.length, absent[0]?.in);
  expect(absent.length).toBe(0);
});

it('distinguishes compact remnants from the living turnoff mass on the densest path', async () => {
  const { heaviestLivingMsun } = await import('../../../../../../src/makers/cosmos/galaxy/laws/structure/structures');
  const { HOME } = await import('../../../../../../src/session/universe');
  const seed = 1;
  const field = valueOf(new FarStars(openCatalogue({ seed }), seed).open(HOME));
  const tree = valueOf(field.branches());
  let cells = tree.cells;
  while (cells.length) {
    const node = cells.reduce((a, b) => a.count >= b.count ? a : b);
    cells = node.children();
    if (cells.length) continue;
    const heavy = node.stars().filter(s => s.massSun > heaviestLivingMsun(s.ageGyr));
    console.log(keyOf(HOME), 'above living limit', heavy.slice(0, 2));
    for (const star of heavy) {
      expect(star.progenitorMassSun).toBeGreaterThan(0);
      expect(valueOf(tree.star(star.address))).toEqual(star);
    }
  }
});
