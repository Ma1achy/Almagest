// Runs the shader of gas lit from inside (kinds/cosmos/early-universe/first-gas-pass.ts) in the software browser on a block and fronts from files: node tools/studies/early/gas.mjs <folder with gas.bin, front.bin> <width> <height> <out file> [bubble | first-star | first-stars | first-explosion | quasar]
// Answer: the picture before developing, four 32-bit floats a point.
import { createServer } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { softBrowser } from '../../cli/browser/soft-browser.mjs';
const [, , from, w, h, to, name = 'bubble'] = process.argv;
const raw = { name: 'raw', setup(b) { b.onResolve({ filter: /\?raw$/ }, a => ({ path: join(a.resolveDir, a.path.slice(0, -4)), namespace: 'raw' })); b.onLoad({ filter: /.*/, namespace: 'raw' }, a => ({ contents: readFileSync(a.path, 'utf8'), loader: 'text' })); } };
const code = (await build({ stdin: { contents: `export { FirstGas } from './src/kinds/cosmos/early-universe/first-gas-pass';`, resolveDir: process.cwd() }, bundle: true, write: false, format: 'esm', plugins: [raw], loader: { '.json': 'json' }, define: { 'import.meta.url': '"http://localhost/"' }, logLevel: 'error' })).outputFiles[0].text;
const server = createServer((q, r) => { const p = q.url; if (p === '/') { r.setHeader('content-type', 'text/html'); r.end('<!doctype html>'); } else if (p === '/code.js') { r.setHeader('content-type', 'text/javascript'); r.end(code); } else if (/^\/(gas|front)\.bin$/.test(p)) r.end(readFileSync(join(from, p.slice(1)))); else { r.statusCode = 404; r.end(); } }).listen(0);
await new Promise(y => server.once('listening', y));
const browser = await softBrowser(chromium), page = await browser.newPage(); page.on('console', m => console.log('page:', m.text()));
try {
  await page.goto(`http://localhost:${server.address().port}/`);
  const out = await page.evaluate(async ([w, h, name]) => {
    const { FirstGas } = await import('/code.js'), device = await (await navigator.gpu.requestAdapter()).requestDevice(); device.onuncapturederror = e => console.log(e.error.message.slice(0, 1500));
    const get = async f => new Float32Array(await (await fetch(f)).arrayBuffer()), made = { gas: await get('/gas.bin'), front: await get('/front.bin') }, g = new FirstGas(device);
    g.update({ ask: () => 'a', begin() {}, hopeless: () => false, take: () => [{ key: 'a', made }] }, 1, name, 2 * w, 2 * h, true);
    const m = device.createShaderModule({ code: '@group(0) @binding(0) var a: texture_2d<f32>; @group(0) @binding(1) var<storage, read_write> o: array<vec4f>; @compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) i: vec3u) { let n = textureDimensions(a); if (all(i.xy < n)) { o[i.y * n.x + i.x] = textureLoad(a, i.xy, 0); } }' }), p = device.createComputePipeline({ layout: 'auto', compute: { module: m, entryPoint: 'main' } });
    const s = device.createBuffer({ size: 16 * w * h, usage: 132 }), b = device.createBuffer({ size: 16 * w * h, usage: 9 }), e = device.createCommandEncoder(), q = e.beginComputePass(); q.setPipeline(p); q.setBindGroup(0, device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: g.picture.createView() }, { binding: 1, resource: { buffer: s } }] })); q.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8)); q.end(); e.copyBufferToBuffer(s, 0, b, 0, s.size); device.queue.submit([e.finish()]); await b.mapAsync(1);
    const o = new Uint8Array(b.getMappedRange()); let t = ''; for (let i = 0; i < o.length; i += 32768) t += String.fromCharCode(...o.subarray(i, i + 32768)); return btoa(t);
  }, [+w, +h, name]);
  writeFileSync(to, Buffer.from(out, 'base64'));
} finally { await browser.close(); server.close(); }
