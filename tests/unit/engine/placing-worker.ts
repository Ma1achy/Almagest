import { build } from 'esbuild';
import { Worker } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { once } from 'node:events';

export async function program(profile: boolean | 'count' = false) {
  const measure = profile && (await import('./placing-profile')).timed;
  const result = await build({
    entryPoints: ['tests/unit/engine/placing-node.ts'], write: false, bundle: true, platform: 'node', format: 'cjs',
    loader: { '.wgsl': 'text' }, define: { 'import.meta.dirname': 'undefined', 'import.meta.env.DEV': 'false' },
    banner: { js: 'globalThis.parts = {}; globalThis.spent = 0;' },
    plugins: [{ name: 'source', setup(b) {
      b.onLoad({ filter: /\.ts$/ }, ({ path }) => {
        const source = readFileSync(path, 'utf8').replaceAll('import.meta.url', JSON.stringify(pathToFileURL(path).href));
        return { contents: measure ? measure(path, source, profile === 'count') : source, loader: 'ts' };
      });
    } }],
  });
  return result.outputFiles[0]!.text;
}

export async function start(code: string) {
  const worker = new Worker(code, { eval: true });
  await once(worker, 'message');
  return worker;
}
