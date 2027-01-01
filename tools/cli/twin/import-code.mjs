import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// source: MEASURED in Node 22 (1 January 2027), a module at a data: address stays as text several times over, 0.6 GB for the page and its workers
export async function importCode(code, before = () => {}) {
  const folder = mkdtempSync(join(tmpdir(), 'almagest-twin-')), file = join(folder, 'code.mjs'), url = pathToFileURL(file).href;
  try {
    writeFileSync(file, code);
    before(url);
    return await import(url);
  } finally { rmSync(folder, { recursive: true }); }
}
