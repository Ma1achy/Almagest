import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { OUT, galaxyFields } from './write.mjs';

it('names the fields of a galaxy that the scenarios give today', async () => {
  expect(await galaxyFields(), 'run node tools/build/change-fields/write.mjs').toEqual(JSON.parse(readFileSync(OUT, 'utf8')));
});
