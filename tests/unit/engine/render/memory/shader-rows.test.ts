import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Table, withRows } from '../../../../../src/core/memory/table';
import { HiiRows } from '../../../../../src/engine/render/volume/layout';
import { blocks } from '../../../../../tools/build/rows/blocks';

test('the shaders hold the row constants of today\'s declarations (else: node tools/build/rows/write.mjs)', () => {
  for (const [file, ...tables] of blocks) { const text = readFileSync(file, 'utf8'); expect(tables.reduce(withRows, text), file).toBe(text); }
});

test('rows of a region and regions on a span are both 12, and neither follows the other', () => {
  const read = (f: string) => readFileSync(`src/${f}.wgsl`, 'utf8'), rows = read('engine/render/volume/shaders/vt-traverse'), front = read('kinds/cosmos/nebula/shaders/hii-front');
  expect(HiiRows.rows).toBe(12);
  const more = withRows(rows, new Table('HII', { ...HiiRows.shape, added: ['a'] }));
  expect(more).toContain('const HII_ROWS: u32 = 13u;');
  expect(front).toContain('const HII_MAX: u32 = 12u;');
  expect(front).not.toMatch(/HII_MAX.*HII_ROWS|HII_ROWS.*HII_MAX/);
  const outside = (s: string) => s.replace(/\/\/ rows of HII[^]*?\/\/ end of the rows of HII/, '');
  expect(outside(more)).toBe(outside(rows));
});
