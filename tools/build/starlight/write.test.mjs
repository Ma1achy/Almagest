import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { OUT, starlight } from './write.mjs';

it('carries the light of stars that the library of spectra gives today', async () => {
  expect(JSON.parse(JSON.stringify(await starlight())), 'run node tools/build/starlight/write.mjs').toEqual(JSON.parse(readFileSync(OUT, 'utf8')));
});
