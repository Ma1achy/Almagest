// Runs the first light's own shader and store (kinds/cosmos/early-universe/background/first-light-pass.gpu.ts) in the software browser, with answers of the makers taken from files, and hands back numbers.
//   node tools/studies/early/look.mjs <folder with cases.json> <out folder>
// cases.json: [{ name, width, height, focal, rows, at, settings, waves, table?, sheet? }], table: file of 4096 x 4 floats in place of the bands' own light.
// Answers: <folder>/<job>-<fields of the question joined by _>.bin, 32-bit floats; what has no file is told as missing.
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { softBrowser } from '../../cli/browser/soft-browser.mjs';
const [, , from, to] = process.argv, cases = JSON.parse(readFileSync(join(from, 'cases.json'), 'utf8'));
const raw = { name: 'raw', setup(b) { b.onResolve({ filter: /\?raw$/ }, a => ({ path: join(a.resolveDir, a.path.slice(0, -4)), namespace: 'raw' })); b.onLoad({ filter: /.*/, namespace: 'raw' }, a => ({ contents: readFileSync(a.path, 'utf8'), loader: 'text' })); } };
const code = (await build({ stdin: { contents: `export { FirstLight } from './src/kinds/cosmos/early-universe/background/first-light-pass.gpu'; export * as sky from './src/kinds/cosmos/early-universe/background/sky';`, resolveDir: process.cwd() }, bundle: true, write: false, format: 'esm', plugins: [raw], loader: { '.json': 'json' }, define: { 'import.meta.url': '"http://localhost/"' }, logLevel: 'error' })).outputFiles[0].text;
const server = createServer((q, r) => {
  const p = new URL(q.url, 'http://x').pathname;
  if (p === '/') { r.setHeader('content-type', 'text/html'); r.end('<!doctype html>'); }
  else if (p === '/code.js') { r.setHeader('content-type', 'text/javascript'); r.end(code); }
  else { const f = join(from, p.slice(1)); if (existsSync(f)) r.end(readFileSync(f)); else { r.statusCode = 204; r.end(); } }
}).listen(0);
await new Promise(y => server.once('listening', y));
const browser = await softBrowser(chromium), page = await browser.newPage();
page.on('console', m => console.log('page:', m.text())); page.on('pageerror', e => console.log('page error:', e.message));
try {
  await page.goto(`http://localhost:${server.address().port}/`);
  mkdirSync(to, { recursive: true });
  for (const c of cases) {
    const t = Date.now();
    const out = await page.evaluate(async c => {
      const { FirstLight } = await import('/code.js');
      const device = globalThis.dev ??= await (await navigator.gpu.requestAdapter()).requestDevice(); device.onuncapturederror = e => console.log(e.error.message.slice(0, 1500));
      const get = async f => { const r = await fetch('/' + f); return r.status === 200 ? new Float32Array(await r.arrayBuffer()) : null; };
      const flat = (o) => typeof o === 'object' ? Object.values(o).map(flat).join('_') : o;
      const files = globalThis.files ??= new Map(), missing = new Set(), wish = new Map();
      const jobs = { ask: (s, job, data) => { const k = `${job}-${flat(data)}`; wish.set(k, job); return k; }, hopeless: k => missing.has(k), begin() {}, idle: () => ![...wish.keys()].some(k => !files.has(k) && !missing.has(k)),
        take: () => { const all = [...wish.keys()].filter(k => files.has(k)).map(key => ({ key, made: files.get(key) })); for (const a of all) wish.delete(a.key); return all; } };
      let wake; const light = globalThis.light ??= new FirstLight(device, () => wake?.());
      for (let i = 0; i < 6; i++) {
        light.update(jobs, c.settings, c, c.waves, true);
        for (const k of [...wish.keys()]) if (!files.has(k) && !missing.has(k)) { const v = await get(k + '.bin'); if (v) files.set(k, k.startsWith('patch') ? { t: v.slice(0, v.length / 2), e: v.slice(v.length / 2) } : { v }); else missing.add(k); }
        if (!light.pipe && !c.settings.sheet) await new Promise(y => { wake = y; setTimeout(y, 60000); });
      }
      if (c.table) { device.queue.writeBuffer(light.tables, 0, await get(c.table)); light.key = ''; light.update(jobs, c.settings, c, c.waves, true); }
      const bytes = async (texture, w, h, size) => {
        const pitch = Math.ceil(w * size / 256) * 256, b = device.createBuffer({ size: pitch * h, usage: 9 }), e = device.createCommandEncoder(); let from = texture;
        e.copyTextureToBuffer({ texture: from }, { buffer: b, bytesPerRow: pitch }, [w, h]); device.queue.submit([e.finish()]); await b.mapAsync(1);
        const all = new Uint8Array(b.getMappedRange()), o = new Uint8Array(w * h * size); for (let y = 0; y < h; y++) o.set(all.subarray(y * pitch, y * pitch + w * size), y * w * size);
        let s = ''; for (let i = 0; i < o.length; i += 32768) s += String.fromCharCode(...o.subarray(i, i + 32768)); return btoa(s);
      };
      let w, h, data;
      if (c.settings.sheet) {
        w = c.width; h = c.height; const t = device.createTexture({ size: [w, h], format: 'rgba8unorm', usage: 17 }), e = device.createCommandEncoder(); light.encodeSheet(e, t.createView(), 'rgba8unorm', c.settings, c, c.waves); device.queue.submit([e.finish()]);
        data = await bytes(t, w, h, 4);
      } else {
        // the plane is only read by the sky's shader: it is copied by one of our own
        w = light.whole.width; h = light.whole.height;
        const m = device.createShaderModule({ code: '@group(0) @binding(0) var a: texture_2d<f32>; @group(0) @binding(1) var<storage, read_write> o: array<vec4f>; @compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) i: vec3u) { let n = textureDimensions(a); if (all(i.xy < n)) { o[i.y * n.x + i.x] = textureLoad(a, i.xy, 0); } }' });
        const p = device.createComputePipeline({ layout: 'auto', compute: { module: m, entryPoint: 'main' } }), s = device.createBuffer({ size: 16 * w * h, usage: 132 }), b = device.createBuffer({ size: 16 * w * h, usage: 9 }), e = device.createCommandEncoder(), q = e.beginComputePass();
        q.setPipeline(p); q.setBindGroup(0, device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: light.view }, { binding: 1, resource: { buffer: s } }] })); q.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8)); q.end();
        e.copyBufferToBuffer(s, 0, b, 0, 16 * w * h); device.queue.submit([e.finish()]); await b.mapAsync(1);
        const o = new Uint8Array(b.getMappedRange()); let t = ''; for (let i = 0; i < o.length; i += 32768) t += String.fromCharCode(...o.subarray(i, i + 32768)); data = btoa(t);
      }
      return { w, h, data, held: light.held, missing: [...missing].slice(0, 5) };
    }, c);
    writeFileSync(join(to, `${c.name}.bin`), Buffer.from(out.data, 'base64')); console.log(c.name, out.w, out.h, `${Math.round(out.held / 1e6)} MB held`, 'missing', out.missing.length ? out.missing : 0, `${(Date.now() - t) / 1000} s`);
  }
} finally { await browser.close(); server.close(); }
