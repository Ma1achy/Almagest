// Draws one young disc with the engine's own layer and shaders in software: node tools/birth/march.mjs OUT.f32 '{"kind":"heavy","w":200,...}'. Fields and their first values below. Writes six numbers a pixel:
// light in the old unit, share let through. tools/birth/compare.py sets it beside the old program.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { build } from 'esbuild';
import { softBrowser } from '../soft-browser.mjs';
const root = resolve(import.meta.dirname, '../..'), ask = { kind: 'heavy', shape: [200, 64, 192], octaves: 4, by: [5, 4, 8], packets: 200000, um: [.66, .55, .45], far: 20000, above: 22, az: 20, width: 420, w: 160, h: 100, passes: 8, ...JSON.parse(process.argv[3] ?? '{}') };
const { outputFiles } = await build({ entryPoints: [join(root, 'tools/birth/page.ts')], bundle: true, write: false, format: 'esm', loader: { '.wgsl': 'text' }, logLevel: 'error', plugins: [{ name: 'raw', setup(b) { b.onResolve({ filter: /\?(raw|url)$/ }, a => ({ path: resolve(dirname(a.importer), a.path.replace(/\?.*/, '')), namespace: 'file' })); } }] });
const browser = await softBrowser(chromium), page = await browser.newPage(), here = join(root, 'src/photometric/body/birth');
page.on('console', m => console.log(m.text())); page.on('pageerror', e => console.log(String(e)));
await page.route('http://localhost/**', r => { const p = new URL(r.request().url()).pathname; if (p === '/') return r.fulfill({ contentType: 'text/html', body: '<!doctype html><script type="module" src="/page.js"></script>' }); if (p === '/page.js') return r.fulfill({ contentType: 'text/javascript', body: outputFiles[0].text }); if (/^\/(flow\/)?[\w-]+\.\w+$/.test(p) && existsSync(join(here, p))) return r.fulfill({ contentType: 'application/octet-stream', body: readFileSync(join(here, p)) }); return r.fulfill({ status: 404 }); });
await page.goto('http://localhost/'); await page.waitForFunction(() => globalThis.drawBirth);
const got = await page.evaluate(a => globalThis.drawBirth(a), ask); await browser.close();
writeFileSync(process.argv[2], new Uint8Array(new Float32Array(got.light).buffer)); writeFileSync(`${process.argv[2]}.json`, JSON.stringify({ ...ask, wide: got.wide, high: got.high })); console.log(got.wide, got.high, 'made', got.made.toFixed(1), 's, drawn', got.drawn.toFixed(1), 's', got.faults);
