// Bundle one of the TypeScript tools here for plain Node and run it: node run.mjs sheet.ts [args]
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const [entry, ...args] = process.argv.slice(2);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'craft-')), out = path.join(dir, 'tool.mjs');
await build({
  entryPoints: [path.resolve(import.meta.dirname, entry)], outfile: out, bundle: true, platform: 'node', format: 'esm', target: 'node22',
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url); const __glob = () => ({});" },
  plugins: [{ name: 'raw', setup(b) {
    b.onResolve({ filter: /\?raw$/ }, a => ({ path: path.resolve(a.resolveDir, a.path.slice(0, -4)), namespace: 'raw' }));
    b.onLoad({ filter: /.*/, namespace: 'raw' }, a => ({ contents: fs.readFileSync(a.path, 'utf8'), loader: 'text' }));
    b.onResolve({ filter: /\?url$/ }, a => ({ path: a.path, namespace: 'url' }));
    b.onLoad({ filter: /.*/, namespace: 'url' }, a => ({ contents: `export default ${JSON.stringify(a.path)}` }));
  } }],
  define: { 'import.meta.glob': '__glob', 'import.meta.env': '{}' }, logLevel: 'error',
});
const r = spawnSync(process.execPath, ['--max-old-space-size=6000', out, ...args], { stdio: 'inherit' });
fs.rmSync(dir, { recursive: true, force: true });
process.exit(r.status ?? 1);
