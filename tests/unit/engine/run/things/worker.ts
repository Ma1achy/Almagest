import { build } from 'esbuild';
import { Worker } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { once } from 'node:events';

export async function program(profile: boolean | 'count' = false) {
  const { timed, stagesOf } = await import('./profile'), met = new Set<string>();
  const result = await build({
    entryPoints: ['tests/unit/engine/run/things/node.ts'], write: false, bundle: true, platform: 'node', format: 'cjs',
    loader: { '.wgsl': 'text' }, define: { 'import.meta.dirname': 'undefined', 'import.meta.env.DEV': 'false' },
    banner: { js: 'globalThis.parts = {}; globalThis.spent = 0;' },
    plugins: [{ name: 'source', setup(b) {
      b.onLoad({ filter: /\.ts$/ }, ({ path }) => {
        const source = readFileSync(path, 'utf8').replaceAll('import.meta.url', JSON.stringify(pathToFileURL(path).href));
        return { contents: profile ? timed(path, source, profile === 'count', met) : source, loader: 'ts' };
      });
    } }],
  });
  const missed = profile ? stagesOf(profile === 'count').filter(stage => !met.has(stage)) : [];
  if (missed.length) throw Error('No file is timed any more under ' + missed.join(', '));
  return result.outputFiles[0]!.text;
}

export async function start(code: string) {
  const worker = new Worker(code, { eval: true });
  await once(worker, 'message');
  return worker;
}
