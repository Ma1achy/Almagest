import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { FAMILIES, INDEX, LANDS, OUT, SHEETS, indexed, opened, sheets, written } from './write.mjs';

const folder = fileURLToPath(new URL('../../../' + OUT, import.meta.url)), unseen = text => text.replace(/^const LAW_FINEST_M = .*$/m, '');

it('has the chip’s side of each law as its TypeScript stands now', async () => {
  expect(readdirSync(folder).sort()).toEqual([INDEX, SHEETS, ...LANDS.map(id => id + '.gen.wgsl')].sort());
  expect(readFileSync(folder + INDEX, 'utf8')).toBe(indexed());
  const modules = await opened();
  expect(readFileSync(folder + SHEETS, 'utf8') === sheets(modules, await opened('screen')), 'run node tools/build/law/write.mjs').toBe(true);
  for (const id of LANDS) {
    const law = written(modules, id);
    expect(law === readFileSync(folder + id + '.gen.wgsl', 'utf8'), `${id}: run node tools/build/law/write.mjs`).toBe(true);
    for (const other of FAMILIES[id]) expect(unseen(written(modules, other)) === unseen(law), `${other} has a law of its own`).toBe(true);
  }
}, 240000);
