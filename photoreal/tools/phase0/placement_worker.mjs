// Build both production previews first. Arguments are the panel directory,
// control origin and worker URL, then candidate origin and worker URL.
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const [root, control, controlWorker, current, currentWorker] = process.argv.slice(2);
const sample = [1, 4, 6, 10, 18, 22, 32, 35].map(i =>
  JSON.parse(readFileSync(join(root, 'before', i + '-1.json'))).spec);
const browser = await chromium.launch({channel: 'chrome', args: ['--disable-crash-reporter']});
try {
  async function openWorker(url, worker) {
    const page = await browser.newPage();
    await page.route(url + '/blank', route => route.fulfill({contentType: 'text/html', body: '<title>Placement</title>'}));
    await page.goto(url + '/blank');
    await page.evaluate(path => { window.catalogue = new Worker(path, {type: 'module'}); }, worker);
    return params => page.evaluate(async params => {
      const w = window.catalogue;
      const start = performance.now();
      const result = await new Promise((resolve, reject) => {
        w.onmessage = e => resolve(e.data);
        w.onerror = e => reject(new Error(e.message));
        w.postMessage({params, key: 'fresh', reuseStars: false});
      });
      const ms = performance.now() - start;
      const buffers = [result.data.splats, result.data.residuals, result.stars];
      const hashes = await Promise.all(buffers.map(async a =>
        Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', a)))
          .map(n => n.toString(16).padStart(2, '0')).join('')));
      return {ms, hashes, count: result.stars.length / 16};
    }, params);
  }
  const before = await openWorker(control, controlWorker);
  const after = await openWorker(current, currentWorker);
  console.log('iteration,seed,beforeMs,afterMs,stars,splatsSha256,residualsSha256,starsSha256');
  for (let i = 0; i < 48; i++) {
    const p = {...sample[i % sample.length]};
    p.kpcPerUnit *= 1 + i * .002;
    const reversed = (i + Math.floor(i / sample.length)) % 2;
    const first = await (reversed ? after : before)(p);
    const second = await (reversed ? before : after)(p);
    const [a, b] = reversed ? [second, first] : [first, second];
    assert.deepEqual(a.hashes, b.hashes);
    console.log([i, p.seed, a.ms, b.ms, a.count, ...a.hashes].join(','));
  }
} finally {
  await browser.close();
}
