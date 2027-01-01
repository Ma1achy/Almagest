import { pipelineEntries, timedBuild } from './pipelines.mjs';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { foundTexts } from './found.mjs';
import { chipBrowser, softBrowser } from '../../cli/browser/soft-browser.mjs';

const root = resolve(import.meta.dirname, '../../..'), dir = mkdtempSync(join(tmpdir(), 'chrome-wgsl-')), metal = process.argv.includes('--metal'), only = process.argv.slice(2).find(word => !word.startsWith('--')) ?? '';
// source: OURS, --part=2/6 makes every sixth program from the second on, so that several machines can share them
const [part, parts] = (process.argv.find(word => word.startsWith('--part='))?.slice(7) ?? '1/1').split('/').map(Number);
const server = await createServer({ root, configFile: false, envFile: false, logLevel: 'error', cacheDir: join(dir, 'vite'), server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
let bad = 0, n = 0, builds = 0, browser;
const took = [], FRESH_AFTER_MS = 3000;
async function openCompiler() {
  browser = await (metal ? chipBrowser : softBrowser)(chromium);
  const page = await browser.newPage(), url = 'http://localhost/wgsl';
  await page.route(url, r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto(url);
  await page.evaluate(async () => {
    const a = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    globalThis.device = await a.requestDevice({ requiredLimits: { maxStorageBuffersPerShaderStage: 8 }, requiredFeatures: [...a.features] });
  });
  return page;
}

try {
  const { shaders: things } = await server.ssrLoadModule('/tests/unit/engine/render/things/codes.ts');
  const { shaders } = await server.ssrLoadModule('/tests/unit/engine/render/shaders.ts');
  const { pipelineTexts, settings } = await server.ssrLoadModule('/tests/unit/engine/render/pipelines.ts');
  const catalogue = { ...shaders(), ...await things() }, found = await foundTexts(server, root);
  const programs = pipelineTexts(catalogue);
  const texts = Object.entries({ ...catalogue, ...found.texts, ...programs }).filter(([name]) => name.includes(only));
  for (const { file, why } of found.closed) { bad++; console.log(`FAIL ${file} does not load: ${why}`); }
  if (!texts.length) throw Error(`No shader text has "${only}" in its name`);
  let page = await openCompiler();
  for (const [name, code] of texts) {
    const errors = await page.evaluate(async code => {
      device.pushErrorScope('validation');
      const info = await device.createShaderModule({ code }).getCompilationInfo(), said = await device.popErrorScope();
      const lines = code.split('\n'), out = info.messages.filter(m => m.type === 'error').map(m => `${m.lineNum}: ${m.message} | ${lines[m.lineNum - 1]?.trim()}`);
      return out.length || !said ? out : [said.message];
    }, code);
    n++;
    if (errors.length) { bad++; console.log(`FAIL ${name}\n  ${errors.slice(0, 5).join('\n  ').slice(0, 2000)}`); }
  }
  for (const [i, [name, code]] of Object.entries(programs).entries()) {
    if (!name.includes(only) || i % parts !== part - 1) continue;
    let plans;
    try { plans = pipelineEntries(code, settings); }
    catch (cause) { bad++; console.error('FAIL ' + name + ' could not list pipelines. ' + cause); continue; }
    for (const plan of plans) {
      const label = name + ' ' + [plan.compute, plan.vertex, plan.fragment].filter(Boolean).join(' + ');
      const count = plan.buffers + '/8 storage buffers';
      const result = await timedBuild(page, { code, plan, label });
      builds++;
      if (result.kind !== 'built' || plan.buffers > 8) {
        bad++;
        console.error('FAIL ' + label + ' ' + count + ' ' + result.kind + ' after ' + result.ms + ' ms ' + (result.message ?? 'Reduce storage bindings.'));
      } else {
        // source: OURS, measured 1 January 2027 in the software browser: the code of a compute program is made with its pipeline (16 s, then 4 ms to run), that of a drawn one at its first draw (0.5 s, then 44 s)
        console.log(label + ' ' + count + ' ' + result.ms + ' ms' + (plan.compute ? '' : ', its code still to be made at the first draw'));
        if (plan.compute) took.push([result.ms, label]);
      }
      // source: OURS, 1 January 2027: a browser that has made some heavy programs holds up to 10 GB, and would close on the next one for what the last ones left
      if (result.kind !== 'built' || result.ms > FRESH_AFTER_MS) {
        await browser.close();
        page = await openCompiler();
      }
    }
  }
  const list = readFileSync(join(root, 'tests/unit/engine/render/shaders.ts'), 'utf8'), unread = found.unreached.filter(row => !new RegExp(`\\b${row.split(' ')[1]}\\b`).test(list));
  if (!only) for (const row of unread) console.log(`not compiled here: ${row}`);
  console.log(`Longest in the making, not judged:\n${took.sort(([a], [b]) => b - a).slice(0, 20).map(([ms, label]) => `  ${ms} ms ${label}`).join('\n')}`);
  console.log(`${n} texts, ${builds} pipelines checked by Chrome's compiler, ${bad} refused or closed.`);
} finally { await browser?.close(); await server.close(); rmSync(dir, { recursive: true, force: true }); }
process.exit(bad ? 1 : 0);
