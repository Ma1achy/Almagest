// Matter on real WebGPU, in software: node tools/kinds/matter.mjs check            the shader beside its twin on 4096 points, and six tiles
//                                     node tools/kinds/matter.mjs <out> side ...   sheets of matter-sheets.ts as .png (needs python3 with PIL)
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { softBrowser } from '../soft-browser.mjs';

const [out, ...names] = process.argv.slice(2), root = resolve(import.meta.dirname, '../..'), dir = mkdtempSync(join(tmpdir(), 'matter-'));
if (!out) { console.error('What? See the head of this file.'); process.exit(2); }
const server = await createServer({ root, configFile: false, envFile: false, logLevel: 'error', cacheDir: join(dir, 'vite'), server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
const b64 = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
let browser, bad = 0;
try {
  const S = await server.ssrLoadModule('/tools/kinds/matter-sheets.ts');
  browser = await softBrowser(chromium);
  const page = await browser.newPage();
  await page.route('http://localhost/matter', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto('http://localhost/matter');
  const run = async (job, layers, raw = false) => {
    const back = await page.evaluate(async ({ code, table, given, size, groups, layers, raw }) => {
      const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), adapter = await navigator.gpu.requestAdapter(), device = await adapter.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize, maxBufferSize: adapter.limits.maxBufferSize } });
      device.pushErrorScope('validation');
      const buffer = (data, usage) => { const b = device.createBuffer({ size: data.byteLength, usage: usage | GPUBufferUsage.COPY_DST }); device.queue.writeBuffer(b, 0, data); return b; };
      const pipeline = await device.createComputePipelineAsync({ layout: 'auto', compute: { module: device.createShaderModule({ code }), entryPoint: 'main' } });
      const o = device.createBuffer({ size: 4 * size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }), r = device.createBuffer({ size: 4 * size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      const group = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [buffer(bytes(table), GPUBufferUsage.STORAGE), buffer(bytes(given), GPUBufferUsage.STORAGE), o].map((b, binding) => ({ binding, resource: { buffer: b } })) });
      const t0 = performance.now(), enc = device.createCommandEncoder(), pass = enc.beginComputePass();
      pass.setPipeline(pipeline); pass.setBindGroup(0, group); if (layers) pass.dispatchWorkgroups(groups, groups, layers); else pass.dispatchWorkgroups(groups); pass.end();
      enc.copyBufferToBuffer(o, 0, r, 0, 4 * size); device.queue.submit([enc.finish()]); await r.mapAsync(GPUMapMode.READ);
      const f = new Float32Array(r.getMappedRange()), error = await device.popErrorScope();
      const data = layers && !raw ? Uint8Array.from(f, x => Math.round(255 * x)) : new Uint8Array(f.buffer.slice(0));
      let s = ''; for (let i = 0; i < data.length; i += 32768) s += String.fromCharCode(...data.subarray(i, i + 32768));
      return { data: btoa(s), error: error?.message, ms: performance.now() - t0 };
    }, { code: job.code, table: b64(job.table), given: b64(job.given), size: job.size, groups: job.groups, layers, raw });
    if (back.error) throw new Error(back.error);
    return { data: Buffer.from(back.data, 'base64'), ms: back.ms };
  };
  if (out === 'check') {
    const job = S.check(4096), { data } = await run(job), all = job.judge(new Float32Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)));
    const far = all.map(x => x.far).sort((a, b) => a - b), off = all.filter(x => x.far > .01), by = {};
    for (const x of off) by[x.family] = (by[x.family] ?? 0) + 1;
    console.log(`4096 points: half within ${far[2048].toExponential(1)}, 95 % within ${far[3891].toExponential(1)}, 99 % within ${far[4055].toExponential(1)}; ${off.length} off by more than 0.01 ${JSON.stringify(by)}`);
    if (off.length > 82) bad = 1;
    const tiles = S.bake(), made = await run(tiles, tiles.layers, true), t = tiles.judge(new Uint32Array(made.data.buffer.slice(made.data.byteOffset, made.data.byteOffset + made.data.byteLength)));
    console.log(`${tiles.layers} tiles: ${t.far} of ${t.of} bytes more than 2 of 255 from the twin`);
    if (t.far > t.of / 500) bad = 1;
  } else {
    mkdirSync(out, { recursive: true });
    for (const name of names) {
      const sheet = S.SHEETS[name], { data, ms } = await run(S.draw(sheet.panels, sheet.px), sheet.panels.length), raw = join(dir, `${name}.raw`);
      writeFileSync(raw, data);
      execFileSync('python3', [join(import.meta.dirname, 'matter-sheet.py'), raw, join(out, `${name}.png`), String(sheet.px), String(sheet.across), `${sheet.title}. Offline drawing: engine shader, software WebGPU, plain light, no cast shadows`, ...sheet.panels.map(p => p.label)], { stdio: 'inherit' });
      console.log(name, `${sheet.panels.length} panels, ${Math.round(ms)} ms in software`);
    }
  }
} finally { await browser?.close(); await server.close(); rmSync(dir, { recursive: true, force: true }); }
process.exit(bad);
