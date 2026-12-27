import { transform } from 'esbuild';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const plugFiles = root => readdirSync(join(root, 'src'), { recursive: true }).map(String)
  .filter(file => /(^|[\\/])plug\.ts$/.test(file)).map(file => join(root, 'src', file));

/** The cards of all systems without a build: a card imports nothing but types, so that its text alone is enough. */
export async function readPlugs(root = fileURLToPath(new URL('..', import.meta.url))) {
  const cards = await Promise.all(plugFiles(root).map(async file => {
    const { code } = await transform(readFileSync(file, 'utf8'), { loader: 'ts', format: 'esm', sourcefile: file });
    return (await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))).default;
  }));
  return cards.sort((a, b) => a.id < b.id ? -1 : 1);
}
