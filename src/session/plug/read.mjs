import { transform } from 'esbuild';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const filesNamed = (root, name) => readdirSync(join(root, 'src'), { recursive: true }).map(String)
  .filter(file => file.split(/[\\/]/).at(-1) === name).map(file => join(root, 'src', file));
export const plugFiles = root => filesNamed(root, 'plug.ts');

async function card(file) {
  const { code } = await transform(readFileSync(file, 'utf8'), { loader: 'ts', format: 'esm', sourcefile: file });
  return (await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))).default;
}

/** The cards of all systems without a build: a card imports nothing but types, so that its text alone is enough. */
export async function readPlugs(root = fileURLToPath(new URL('../../..', import.meta.url))) {
  const settings = await Promise.all(filesNamed(root, 'universe-settings.ts').map(card));
  const cards = await Promise.all(plugFiles(root).map(card));
  return cards.map(c => { const own = settings.find(s => s.system === c.id); return own ? { ...c, laws: own.laws } : c; })
    .sort((a, b) => a.id < b.id ? -1 : 1);
}
