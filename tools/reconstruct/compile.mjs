// Compiles the shaders of shaders.ts in the software browser: modules, and pipelines for the entry points named. Draws nothing.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { softBrowser } from '../soft-browser.mjs';
const list = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const server = createServer((_, r) => { r.setHeader('content-type', 'text/html'); r.end('<!doctype html><title>shaders</title>'); }).listen(0, '127.0.0.1');
await new Promise(r => server.once('listening', r));
const browser = await softBrowser(chromium); let bad = 0;
try {
  const page = await browser.newPage(); await page.goto(`http://127.0.0.1:${server.address().port}/`);
  for (const s of list) {
    const out = await page.evaluate(async ({ label, code, entries }) => {
      const a = await navigator.gpu.requestAdapter(), L = a.limits;
      const d = await a.requestDevice({ requiredLimits: { maxStorageBuffersPerShaderStage: Math.min(10, L.maxStorageBuffersPerShaderStage), maxStorageTexturesPerShaderStage: Math.min(8, L.maxStorageTexturesPerShaderStage) } });
      const m = d.createShaderModule({ label, code }), i = await m.getCompilationInfo(), lines = code.split('\n');
      const said = i.messages.filter(x => x.type === 'error').slice(0, 12).map(x => `${x.lineNum}: ${x.message} | ${lines[x.lineNum - 1]?.trim().slice(0, 160)}`);
      if (!said.length) for (const entryPoint of entries) { try { await d.createComputePipelineAsync({ layout: 'auto', compute: { module: m, entryPoint } }); } catch (e) { said.push(`${entryPoint}: ${e.message}`); } }
      d.destroy(); return said;
    }, s);
    console.log(`${s.label}: ${out.length ? out.join('\n  ') : `sound${s.entries.length ? `, ${s.entries.length} pipelines` : ''}`}`); bad += out.length;
  }
} finally { await browser.close(); server.close(); }
process.exit(bad ? 1 : 0);
