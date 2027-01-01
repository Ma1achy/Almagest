import { expect, it } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { madeOnce } from './index';

it('shows a program to its neighbours only when it is whole, whoever makes it first and whether or not it can be made', () => {
  const dir = mkdtempSync(join(tmpdir(), 'made-once-')), place = join(dir, 'program');
  try {
    expect(() => madeOnce(place, join(dir, 'a'), own => { writeFileSync(own, 'half'); throw Error('no'); })).toThrow('no');
    expect(existsSync(place)).toBe(false);
    madeOnce(place, join(dir, 'b'), own => {
      writeFileSync(own, 'half');
      expect(existsSync(place)).toBe(false);
      madeOnce(place, join(dir, 'c'), other => { writeFileSync(other, 'whole'); });
      expect(readFileSync(place, 'utf8')).toBe('whole');
      writeFileSync(own, 'whole');
    });
    expect(readFileSync(place, 'utf8')).toBe('whole');
    madeOnce(place, join(dir, 'd'), () => { throw Error('made again'); });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
