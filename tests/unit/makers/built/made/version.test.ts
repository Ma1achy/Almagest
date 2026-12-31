import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { MADE_MAKER } from '../../../../../src/makers/built/made/core';

it('keeps its work under the name of the maker that made it', () => {
  const made = readFileSync(new URL('../../../../../src/makers/built/made/made.wasm', import.meta.url));
  expect(MADE_MAKER).toContain(createHash('sha256').update(made).digest('hex').slice(0, 12));
});
