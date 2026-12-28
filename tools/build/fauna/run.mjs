/** Runs a tool in TypeScript on the engine's own sources, shader texts and wasm files included: node tools/build/fauna/run.mjs tools/build/fauna/sizes.ts [words]. */
import { build } from 'esbuild';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const file = resolve(process.argv[2]), out = join(mkdtempSync(join(tmpdir(), 'fauna-')), 'tool.mjs');
await build({ entryPoints: [file], bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'error', plugins: [{ name: 'engine', setup(b) {
  b.onResolve({ filter: /\?raw$/ }, a => ({ path: resolve(dirname(a.importer), a.path.replace('?raw', '')), namespace: 'raw' }));
  b.onLoad({ filter: /.*/, namespace: 'raw' }, a => ({ contents: readFileSync(a.path, 'utf8'), loader: 'text' }));
  b.onLoad({ filter: /src\/.*\.ts$/ }, a => ({ contents: readFileSync(a.path, 'utf8').replaceAll('import.meta.url', JSON.stringify(pathToFileURL(a.path).href)), loader: 'ts' }));
} }] });
process.argv.splice(1, 2, out);
await import(pathToFileURL(out).href);
