// The engine's own layer of bent and moving skies on the software adapter, each ready scene before a stand-in sky: node tools/measure/lens/draw.mjs OUT 480x300 scene [scene=JSON changes ...]   NET=1: a net of 10 degrees instead of the galaxy's band
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { freePort } from '../../cli/browser/free-port.mjs';
import { softBrowser } from '../../cli/browser/soft-browser.mjs';
const [out, size, ...scenes] = process.argv.slice(2), [w, h] = size.split('x').map(Number); mkdirSync(out, { recursive: true });
const server = await createServer({ root: fileURLToPath(new URL('../../..', import.meta.url)), configFile: false, envFile: false, cacheDir: join(out, `vite-${process.pid}`), logLevel: 'error', server: { host: '127.0.0.1', port: await freePort(), strictPort: true, hmr: false, watch: null } }); await server.listen();
let bad = 0; const browser = await softBrowser(chromium);
try {
  const page = await browser.newPage(), url = server.resolvedUrls.local[0] + 'lens-draw'; page.on('pageerror', e => { bad++; console.error(e.message); }); page.on('console', m => { if (m.type() === 'error') { bad++; console.error(m.text().slice(0, 800)); } });
  await page.route(url, r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' })); await page.goto(url);
  for (const s of scenes) { const [id, change] = s.split(/=(.*)/s), r = await page.evaluate(async ([id, w, h, change, net]) => (await import('/tools/measure/lens/draw.ts')).draw(id, w, h, change, net), [id, w, h, change ? JSON.parse(change) : {}, Number(process.env.NET ?? 0)]); writeFileSync(join(out, `${id}.png`), Buffer.from(r.png, 'base64')); if (r.said.length || r.bad) bad++; console.log(`${id}: ${r.ms} ms, dark ${(100 * r.dark).toFixed(1)} %${r.bad ? ', NOT NUMBERS' : ''} ${r.said.slice(0, 2).join(' | ').slice(0, 600)}`); }
} finally { await browser.close(); await server.close(); }
process.exit(bad ? 1 : 0);
