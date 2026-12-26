// The body pass alone, in software, with the light of docs/ports/port-engine-light.md: node tools/light/alone.mjs OUTPUT_DIR jobs.json. A job is a View of tests/light/alone.ts with an `id`, and `ask`: a function of that file to be asked for numbers instead of a picture. Prints a line a job.
// jobs.json: pictures and shadows; old.json: views with the old light.
// `old` in a job: the light over 12 x 6 blocks that cloud/engine-light gave for the same view (tools/light/old.json); a block farther from it than `within` is a fault.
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
  for (const { id, ask, old, within, ...v } of JSON.parse(readFileSync(jobs, 'utf8'))) try {
    const t = Date.now(), r = await page.evaluate(async ([v, ask]) => { const m = await import('/tests/light/alone.ts'); const r = await m[ask ?? 'png'](v); return r.b64 ? r : { info: r }; }, [v, ask]); if (r.b64) writeFileSync(join(out, `${id}.png`), Buffer.from(r.b64, 'base64'));
    if (old) { const d = r.info.blocks.map((x, i) => Math.abs(x - old[i]) / Math.max(x, old[i], .01 * Math.max(...old))), most = Math.max(...d); r.info = { ...r.info, blocks: undefined, against: { mean: +(d.reduce((a, x) => a + x, 0) / d.length).toFixed(4), most: +most.toFixed(4), within } }; if (!(most <= within)) { bad++; console.log(id, 'IS NOT THE OLD LIGHT'); } }
    if (r.info.bad || r.info.errors?.length) bad++; console.log(id, JSON.stringify(r.info), Math.round((Date.now() - t) / 100) / 10, 's');
  } catch (e) { bad++; console.log(id, 'FAILED', e.message.slice(0, 1800)); }
} finally { await browser.close(); await server.close(); }
process.exit(bad ? 1 : 0);
