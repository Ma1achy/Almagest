import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

/** A built core must not carry the folder it was built in: env!("CARGO_MANIFEST_DIR") in shipped code puts it there, whatever the flags. */
test('no built core holds a path of the machine that built it', () => {
  const root = new URL('../../src', import.meta.url).pathname;
  const cores = (readdirSync(decodeURIComponent(root), { recursive: true }) as string[]).filter((f) => f.endsWith('.wasm') && !f.includes('target/'));
  expect(cores.length).toBeGreaterThan(0);
  const home = new RegExp(['/Users', '/Volumes', '/home'].map((p) => `${p}/`).join('|'));
  expect(cores.filter((f) => home.test(readFileSync(join(decodeURIComponent(root), f), 'latin1')))).toEqual([]);
});
