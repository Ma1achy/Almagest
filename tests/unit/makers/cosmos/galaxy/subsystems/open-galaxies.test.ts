import { expect, it } from 'vitest';
import { universeFrame, type Vec3 } from '../../../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../../../src/engine/render/debug-picture/scene';
import { galaxyJobs } from '../../../../../../src/engine/render/web/galaxy-work';
import { WebTree } from '../../../../../../src/engine/render/web/tree';
import { STELLAR_POINT_FLOATS as stride, Word } from '../../../../../../src/makers/cosmos/galaxy/types';
import { DARK } from '../../../../../../src/engine/run/level/picture-error';
import { OpenGalaxies } from '../../../../../../src/session/galaxy/galaxies';
import { addressRow, keyOf, openCatalogue, webTileOf } from '../../../../../../src/universe/catalogue/index';
import { HOME } from '../../../../../../src/universe/address/home';
import type { LatticeCell } from '../../../../../../src/universe/interface';
import { steps, YEAR_S } from '../../../../../../src/universe/time/clock';
import { NONE } from '../../../../../../src/universe/common';
import { nowAt } from '../../../../../../src/universe/time/now';
import { galaxyIn } from '../../../../../../src/session/galaxy/frame';
import { valueOf } from '../../../../names/value';

it('opens the galaxy that has a number now, not the one that had it before its tile went', () => {
  const sky = openCatalogue({ seed: 1 }), tree = new WebTree([...HOME.cell]), galaxies = new OpenGalaxies(sky, universeFrame());
  const level = 12, middle = HOME.cell.map(c => Math.floor(c * 4 / 64)) as Vec3, filled: { key: LatticeCell; first: string }[] = [];
  for (let x = 0; filled.length < 2; x++) {
    const key = { level, cell: [middle[0] + x, middle[1], middle[2]] as Vec3 }, rows = sky.tileRows(key);
    if (rows.count) filled.push({ key, first: keyOf(addressRow(rows, 0)) });
  }
  const opens = (address: string) => {
    let number = 0;
    while (keyOf(addressRow({ address: tree.addressOf(number)! }, 0)) !== address) number++;
    galaxies.begin();
    expect(galaxies.open(tree, number, 20)).toBeUndefined();
    galaxies.make(0);
    expect(galaxies.open(tree, number, 20)!.address).toBe(address);
    return number;
  };
  const [before, after] = filled as [typeof filled[number], typeof filled[number]];
  tree.addTile(before.key, sky.tileRows(before.key));
  const number = opens(before.first);
  tree.dropTile(before.key);
  tree.addTile(after.key, sky.tileRows(after.key));
  expect(opens(after.first)).toBe(number);
});

it('gives the galaxy one is at its stars in a small window too, and only that one', () => {
  const sky = openCatalogue({ seed: 1 }), tree = new WebTree([...HOME.cell]), galaxies = new OpenGalaxies(sky, universeFrame());
  const level = 12, middle = HOME.cell.map(c => Math.floor(c * 4 / 64)) as Vec3, addresses: string[] = [];
  for (let x = 0; addresses.length < 2; x++) {
    const key = { level, cell: [middle[0] + x, middle[1], middle[2]] as Vec3 }, rows = sky.tileRows(key);
    if (rows.count) tree.addTile(key, rows);
    for (let i = 0; i < rows.count && addresses.length < 2; i++) addresses.push(keyOf(addressRow(rows, i)));
  }
  const numberOf = (address: string) => { let n = 0; while (keyOf(addressRow({ address: tree.addressOf(n)! }, 0)) !== address) n++; return n; };
  const [own, other] = addresses.map(numberOf) as [number, number];
  for (let round = 0; round < 6; round++) {
    galaxies.begin(addresses[0]);
    galaxies.open(tree, own, 20);
    galaxies.open(tree, other, 20);
    galaxies.make(1e6);
  }
  galaxies.begin(addresses[0]);
  expect(galaxies.open(tree, own, 20)?.stars).toBeTruthy();
  expect(galaxies.open(tree, other, 20)?.first).toBeTruthy();
  expect(galaxies.open(tree, other, 20)?.stars).toBeUndefined();
});

it('owes the stars of its own galaxy while a sunlit world fills the picture, and makes them once the eye looks into the dark', () => {
  const sky = openCatalogue({ seed: 1 }), tree = new WebTree([...HOME.cell]), galaxies = new OpenGalaxies(sky, universeFrame());
  const level = 12, middle = HOME.cell.map(c => Math.floor(c * 4 / 64)) as Vec3;
  let own = '';
  for (let x = 0; !own; x++) {
    const key = { level, cell: [middle[0] + x, middle[1], middle[2]] as Vec3 }, rows = sky.tileRows(key);
    if (!rows.count) continue;
    tree.addTile(key, rows);
    own = keyOf(addressRow(rows, 0));
  }
  let number = 0;
  while (keyOf(addressRow({ address: tree.addressOf(number)! }, 0)) !== own) number++;
  const rounds = (shows: typeof DARK) => {
    for (let round = 0; round < 4; round++) { galaxies.begin(own); galaxies.shows = shows; galaxies.open(tree, number, 20); galaxies.make(Infinity); }
    return galaxies.open(tree, number, 20)!;
  };
  const byDay = rounds({ ...DARK, whiteWm2Sr: 188 });
  expect(byDay.first).toBeDefined();
  expect(byDay.stars).toBeUndefined();
  expect(galaxies.waiting).toBe(0);
  expect(rounds(DARK).stars).toBeDefined();
});

it('opens the catalogue merger into first stars and then its full catalogue', () => {
  const sky = openCatalogue({ seed: 1 }), root = universeFrame();
  const address = { level: 11, cell: [582, 500, 509] as Vec3, path: [0] };
  const { record, params } = valueOf(galaxyIn(sky, root, address));
  expect(params.mergerActive).toBe(true);
  const tile = webTileOf(address, record.galaxy.halo), tree = new WebTree();
  const rows = sky.tileRows(tile), key = keyOf(address);
  tree.addTile(tile, rows);
  const number = Array.from({ length: rows.count }, (_, i) => i)
    .find(i => keyOf(addressRow({ address: tree.addressOf(i)! }, 0)) === key);
  expect(number).toBeDefined();
  expect(tree.lightSun[number!]).toBe(Math.fround(record.galaxy.seen.r));
  const galaxies = new OpenGalaxies(sky, root);
  galaxies.begin(key);
  expect(galaxies.open(tree, number!, 500)).toBeUndefined();
  galaxies.make(Infinity);
  const galaxy = galaxies.open(tree, number!, 500)!;
  expect(galaxy.frame.id).toBe(key);
  expect(galaxy.first?.catalogue).toBeGreaterThan(0);
  expect(galaxy.stars).toBeUndefined();
  expect(galaxies.waiting).toBe(1);
  galaxies.make(Infinity);
  expect(galaxy.stars?.catalogue).toBeGreaterThan(galaxy.first!.catalogue);
  expect(galaxies.waiting).toBe(0);

  const early = new FlatScene(), full = new FlatScene(), first = galaxy.first!, stars = galaxy.stars!;
  first.drawCatalogue(early, 0, first.catalogue);
  stars.drawCatalogue(full, 0, first.catalogue);
  const { words, stride: markStride } = early.marks;
  expect(full.marks.count).toBe(early.marks.count);
  expect(words.subarray(0, early.marks.count * markStride).every((word, i) => word === full.marks.words[i])).toBe(true);
  const places = new Set(Array.from({ length: early.marks.count }, (_, i) => early.marks.floats.slice(i * markStride, i * markStride + 3).join(',')));
  const records = stars.base.baseStars, ids = new Uint32Array(records.buffer), components = new Set<number>();
  for (let i = 0; i < records.length; i += stride) {
    if (places.has(records.subarray(i, i + 3).join(','))) components.add(ids[i + Word.seed_id]! >>> 24);
  }
  expect(components).toEqual(new Set([0, 1]));
  const light = stars.data.galaxies!.reduce((sum, part) => sum + part.ctx.params.intrinsicLum1e6LsunR, 0);
  expect(light / params.intrinsicLum1e6LsunR).toBeCloseTo(1, 12);

  const sooner = nowAt(NONE, steps(1e8 * YEAR_S));
  if (!sooner.ok) throw Error('A hundred million years on lies within the clock');
  galaxies.useEpoch(sooner.value);
  galaxies.begin(key);
  expect(galaxies.open(tree, number!, 500)).toBe(galaxy);
  galaxies.make(Infinity);
  expect(galaxies.open(tree, number!, 500)).toBe(galaxy);
  galaxies.make(Infinity);
  const later = galaxies.open(tree, number!, 500)!;
  expect(later).not.toBe(galaxy);
  expect(later.stars!.data.structureCtx.params.mStage).toBeGreaterThan(params.mStage!);
  const moved = new FlatScene();
  later.stars!.drawCatalogue(moved, 0, 1);
  expect(moved.marks.floats.slice(0, 3)).not.toEqual(early.marks.floats.slice(0, 3));
  for (const job of Object.values(galaxyJobs.jobs)) expect(job.key({ address: key, params, epoch: 'a' })).not.toBe(job.key({ address: key, params, epoch: 'b' }));
}, 60_000);
