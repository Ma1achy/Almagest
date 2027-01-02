// Draws placed things through the page's own path on the software adapter: node tools/measure/kinds/things-path.mjs OUT_FOLDER LOOKS_JSON
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { freePort } from '../../cli/browser/free-port.mjs';
import { softBrowser } from '../../cli/browser/soft-browser.mjs';

const root = resolve(import.meta.dirname, '../../..'), [, , out = 'tmp-things', asked = '[]'] = process.argv, cache = mkdtempSync(join(tmpdir(), 'things-path-'));
const server = await createServer({ root, configFile: false, envFile: false, logLevel: 'error', cacheDir: join(cache, 'vite'), server: { port: await freePort(), strictPort: true, host: '127.0.0.1', hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
let browser;
try {
  await server.listen();
  const { port } = server.httpServer.address();
  browser = await softBrowser(chromium);
  const page = await browser.newPage();
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) console.log(message.text().slice(0, 900)); });
  page.on('pageerror', error => { console.log('page error', error.message.slice(0, 900)); });
  const url = `http://127.0.0.1:${port}/things-path`;
  await page.route(url, r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><script type="module" src="/tools/measure/kinds/things-path.page.ts"></script>' }));
  await page.goto(url);
  await page.waitForFunction(() => globalThis.thingsPath, undefined, { timeout: 60_000 });
  await page.evaluate(() => globalThis.thingsPath.open());
  mkdirSync(out, { recursive: true });
  for (const [i, look] of JSON.parse(asked).entries()) {
    const start = performance.now(), { png, ...shown } = await page.evaluate(([look]) => globalThis.thingsPath.look(look, look.upM), [look]);
    writeFileSync(join(out, `${look.name ?? i}.png`), Buffer.from(png.split(',')[1], 'base64'));
    console.log(JSON.stringify({ look, ...shown, ms: Math.round(performance.now() - start) }));
  }
} finally { await browser?.close(); await server.close(); rmSync(cache, { recursive: true, force: true }); }
