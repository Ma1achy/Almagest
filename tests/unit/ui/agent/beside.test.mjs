import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { pngBytes } from '../../../../tools/cli/png.mjs';
import { besideFiles } from '../../../../tools/cli/inspect/beside.mjs';
import { comparePanels } from '../../../../src/ui/inspect/beside.dev';

const width = 32, height = 32;
const make = shape => Uint8Array.from({ length: width * height * 4 }, (_, index) => {
  const pixel = Math.floor(index / 4), x = pixel % width, y = Math.floor(pixel / width);
  return index % 4 === 3 || shape(x, y) ? 255 : 0;
});
const old = make((_x, y) => y >= 12 && y < 20);
const fresh = make((x, y) => (x - 16) ** 2 + (y - 16) ** 2 < 81);
const cloud = { width, height, data: fresh };
const stamp = { view: 'clouds', seed: 12, address: '10/261/230/254/0>13/0/0/0/16394>A1', moment: '0', camera: { atM: [0, 0, 0] }, exposure: { displayGain: 1 } };

it('names cloud growth as the first differing reading and refuses a different exposure', () => {
  const base = { picture: { width, height, data: old }, stamp, laws: [{ law: 'water', value: 2 }, { law: 'form', value: 'slab' }] };
  const shown = { picture: cloud, stamp, laws: [{ law: 'water', value: 2 }, { law: 'form', value: 'grown' }] };
  const compared = comparePanels(base, shown);
  expect(compared).toMatchObject({ ok: true, value: { conditions: { state: 'matched' }, firstLaw: { index: 1, old: { value: 'slab' }, new: { value: 'grown' } } } });
  expect(compared.value.scales.map(row => row.sizePx)).toEqual([1, 2, 4, 8]);
  expect(compared.value.scales.every(row => row.formRms > 0 && row.edges.change > 0)).toBe(true);
  expect(comparePanels(base, { ...shown, stamp: { ...stamp, exposure: { displayGain: 2 } } })).toMatchObject({ ok: false, error: { fields: ['exposure'] } });
});

it('writes a headless OLD and NEW sheet from saved cloud pictures', async () => {
  const directory = await mkdtemp(join(process.cwd(), '.beside-test-'));
  try {
    const oldFile = join(directory, 'slab.png'), newFile = join(directory, 'grown.png'), sheet = join(directory, 'clouds.html');
    await writeFile(oldFile, pngBytes(width, height, old, { channels: 4 }));
    await writeFile(newFile, pngBytes(width, height, fresh, { channels: 4 }));
    await writeFile(`${oldFile}.json`, JSON.stringify({ stamp }));
    await writeFile(`${newFile}.json`, JSON.stringify({ data: { capture: stamp } }));
    const result = await besideFiles({ view: 'clouds', old: oldFile, fresh: newFile, out: sheet });
    expect(result).toMatchObject({ ok: true, value: { conditions: { state: 'matched' }, firstLaw: { state: 'not in yet' }, summary: { panels: 2 } } });
    const html = await readFile(sheet, 'utf8');
    expect(html).toContain('<strong>OLD</strong>');
    expect(html).toContain('<strong>NEW</strong>');
    expect(html).toContain('Contrast at 8 px');
    expect(html.match(/data:image\/png;base64,/g)).toHaveLength(2);
  } finally { await rm(directory, { recursive: true }); }
});
