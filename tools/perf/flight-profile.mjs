// The bare engine's frame on the processor, along the flight: built into one file and run by node (flight-frame-cost.ts says what it measures).
//   node tools/perf/flight-profile.mjs [--frames 100] [--json out.json]
import { spawnSync } from 'node:child_process';
import { globSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), dir = mkdtempSync(join(tmpdir(), 'flight-cost-')), out = join(dir, 'run.mjs');
/** Vite's eager `import.meta.glob`, written out as imports. */
const glob = { name: 'glob', setup(b) {
  b.onLoad({ filter: /\/src\/.*\.ts$/ }, a => {
    let code = readFileSync(a.path, 'utf8');
    if (!code.includes('import.meta.glob')) return;
    const head = [];
    code = code.replace(/import\.meta\.glob(?:<[^(]*>)?\('([^']+)',\s*\{([^}]*)\}\)/g, (all, pattern, options) => {
      if (!options.includes('eager')) return '{}';
      const name = /import: '(\w+)'/.exec(options)?.[1];
      const entries = globSync(pattern, { cwd: dirname(a.path) }).sort().map(file => {
        const spec = './' + file, local = `glob${head.length}_`;
        head.push(options.includes('?url') ? `const ${local} = ${JSON.stringify(spec)};` : name === 'default' ? `import ${local} from '${spec}';` : name ? `import { ${name} as ${local} } from '${spec}';` : `import * as ${local} from '${spec}';`);
        return `${JSON.stringify(spec.replace('././', './'))}: ${local}`;
      });
      return `{ ${entries.join(', ')} }`;
    });
    return { contents: head.join('\n') + '\n' + code, loader: 'ts', resolveDir: dirname(a.path) };
  });
} };
/** `?raw` and shaders are their own text, as in the page. */
const text = { name: 'text', setup(b) {
  b.onResolve({ filter: /\?raw$/ }, a => ({ path: join(a.resolveDir, a.path.slice(0, -4)), namespace: 'text' }));
  b.onLoad({ filter: /.*/, namespace: 'text' }, a => ({ contents: readFileSync(a.path, 'utf8'), loader: 'text' }));
} };
await build({ entryPoints: [join(root, 'tools/perf/flight-frame-cost.ts')], outfile: out, bundle: true, format: 'esm', platform: 'node', target: 'node22', sourcemap: true, logLevel: 'warning',
  loader: { '.wgsl': 'text' }, plugins: [text, glob], alias: { '@engine': join(root, 'src') }, define: { 'import.meta.env.DEV': 'false', 'import.meta.env.BASE_URL': '"/"' }, external: ['typescript'] });
const run = spawnSync(process.execPath, ['--enable-source-maps', out, root, ...process.argv.slice(2)], { stdio: 'inherit' });
rmSync(dir, { recursive: true, force: true });
process.exitCode = run.status ?? 1;
