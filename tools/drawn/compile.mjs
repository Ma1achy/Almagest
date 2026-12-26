// Compiles the shaders of ink and chalk and makes their pipelines, in the headless shell that is kept off the graphics chip. Nothing is drawn and nothing is sent to a queue.
//   node tools/drawn/compile.mjs
import { chromium } from '@playwright/test';
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { softBrowser } from '../soft-browser.mjs';
const out = await build({ stdin: { contents: "export { DrawnStage } from './src/photometric/drawn/stage';", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: '__drawn', logLevel: 'warning', loader: { '.r16f': 'empty', '.flow': 'empty' }, define: { 'import.meta.env': '{"BASE_URL":"/"}', 'import.meta.url': '"http://localhost/"' },
  plugins: [{ name: 'raw', setup(b) { b.onResolve({ filter: /\?raw$/ }, a => ({ path: resolve(a.resolveDir, a.path.slice(0, -4)), namespace: 'raw' })); b.onLoad({ filter: /.*/, namespace: 'raw' }, a => ({ contents: readFileSync(a.path, 'utf8'), loader: 'text', resolveDir: dirname(a.path) })); } }] });
const browser = await softBrowser(chromium); let bad = 0;
try {
  const page = await browser.newPage(), url = 'http://localhost/compile'; await page.route(url, r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' })); await page.goto(url); await page.addScriptTag({ content: out.outputFiles[0].text });
  const said = await page.evaluate(async () => {
    const device = await (await navigator.gpu.requestAdapter()).requestDevice(), told = [], make = device.createShaderModule.bind(device), wait = [], made = [];
    device.addEventListener('uncapturederror', e => told.push(e.error.message));
    device.createShaderModule = d => { const m = make(d); wait.push(m.getCompilationInfo().then(i => { for (const x of i.messages) if (x.type === 'error') told.push(`${d.label} ${x.lineNum}: ${x.message}`); })); return m; };
    for (const n of ['createRenderPipelineAsync', 'createComputePipelineAsync']) { const f = device[n].bind(device); device[n] = d => f(d).then(p => { made.push(`${d.label ?? ''} ${d.vertex?.entryPoint ?? d.compute?.entryPoint}`); return p; }); }
    const stage = new __drawn.DrawnStage(device, '/'), pipes = stage.makeMarks('bgra8unorm'); while (!pipes.ready && !pipes.failed) await new Promise(r => setTimeout(r, 100));
    await Promise.all(wait); if (pipes.failed) told.push(String(pipes.failed)); return { told, made };
  });
  console.log(`${said.made.length} pipelines made: ${said.made.join(', ')}`); for (const t of said.told) { bad++; console.error('FAILED ' + t.slice(0, 900)); }
} finally { await browser.close(); }
console.log(`${bad} faults.`); process.exit(bad ? 1 : 0);
