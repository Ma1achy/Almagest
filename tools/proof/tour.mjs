import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { buildId, guardPage, judge, mayStart } from '../gpu-safe/guard.mjs';
import { handMarch } from '../gpu-safe/hook.mjs';
import { openBrowser } from '../soft-browser.mjs';
import { freePort } from '../free-port.mjs';

mayStart();
const root = fileURLToPath(new URL('../..', import.meta.url));
const out = resolve(process.argv[2] ?? 'proof-results');
const build = buildId(join(root, 'src')), width = 1024;
mkdirSync(out, { recursive: true });
const server = await createServer({ root, envFile: false, configLoader: 'runner', plugins: [handMarch()],
  cacheDir: join(out, '.vite'), server: { host: '127.0.0.1', port: await freePort(), strictPort: true, hmr: false }, logLevel: 'error' });
let browser;
try {
  await server.listen();
  browser = await openBrowser(chromium);
  for (const scale of [.25, .5, 1]) {
    const size = scale * width;
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    const state = await guardPage(page, { lane: process.env.GPU_LANE || 'proof', job: 'proof tour ' + width,
      build, probing: scale < 1 ? scale : false });
    try {
      await page.addInitScript(() => { window.__beforeFrames = (_, session) => { window.proofSession = session; }; });
      await page.exposeFunction('proofImage', (id, label, data) => {
        const name = [id, label].join('-').toLowerCase().replace(/[^a-z0-9]+/g, '-');
        writeFileSync(join(out, name + '.png'), Buffer.from(data, 'base64'));
      });
      await page.exposeFunction('proofRows', table => writeFileSync(join(out, 'tour.tsv'), table + '\n'));
      await state.race(page.goto(new URL('headless.html', server.resolvedUrls.local[0]).href));
      await state.race(page.waitForFunction(() => window.proofSession));
      const result = await state.race(page.evaluate(async ({ size, keep }) => {
        const { runTour } = await import('/src/app/measure/proof-tour.ts');
        const { proofTable } = await import('/src/app/measure/proof.ts');
        const save = async (id, label, picture) => {
          const canvas = document.createElement('canvas');
          canvas.width = picture.width;
          canvas.height = picture.height;
          canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(picture.data), picture.width, picture.height), 0, 0);
          await window.proofImage(id, label, canvas.toDataURL('image/png').split(',')[1]);
        };
        const done = [];
        const rows = await runTour(window.proofSession, document.getElementById('galaxy-canvas'), {
          widthPx: size, save: keep ? save : undefined,
          async result(row) {
            done.push(row);
            if (keep) await window.proofRows(proofTable(done));
          },
        });
        return { table: proofTable(rows), failed: rows.some(row => row.status === 'fail') };
      }, { size, keep: scale === 1 }));
      await state.finish();
      if (scale < 1) judge(await page.evaluate(() => globalThis.paced.costs(true)), scale, { state });
      else {
        console.log(result.table);
        if (result.failed) process.exitCode = 1;
      }
    } finally { await page.close(); }
  }
} finally {
  await browser?.close();
  await server.close();
}
