import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { expect, it } from 'vitest';
import { WebTree } from '../../../../../src/engine/render/web/tree';
import { loadWeb } from '../../../../../src/session/flight/load.dev';
import { openCatalogue } from '../../../../../src/universe/catalogue/index';
import type { FarEntries, LatticeCell } from '../../../../../src/universe/interface';

setFlagsFromString('--expose-gc');
const collect = runInNewContext('gc') as () => void;
const heapBytes = () => { collect(); collect(); return process.memoryUsage().heapUsed; };

// source: 76,271 galaxies of seed 1 in 560 leaves (1 January 2027): 233 bytes of objects a galaxy with each part of a leaf kept, 37 without
const MOST_BYTES = 80;

it('holds the drawn web in few bytes of objects, since a page and its workers share 4 GB of them', () => {
  const tiles: [LatticeCell, FarEntries][] = [];
  loadWeb(openCatalogue(), 'bytes', () => 0, ({ level, cell }, rows) => { tiles.push([{ level, cell }, rows]); }, 20);
  const grown = () => {
    const tree = new WebTree();
    for (const [cell, rows] of tiles) tree.addTile(cell, rows);
    tree.ensureBuilt();
    for (const node of tree.nodes) tree.marksFor(tree.cellOf(node), 0);
    return tree;
  };
  grown();
  const trees = [grown(), grown(), grown()], { count } = trees[0]!, full = heapBytes();
  trees.length = 0;
  const each = (full - heapBytes()) / 3 / count;
  expect(count).toBeGreaterThan(5000);
  expect(each).toBeGreaterThan(0);
  expect(each).toBeLessThan(MOST_BYTES);
}, 120_000);
