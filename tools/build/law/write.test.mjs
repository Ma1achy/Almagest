import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { LANDS, OUT, opened, written } from './write.mjs';

const folder = fileURLToPath(new URL('../../../' + OUT, import.meta.url));

it('has the chip’s side of each law as its TypeScript stands now', async () => {
  expect(readdirSync(folder).sort()).toEqual(LANDS.map(id => id + '.gen.wgsl').sort());
  const modules = await opened();
  for (const id of LANDS) expect(written(modules, id) === readFileSync(folder + id + '.gen.wgsl', 'utf8'), `${id}: run node tools/build/law/write.mjs`).toBe(true);
}, 120000);
