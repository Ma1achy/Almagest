// The same disc record drawn by the shader of old/port-stars-holes-2 and by this tree's, at 0, 5 and 30 degrees above the disc; then the
// live chain (SeenHole, HoleHost, LightScene, reference picture). Software graphics only: node tools/measure/hole/compare.mjs OUT_DIR
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { softBrowser } from '../../cli/browser/soft-browser.mjs';

const root = resolve(import.meta.dirname, '../../..'), here = import.meta.dirname, old = join(here, '.old'), out = process.argv[2] ?? 'hole-proof';
const from = 'origin/old/port-stars-holes-2';
const OLD = {
  'rows.ts': 'src/photometric/body/hole/rows.ts', 'core.ts': 'src/photometric/body/hole/core.ts', 'hole-disc.wasm': 'src/photometric/body/hole/hole-disc.wasm',
  'disc.wgsl': 'src/shaders/photometric/body/hole/disc.wgsl', 'kind.wgsl': 'src/shaders/photometric/body/hole/kind.wgsl', 'fill.wgsl': 'src/shaders/photometric/body/hole/fill.wgsl',
  'bent-host.wgsl': 'src/shaders/photometric/body/hole/bent-host.wgsl', 'paths.wgsl': 'src/shaders/photometric/lens/paths.wgsl',
};
mkdirSync(old, { recursive: true });
mkdirSync(out, { recursive: true });
let server, browser;
try {
  for (const [name, path] of Object.entries(OLD)) writeFileSync(join(old, name), execFileSync('git', ['show', `${from}:${path}`], { cwd: root, maxBuffer: 1 << 26 }));
  server = await createServer({ root, configFile: false, logLevel: 'error', server: { port: 0, hmr: false }, optimizeDeps: { noDiscovery: true } });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await softBrowser(chromium);
  const page = await browser.newPage();
  page.on('console', m => console.log('page:', m.text()));
  await page.route(url + 'proof', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto(url + 'proof');
  const answer = await page.evaluate(async () => (await import('/tools/measure/hole/page.js')).run());
  for (const [name, data] of Object.entries(answer.pictures)) writeFileSync(join(out, name + '.png'), Buffer.from(data.split(',')[1], 'base64'));
  delete answer.pictures;
  writeFileSync(join(out, 'numbers.json'), JSON.stringify(answer, null, 2) + '\n');
  console.log(JSON.stringify(answer, null, 2));
} finally {
  await browser?.close();
  await server?.close();
  rmSync(old, { recursive: true, force: true });
}
