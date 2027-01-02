import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { picturePath } from './picture-path';

afterEach(() => vi.unstubAllEnvs());

it('has no picture path unless an output folder is requested', () => {
  vi.stubEnv('ALMAGEST_PICTURES', undefined);
  expect(picturePath('CHECK.png')).toBeUndefined();
});

it('prepares a picture path inside the requested output folder', () => {
  const folder = mkdtempSync(join(tmpdir(), 'almagest-pictures-'));
  try {
    vi.stubEnv('ALMAGEST_PICTURES', folder);
    expect(picturePath('views/CHECK.png')).toBe(join(folder, 'views', 'CHECK.png'));
    expect(existsSync(join(folder, 'views'))).toBe(true);
  } finally {
    rmSync(folder, { recursive: true });
  }
});
