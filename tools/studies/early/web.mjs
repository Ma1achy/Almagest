// Runs the web's own shader and store (kinds/cosmos/early-universe/web/pass.gpu.ts) in the software browser on blocks from files: node tools/studies/early/web.mjs <folder with web.json> <out file>
// web.json: { width, height, view, blocks: [name] }; <name>.json holds span, halos and cell, <name>.bin the 16-bit displacements. Answer: matter and matter times heat, 32-bit floats, half size.
import { createServer } from 'node:http';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { softBrowser } from '../../cli/browser/soft-browser.mjs';
const [, , from, to] = process.argv;
const raw = { name: 'raw', setup(b) { b.onResolve({ filter: /\?raw$/ }, a => ({ path: join(a.resolveDir, a.path.slice(0, -4)), namespace: 'raw' })); b.onLoad({ filter: /.*/, namespace: 'raw' }, a => ({ contents: readFileSync(a.path, 'utf8'), loader: 'text' })); } };
const code = (await build({ stdin: { contents: `export { EarlyWeb } from './src/kinds/cosmos/early-universe/web/pass.gpu';`, resolveDir: process.cwd() }, bundle: true, write: false, format: 'esm', plugins: [raw], loader: { '.json': 'json' }, define: { 'import.meta.url': '"http://localhost/"' }, logLevel: 'error' })).outputFiles[0].text;
const server = createServer((q, r) => { const p = new URL(q.url, 'http://x').pathname; if (p === '/') { r.setHeader('content-type', 'text/html'); r.end('<!doctype html>'); } else if (p === '/code.js') { r.setHeader('content-type', 'text/javascript'); r.end(code); } else { const f = join(from, p.slice(1)); if (existsSync(f)) r.end(readFileSync(f)); else { r.statusCode = 404; r.end(); } } }).listen(0);
await new Promise(y => server.once('listening', y));
const browser = await softBrowser(chromium), page = await browser.newPage(); page.on('console', m => console.log('page:', m.text()));
try {
  await page.goto(`http://localhost:${server.address().port}/`);
  const t = Date.now(), out = await page.evaluate(async () => {
    const { EarlyWeb } = await import('/code.js'), job = await (await fetch('/web.json')).json(), ad = await navigator.gpu.requestAdapter(), device = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize } });
    device.onuncapturederror = e => console.log(e.error.message.slice(0, 1500));
    const w = new EarlyWeb(device), v = { ...job.view, redshift: () => 0 }, all = {};
    for (const n of job.blocks) { const j = await (await fetch(`/${n}.json`)).json(); all[`${j.cell}`] = { moved: new Int16Array(await (await fetch(`/${n}.bin`)).arrayBuffer()), span: Float32Array.from(j.span), halos: Float32Array.from(j.halos) }; }
    let asked = []; const jobs = { ask: (s, n, d) => { const k = String(d.cell); asked.push(k); return k; }, hopeless: k => !all[k], begin() {}, idle: () => true, take: () => asked.filter(k => all[k]).map(key => ({ key, made: all[key] })) };
    for (let i = 0; i < 3; i++) { asked = []; w.update(jobs, v, job.width, job.height, true); }
    const s = w.sums[w.front], b = device.createBuffer({ size: s.size, usage: 9 });
    // the sums are not made to be copied from: a shader of our own hands them on
    const m = device.createShaderModule({ code: '@group(0) @binding(0) var<storage, read> a: array<u32>; @group(0) @binding(1) var<storage, read_write> o: array<u32>; @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) i: vec3u) { let q = i.x + i.y * 65536u; if (q < arrayLength(&a)) { o[q] = a[q]; } }' }), p = device.createComputePipeline({ layout: 'auto', compute: { module: m, entryPoint: 'main' } }), c = device.createBuffer({ size: s.size, usage: 132 }), e = device.createCommandEncoder(), q = e.beginComputePass();
    q.setPipeline(p); q.setBindGroup(0, device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: s } }, { binding: 1, resource: { buffer: c } }] })); q.dispatchWorkgroups(1024, Math.ceil(s.size / 4 / 65536)); q.end(); e.copyBufferToBuffer(c, 0, b, 0, s.size); device.queue.submit([e.finish()]); await b.mapAsync(1);
    const o = new Uint8Array(b.getMappedRange()); let x = ''; for (let i = 0; i < o.length; i += 32768) x += String.fromCharCode(...o.subarray(i, i + 32768));
    return { data: btoa(x), held: w.held, missing: w.missing };
  });
  writeFileSync(to, Buffer.from(out.data, 'base64')); console.log(`${(Date.now() - t) / 1000} s, ${Math.round(out.held / 1e6)} MB held`);
} finally { await browser.close(); server.close(); }
