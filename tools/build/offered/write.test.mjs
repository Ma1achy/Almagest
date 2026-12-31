import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { bundle } from '../../cli/twin/bundle.mjs';
import { OUT } from './write.mjs';

it('offers the stars and galaxies that the laws give today', { timeout: 240000 }, async () => {
  const { offered, offeredStars } = await bundle(`export * from ${JSON.stringify(fileURLToPath(new URL('./make.ts', import.meta.url)))};`, {});
  const kept = JSON.parse(readFileSync(OUT, 'utf8')), one = offeredStars().filter(({ address }) => address.startsWith('10/35/'));
  expect(one).toHaveLength(1);
  const now = JSON.parse(JSON.stringify(offered(one)));
  expect(Object.keys(now)).toHaveLength(2);
  for (const [name, value] of Object.entries(now)) expect(value, 'run node tools/build/offered/write.mjs').toEqual(kept[name]);
});
