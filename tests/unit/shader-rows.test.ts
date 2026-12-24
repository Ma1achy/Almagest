import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Table, withRows } from '../../src/engine/table';
import { HiiRows } from '../../src/photometric/volume/layout';
import { GlobuleRows } from '../../src/photometric/volume/pn-gpu';
import { blocks } from '../../tools/rows/blocks';

test('the shaders hold the row constants of today\'s declarations (else: node tools/rows/write.mjs)', () => {
  for (const [file, ...tables] of blocks) { const text = readFileSync(file, 'utf8'); expect(tables.reduce(withRows, text), file).toBe(text); }
});

test('rows of a region and regions on a span are both 12, and neither follows the other', () => {
  const read = (f: string) => readFileSync(`src/shaders/photometric/volume/${f}.wgsl`, 'utf8'), rows = read('vt-traverse'), front = read('hii-front');
  expect(HiiRows.rows).toBe(12);
  // One row more: the count of rows grows, the regions on a span stay, and no other line of the shader changes.
  const more = withRows(rows, new Table('HII', { ...HiiRows.shape, added: ['a'] }));
  expect(more).toContain('const HII_ROWS: u32 = 13u;');
  expect(front).toContain('const HII_MAX: u32 = 12u;');
  expect(front).not.toMatch(/HII_MAX.*HII_ROWS|HII_ROWS.*HII_MAX/);
  const outside = (s: string) => s.replace(/\/\/ rows of HII[^]*?\/\/ end of the rows of HII/, '');
  expect(outside(more)).toBe(outside(rows));
});

test('the counts that both sides of the globules need', () => {
  const pn = readFileSync('src/shaders/photometric/volume/pn-march.wgsl', 'utf8'), n = (name: string) => Number(new RegExp(`const ${name}: u32 = (\\d+)u;`).exec(pn)![1]);
  expect(GlobuleRows.at.list - GlobuleRows.at.cells).toBe(n('PN_CELLS') ** 2 / 4);
  expect(GlobuleRows.at.knots - GlobuleRows.at.list).toBe(n('PN_LISTED') / 4);
});
