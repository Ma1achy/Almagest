import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import { Table, withRows } from '../../src/engine/table';
import { HiiRows } from '../../src/photometric/volume/layout';
import { GlobuleRows } from '../../src/photometric/volume/pn-gpu';
import { HiiJobRows } from '../../src/photometric/volume/hii-gpu';
import { ShellJobRows } from '../../src/photometric/volume/remnant-gpu';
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

test('the jobs of the maps lie as the structs of their shaders do', () => {
  const struct = (file: string, name: string) => {
    const text = readFileSync(`src/shaders/photometric/volume/${file}.wgsl`, 'utf8'), i = text.indexOf(`struct ${name} {`), s = new WgslReflect(text.slice(i, text.indexOf('\n}', i) + 2)).structs[0]!;
    return { size: s.size, at: new Map(s.members.map((m: { name: string; offset: number }) => [m.name, m.offset / 4])) };
  };
  const hii = struct('hii-build', 'HiiJob'), H = HiiJobRows, shell = struct('remnant-build', 'RbJob'), S = ShellJobRows;
  expect([hii.size, shell.size]).toEqual([16 * H.rows, 16 * S.rows]);
  for (const [m, o] of [['centre', H.float('star')], ['pc', H.float('star', 'pc')], ['cloud', H.float('cloud')], ['q49', H.float('front')], ['d2g', H.float('front', 'd2g')], ['open_x', H.float('gas', 'openX')], ['level', H.float('gas', 'level')],
    ['n', H.float('grid', 'n')], ['sys', H.float('grid', 'system')], ['row_words', H.float('grid', 'rowWords')], ['giant_peak', H.float('grid', 'giantPeak')], ['giant', H.float('giant')], ['wide', H.float('more', 'wide')], ['_pw', H.float('more', 'craft')],
    ['spread', H.float('more', 'spread')], ['gk', H.float('gathers')], ['light', H.float('light')], ['blast', H.float('blast')], ['past', H.float('past')]] as const) expect(hii.at.get(m), m).toBe(o);
  for (const [m, o] of [['centre', S.float('centre')], ['axis', S.float('axis')], ['field', S.float('field')], ['phase', S.float('phase')], ['slope', S.float('phase', 'slope')], ['radius', S.float('size')], ['speed', S.float('size', 'speed')], ['kind', S.float('what')],
    ['step', S.float('what', 'step')], ['level', S.float('map')], ['shape', S.float('map', 'shape')], ['steps', S.float('map', 'steps')], ['m', S.float('map', 'front')], ['around', S.float('around')]] as const) expect(shell.at.get(m), m).toBe(o);
});
