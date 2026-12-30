// Compiles the shader texts that the engine puts together with Chrome's own compiler, which is stricter than naga: node tools/checks/wgsl/chrome.mjs [part of a name]
// The list of texts is tests/unit/engine/render/shaders.ts: every mix of the body trace's parts, and all kinds. Playwright's headless shell on its software
// adapter, the graphics chip refused (soft-browser.mjs); modules are made and their messages read, no pipeline is built and nothing is ever submitted.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { foundTexts } from './found.mjs';
import { softBrowser } from '../../cli/browser/soft-browser.mjs';

const root = resolve(import.meta.dirname, '../../..'), dir = mkdtempSync(join(tmpdir(), 'chrome-wgsl-')), only = process.argv[2] ?? '';
const server = await createServer({ root, configFile: false, envFile: false, logLevel: 'error', cacheDir: join(dir, 'vite'), server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
let bad = 0, n = 0, browser;
try {
  const { shaders: things } = await server.ssrLoadModule('/tests/unit/engine/render/things/codes.ts');
  const { shaders } = await server.ssrLoadModule('/tests/unit/engine/render/shaders.ts'), found = await foundTexts(server, root), texts = Object.entries({ ...shaders(), ...await things(), ...found.texts }).filter(([name]) => name.includes(only));
  for (const { file, why } of found.closed) { bad++; console.log(`FAIL ${file} does not load: ${why}`); }
  if (!texts.length) throw Error(`No shader text has "${only}" in its name`);
  browser = await softBrowser(chromium);
  const page = await browser.newPage(), url = 'http://localhost/wgsl';
  await page.route(url, r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto(url);
  await page.evaluate(async () => {
    const a = await navigator.gpu.requestAdapter();
    globalThis.device = await a.requestDevice({ requiredFeatures: [...a.features] });
  });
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
  const list = readFileSync(join(root, 'tests/unit/engine/render/shaders.ts'), 'utf8'), unread = found.unreached.filter(row => !new RegExp(`\\b${row.split(' ')[1]}\\b`).test(list));
  if (!only) for (const row of unread) console.log(`not compiled here: ${row}`);
  console.log(`${n} texts compiled by Chrome's compiler, ${bad} refused or closed.`);
} finally { await browser?.close(); await server.close(); rmSync(dir, { recursive: true, force: true }); }
process.exit(bad ? 1 : 0);
