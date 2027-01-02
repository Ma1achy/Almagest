import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makers, OPENING, OUT } from './write.mjs';

it('offers the stars and galaxies that the laws give today', { timeout: 240000 }, async () => {
  const { offered, offeredStars } = await makers();
  const kept = JSON.parse(readFileSync(OUT, 'utf8')), one = offeredStars().filter(({ address }) => address.startsWith('10/35/'));
  expect(one).toHaveLength(1);
  const now = offered(one);
  expect(Object.keys(now)).toHaveLength(2);
  for (const [name, value] of Object.entries(now)) expect(JSON.parse(value), 'run node tools/build/offered/write.mjs').toEqual(kept[name]);
});

it('offers for the opening the galaxy and the lands of the known worlds that the laws give today', { timeout: 240000 }, async () => {
  const kept = JSON.parse(readFileSync(OPENING, 'utf8')), now = await (await makers()).offeredOpening();
  expect(Object.keys(now).sort(), 'run node tools/build/offered/write.mjs').toEqual(Object.keys(kept));
  expect(Object.keys(now).filter(name => name.includes('|land|'))).toHaveLength(4);
  for (const [name, value] of Object.entries(now)) expect(JSON.parse(value), name).toEqual(kept[name]);
});
