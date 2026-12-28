// Bundles a study script and runs it on the processor: node tools/studies/drawn/run.mjs <script.ts> [args]
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
const [script, ...args] = process.argv.slice(2), dir = mkdtempSync(join(tmpdir(), 'drawn-')), outfile = join(dir, 'run.mjs');
await build({ entryPoints: [script], bundle: true, platform: 'node', format: 'esm', outfile, logLevel: 'warning', loader: { '.r16f': 'empty', '.flow': 'empty' },
  define: { 'import.meta.env': '{"BASE_URL":"/"}' },
  plugins: [{ name: 'raw', setup(b) {
    b.onResolve({ filter: /\?raw$/ }, a => ({ path: resolve(a.resolveDir, a.path.slice(0, -4)), namespace: 'raw' }));
    b.onLoad({ filter: /.*/, namespace: 'raw' }, a => ({ contents: readFileSync(a.path, 'utf8'), loader: 'text', resolveDir: dirname(a.path) }));
  } }] });
const r = spawnSync(process.execPath, ['--max-old-space-size=6000', '--enable-source-maps', outfile, ...args], { stdio: 'inherit' });
rmSync(dir, { recursive: true });
process.exit(r.status ?? 1);
