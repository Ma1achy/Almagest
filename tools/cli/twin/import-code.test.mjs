import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { importCode } from './import-code.mjs';

it('runs code anew at each asking, by Node itself also in a test, and leaves no file', async () => {
  const at = [], code = Buffer.from('globalThis.__asked = (globalThis.__asked ?? 0) + 1; export const count = globalThis.__asked, self = import.meta.url;');
  try {
    const first = await importCode(code, url => { at.push(url); }), second = await importCode(code, url => { at.push(url); });
    expect([first.count, second.count]).toEqual([1, 2]);
    expect([first.self, second.self].map(url => url.split('/').at(-2))).toEqual(at.map(url => url.split('/').at(-2)));
    expect(at.map(url => existsSync(fileURLToPath(url)))).toEqual([false, false]);
  } finally { delete globalThis.__asked; }
});
