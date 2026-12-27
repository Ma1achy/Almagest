import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { basename, dirname, join } from 'node:path';
import { expect, test } from 'vitest';

/** A built core must not carry the folder it was built in: env!("CARGO_MANIFEST_DIR") in shipped code puts it there, whatever the flags. */
test('no built core holds a path of the machine that built it', () => {
  const root = new URL('../../../src', import.meta.url).pathname;
  const cores = (readdirSync(decodeURIComponent(root), { recursive: true }) as string[]).filter((f) => f.endsWith('.wasm') && !f.includes('target/'));
  expect(cores.length).toBeGreaterThan(0);
  const home = new RegExp(['/Users', '/Volumes', '/home'].map((p) => `${p}/`).join('|'));
  expect(cores.filter((f) => home.test(readFileSync(join(decodeURIComponent(root), f), 'latin1')))).toEqual([]);
});

/** The hole's disc is the older way: its tests and tools hand it its bytes (kinds/black-hole/index.ts). Nothing of it is kept between visits. */
const OLDER = ['hole-disc.wasm'];
test('every built core comes in the one way (src/core/wasm.ts), under the version of its file', () => {
  const root = decodeURIComponent(new URL('../../../src', import.meta.url).pathname), all = readdirSync(root, { recursive: true }) as string[];
  for (const f of all.filter((x) => x.endsWith('.wasm') && !x.includes('target/') && !OLDER.includes(basename(x)))) {
    const made = createHash('sha256').update(readFileSync(join(root, f))).digest('hex').slice(0, 12), name = basename(f);
    const said = all.filter((x) => x.endsWith('.ts') && dirname(x) === dirname(f)).flatMap((x) => [...readFileSync(join(root, x), 'utf8').matchAll(/new URL\('\.\/([\w-]+\.wasm)', import\.meta\.url\), '([0-9a-f]{12})'[,)]/g)]).filter((m) => m[1] === name).map((m) => m[2]);
    expect(said, `${f}: declare it once with wasmCore, and write its version ${made}`).toEqual([made]);
  }
});
