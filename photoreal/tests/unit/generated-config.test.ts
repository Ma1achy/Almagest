import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import hashes from '../../src/photometric/generated/integrity.json';

describe('generated renderer configuration', () => {
  it.each(Object.entries(hashes))('matches the paired generator for %s', (path, digest) => {
    const bytes = readFileSync(new URL('../../' + path, import.meta.url));
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(digest);
  });
});
