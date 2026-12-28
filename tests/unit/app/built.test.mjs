import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { newerThan } from '../../../tools/cli/session/newer.mjs';

it('finds a source file changed after the page was built, however deep', () => {
  const folder = mkdtempSync(join(tmpdir(), 'built-')), deep = join(folder, 'a', 'b'), file = join(deep, 'c.ts');
  mkdirSync(deep, { recursive: true });
  writeFileSync(file, '');
  utimesSync(file, 1000, 1000);
  expect(newerThan(folder, 2_000_000)).toBeUndefined();
  utimesSync(file, 3000, 3000);
  expect(newerThan(folder, 2_000_000)).toBe(file);
});
