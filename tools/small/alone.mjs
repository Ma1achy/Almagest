// The small world by the body pass alone, in software: node tools/small/alone.mjs OUTPUT_DIR jobs.json. A job is a View of tests/small/alone.ts with an `id`. Prints a line a job.
// The picture is the light over that of a white wall in the sun, as shown on a screen: at the old widths and 640 x 480 it is the old picture itself (tools/small/beside.py).
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { freePort } from '../free-port.mjs';
import { softBrowser } from '../soft-browser.mjs';
const [out, jobs] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const server = await createServer({ root: fileURLToPath(new URL('../..', import.meta.url)), configFile: false, envFile: false, cacheDir: join(out, 'vite'), define: { __ALMAGEST_BUILD_SOURCE__: JSON.stringify({ mode: 'development' }) }, server: { host: '127.0.0.1', port: await freePort(), strictPort: true, hmr: false, watch: null }, logLevel: 'error' });
await server.listen(); const browser = await softBrowser(chromium); let bad = 0;
try {
  const page = await browser.newPage(); page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.log('page:', m.text().slice(0, 1800)); }); page.on('pageerror', e => { bad++; console.log('error:', e.message, e.stack?.slice(0, 500)); });
  await page.route('**/empty.html', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' })); await page.goto(server.resolvedUrls.local[0] + 'empty.html');
  for (const { id, ...v } of JSON.parse(readFileSync(jobs, 'utf8'))) try { const t = Date.now(), r = await page.evaluate(async v => (await import('/tests/small/alone.ts')).draw(v), v); writeFileSync(join(out, `${id}.png`), Buffer.from(r.b64, 'base64')); if (r.info.bad || r.info.errors.length) bad++; console.log(id, JSON.stringify(r.info), Math.round((Date.now() - t) / 100) / 10, 's'); } catch (e) { bad++; console.log(id, 'FAILED', e.message.slice(0, 1500)); }
} finally { await browser.close(); await server.close(); }
process.exit(bad ? 1 : 0);
