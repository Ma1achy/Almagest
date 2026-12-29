// Whether a scene without a living planet is drawn as before: node tools/living/same.mjs OTHER_CHECKOUT. The built-in system of both checkouts goes through the body pass in
// software; every shader text, buffer, texture, dispatch and write that the pass asks for, and every pixel it leaves, must be the same. Ends with 1 where they are not.
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { freePort } from '../free-port.mjs';
import { softBrowser } from '../soft-browser.mjs';
const roots = [resolve(process.argv[2] ?? '.'), fileURLToPath(new URL('../..', import.meta.url))], dir = mkdtempSync(join(tmpdir(), 'same-')), browser = await softBrowser(chromium), got = [];
try {
  for (const [i, root] of roots.entries()) {
    const server = await createServer({ root, configFile: false, envFile: false, cacheDir: join(dir, String(i)), define: { __ALMAGEST_BUILD_SOURCE__: JSON.stringify({ mode: 'development' }) }, server: { host: '127.0.0.1', port: await freePort(), strictPort: true, hmr: false, watch: null }, logLevel: 'error' });
    await server.listen(); const page = await browser.newPage(); page.on('pageerror', e => console.log(root, e.message));
    await page.route('**/empty.html', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' })); await page.goto(server.resolvedUrls.local[0] + 'empty.html');
    got.push(await page.evaluate(async () => {
      const [{ BodyPass }, { twoSuns, systemFrames }, { makePage }, { world }, { flightFrames }, { defaultCamera }, { MILKY_WAY_KPC_PER_UNIT: k }, { poses }] = await Promise.all(['/src/photometric/body/pass.ts', '/src/photometric/body/scene.ts', '/src/photometric/body/land/page.ts', '/src/photometric/body/land/relief.ts', '/src/photometric/scene/frames.ts', '/src/core/camera.ts', '/src/photometric/milky-way.ts', '/tests/body/poses.ts'].map(x => import(x)));
      const hash = async d => [...new Uint8Array(await crypto.subtle.digest('SHA-256', d))].slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join(''), log = [], waits = [], text = new TextEncoder(), D = GPUDevice.prototype, Q = GPUQueue.prototype, C = GPUComputePassEncoder.prototype;
      const wrap = (P, n, f) => { const real = P[n]; P[n] = function (...a) { const at = log.push(n) - 1, x = f(...a); if (x instanceof Promise) waits.push(x.then(y => { log[at] += ' ' + y; })); else log[at] += ' ' + x; return real.apply(this, a); }; };
      const view = (d, o = 0, n) => { const b = ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset + o * (d.BYTES_PER_ELEMENT ?? 1), (n ?? d.length - o) * (d.BYTES_PER_ELEMENT ?? 1)) : new Uint8Array(d, o, n ?? d.byteLength - o); return hash(b.slice()); };
      wrap(D, 'createShaderModule', d => hash(text.encode(d.code))); wrap(D, 'createBuffer', d => JSON.stringify([d.label, d.size, d.usage])); wrap(D, 'createTexture', d => JSON.stringify([d.label, d.size, d.format, d.usage])); wrap(D, 'createBindGroup', d => [...d.entries].map(e => e.binding).join());
      wrap(D, 'createComputePipeline', d => d.compute.entryPoint); wrap(D, 'createComputePipelineAsync', d => d.compute.entryPoint); wrap(Q, 'writeBuffer', (b, at, d, o, n) => view(d, o, n).then(h => `${at} ${h}`)); wrap(Q, 'writeTexture', (t, d) => view(d)); wrap(C, 'dispatchWorkgroups', (...a) => a.join());
      const dev = await (await navigator.gpu.requestAdapter()).requestDevice(), errors = []; dev.addEventListener('uncapturederror', e => errors.push(e.error.message));
      const pass = new BodyPass(dev), w = 288, h = 180, pictures = [], lands = new Map(); pass.landLayers = 1;
      pass.makePage = q => { const n = JSON.stringify([q.land, q.radiusM]); if (!lands.has(n)) lands.set(n, world(q.land, q.radiusM)); return makePage(lands.get(n), q.face, q.level, q.i, q.j); };
      for (const [name, um] of [['globe', [0.62, 0.55, 0.46]], ['near', [11, 8.5, 3.7]]]) {
        const scene = twoSuns(), camera = Object.assign(defaultCamera(w, h), poses(scene, k)[name], { width: w, height: h, focalLength_mm: undefined }), frames = flightFrames(k, systemFrames(scene));
        await pass.compile(scene); pass.scene = scene; pass.size(w, h); pass.write(camera, frames, 1e9, 1, { channels: um.map(x => [[x, 1]]), z: 0.023 });
        const e = dev.createCommandEncoder(); pass.encode(e); dev.queue.submit([e.finish()]);
        log.push('--- picture');
        const code = '@group(0) @binding(0) var a: texture_2d<u32>; @group(0) @binding(1) var t: texture_2d<f32>; @group(0) @binding(2) var d: texture_2d<f32>; @group(0) @binding(3) var<storage, read_write> o: array<vec4u>; @compute @workgroup_size(8, 8) fn m(@builtin(global_invocation_id) i: vec3u) { let s = textureDimensions(a); if (any(i.xy >= s)) { return; } o[i.y * s.x + i.x] = vec4u(textureLoad(a, i.xy, 0).x, pack4x8unorm(textureLoad(t, i.xy, 0)), bitcast<u32>(textureLoad(d, i.xy, 0).x), 0u); }';
        const pipe = dev.createComputePipeline({ layout: 'auto', compute: { entryPoint: 'm', module: dev.createShaderModule({ code }) } }), out = dev.createBuffer({ size: w * h * 16, usage: 132 }), back = dev.createBuffer({ size: w * h * 16, usage: 9 }), q = dev.createCommandEncoder(), p = q.beginComputePass();
        p.setPipeline(pipe); p.setBindGroup(0, dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [pass.light, pass.through, pass.dist].map((t, binding) => ({ binding, resource: t.createView() })).concat({ binding: 3, resource: { buffer: out } }) })); p.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8)); p.end(); q.copyBufferToBuffer(out, 0, back, 0, w * h * 16); dev.queue.submit([q.finish()]);
        await back.mapAsync(1); const all = back.getMappedRange().slice(0); pictures.push([name, await hash(all), new Uint32Array(all).filter((x, i) => i % 4 === 0 && x).length]);
      }
      await Promise.all(waits); return { log, pictures, errors, pages: pass.land.made.pages };
    }));
    await page.close(); await server.close();
  }
} finally { await browser.close(); rmSync(dir, { recursive: true, force: true }); }
const [a, b] = got, at = a.log.findIndex((x, i) => x !== b.log[i]), same = at < 0 && a.log.length === b.log.length, picture = JSON.stringify(a.pictures) === JSON.stringify(b.pictures);
console.log(`${a.log.length} and ${b.log.length} calls to the device, ${a.pages} pages of ground: ${same ? 'the same, in the same order' : `DIFFERENT from call ${at}: ${a.log[at]} | ${b.log[at]}`}`);
console.log(`pictures ${JSON.stringify(a.pictures)}: ${picture ? 'the same in every pixel' : `DIFFERENT ${JSON.stringify(b.pictures)}`}`); if (a.errors.length + b.errors.length) console.log(a.errors, b.errors);
process.exit(same && picture ? 0 : 1);
