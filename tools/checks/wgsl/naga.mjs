// Checks the shader text that the engine puts together, without a graphics chip: node tools/checks/wgsl/naga.mjs
// The texts are those of tests/unit/engine/render/shaders.ts and things/codes.ts, the pipelines of pipelines.ts with every ground, and all that src hands out by itself; vite's own loader resolves the imports. Needs the `naga` program (cargo); says so when it is missing.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { askedShaders, foundTexts, unnamedSites } from './found.mjs';

const naga = [process.env.NAGA, join(homedir(), '.cargo/bin/naga')].find(p => p && existsSync(p));
if (!naga) { console.error('No naga program found (set NAGA to its path).'); process.exit(2); }
const root = resolve(import.meta.dirname, '../../..'), dir = mkdtempSync(join(tmpdir(), 'naga-'));
const server = await createServer({ root, plugins: [askedShaders(root)], configFile: false, envFile: false, logLevel: 'error', cacheDir: join(dir, 'vite'), server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
let bad = 0;
try {
  const { shaders, throughVariables } = await server.ssrLoadModule('/tests/unit/engine/render/shaders.ts');
  const things = await server.ssrLoadModule('/tests/unit/engine/render/things/codes.ts'), { texts, closed, hidden } = await foundTexts(server, root);
  const { pipelineTexts } = await server.ssrLoadModule('/tests/unit/engine/render/pipelines.ts'), catalogue = { ...shaders(), ...await things.shaders() };
  const all = { ...texts, ...catalogue, ...pipelineTexts(catalogue) };
  for (const says of [...closed.map(({ file, why }) => `${file} does not load: ${why}`), ...unnamedSites(hidden, throughVariables, all)]) { bad++; console.log(`FAIL ${says}`); }
  for (const [name, code] of Object.entries(all)) {
    const file = join(dir, `${name.replace(/[^\w-]+/g, '-')}.wgsl`);
    writeFileSync(file, code);
    try { execFileSync(naga, [file], { stdio: ['ignore', 'ignore', 'pipe'] }); console.log(`ok   ${name}`); }
    catch (e) { bad++; console.log(`FAIL ${name}\n${String(e.stderr).slice(0, 3000)}`); }
  }
} finally { await server.close(); rmSync(dir, { recursive: true, force: true }); }
process.exit(bad ? 1 : 0);
