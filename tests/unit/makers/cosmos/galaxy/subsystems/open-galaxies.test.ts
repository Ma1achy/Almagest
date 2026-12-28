import { expect, it } from 'vitest';
import { universeFrame, type Vec3 } from '../../../../../../src/core/physics/frames/coordinates';
import { WebTree } from '../../../../../../src/engine/render/web/tree';
import { OpenGalaxies } from '../../../../../../src/session/galaxy/galaxies';
import { addressRow, keyOf, openCatalogue } from '../../../../../../src/universe/catalogue/index';
import { HOME } from '../../../../../../src/universe/address/home';
import type { LatticeCell } from '../../../../../../src/universe/interface';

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
}, 120000);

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
}, 240000);
