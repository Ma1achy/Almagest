import { readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { places, read } from '../rules.mjs';
import { groupFaults, makerPlaces } from './groups.mjs';

it.each(['makers', 'kinds'])('keeps the five groups directly under src/%s', layer => {
  const entries = readdirSync('src/' + layer, { withFileTypes: true });
  expect(entries.map(entry => entry.name).sort()).toEqual(['built', 'cosmos', 'land', 'life', 'shared']);
  expect(groupFaults(layer, entries)).toEqual([]);
  expect(groupFaults(layer, entries.slice(1))).toHaveLength(1);
  for (const name of ['extra', 'loose.ts']) {
    const added = { name, isDirectory: () => name === 'extra' };
    expect(groupFaults(layer, [...entries, added])).toEqual([expect.stringContaining('Move src/' + layer + '/' + name)]);
  }
});

it('keeps the actual cosmos makers independent of life and construction', () => {
  expect(makerPlaces(read('.'))).toEqual([]);
});

it.each([
  ['star.ts', "import type { Leaf } from '../../life/tree/leaf'"],
  ['star.ts', "export * from '@engine/makers/built/ship/hull'"],
  ['star.ts', "import('../../life/tree/leaf')"],
  ['star.ts', "import.meta.glob('../../built/*/*.ts')"],
  ['star.ts', "import.meta.glob(['../../built/*/*.ts', '!./*.ts'])"],
  ['star.wgsl', '// #import ../../life/tree/leaf.wgsl'],
])('rejects %s with %s', (name, source) => {
  const file = 'src/makers/cosmos/sun/' + name;
  const files = new Map([[file, source], ['src/makers/life/tree/leaf.ts', ''], ['src/makers/life/tree/leaf.wgsl', ''], ['src/makers/built/ship/hull.ts', '']]);
  expect(places(files).filter(f => f.rule === 'cosmos')).toMatchObject([{ file, line: 1 }]);
});

it('allows other maker groups to work together', () => {
  const files = new Map([
    ['src/makers/cosmos/sun/star.ts', "import '../../shared/light/ray'"],
    ['src/makers/shared/light/ray.ts', ''],
    ['src/makers/life/tree/leaf.ts', "import '../../cosmos/sun/star'"],
    ['src/makers/built/ship/hull.ts', "import '../../life/tree/leaf'"],
  ]);
  expect(makerPlaces(files)).toEqual([]);
});

it('keeps kinds apart within and across groups and permits their own parts', () => {
  const file = 'src/kinds/life/tree/leaves/draw.ts';
  const files = new Map([
    [file, "import '../world'; import '../../fern/world'; import '../../../land/rock/world'; import '../../../shared/drawing/skin'"],
    ['src/kinds/life/tree/world.ts', ''], ['src/kinds/life/fern/world.ts', ''],
    ['src/kinds/land/rock/world.ts', ''], ['src/kinds/shared/drawing/skin.ts', ''],
  ]);
  expect(places(files).filter(f => f.rule === 'kinds').map(f => f.what).sort()).toEqual(['imports fern/world.ts', 'imports rock/world.ts']);
});

it.each(['@engine/kinds/land/reef/world', '/src/kinds/land/reef/world'])('keeps matching folder names in different groups apart through %s', path => {
  const files = new Map([
    ['src/kinds/life/reef/read.ts', "import type { Rock } from '" + path + "'"],
    ['src/kinds/land/reef/world.ts', ''],
  ]);
  expect(places(files).filter(f => f.rule === 'kinds')).toMatchObject([{ line: 1, what: 'imports reef/world.ts' }]);
});
