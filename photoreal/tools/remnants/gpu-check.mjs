// Draws shells with the renderer's own shaders, alone on the sky, and adds up their light.
//   node tools/remnants/gpu-check.mjs out-prefix px '[{"kind":0,"seed":1,"n":256},...]' [zooms, e.g. 1,0.1]
// Writes out-<i>.f32 (px x px x 3 floats, as remnant.cpp does). Prints light drawn over light of the law.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import http from 'node:http'; import path from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [, , out, size, wants, zooms = '1'] = process.argv, px = +size;
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const scene = execFileSync('npx', ['vite-node', 'tools/remnants/gpu-scene.ts', wants], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 29 });
const server = http.createServer((q, s) => { s.setHeader('content-type', q.url === '/scene' ? 'application/json' : 'text/html'); s.end(q.url === '/scene' ? scene : '<html></html>'); }).listen(0);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/opt/pw-browsers/chromium', args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--enable-features=Vulkan', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--use-vulkan=swiftshader', '--no-sandbox'] });
const page = await browser.newPage(); page.setDefaultTimeout(900000);
page.on('console', m => console.log(m.text())); page.on('pageerror', e => console.log(String(e)));
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.evaluate(async () => {
  const sc = await (await fetch('/scene')).json(), ad = await navigator.gpu.requestAdapter();
  const d = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize, maxBufferSize: ad.limits.maxBufferSize, maxStorageBuffersPerShaderStage: 8 } });
  d.addEventListener('uncapturederror', e => console.log('GPU', e.error.message.slice(0, 800)));
  const U = GPUBufferUsage, S = U.STORAGE | U.COPY_DST | U.COPY_SRC, T = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST, C = GPUShaderStage.COMPUTE;
  const buf = (data, usage) => { const b = d.createBuffer({ size: Math.max(16, data.byteLength), usage: usage | U.COPY_DST }); d.queue.writeBuffer(b, 0, data); return b; };
  const f16 = v => { const f = new Float32Array([v]), x = new Uint32Array(f.buffer)[0], s = x >>> 16 & 0x8000, e = (x >>> 23 & 255) - 112, m = x >>> 13 & 1023; return e <= 0 ? s : e >= 31 ? s | 0x7bff : s | e << 10 | m; };
  const tex3 = (n, z, data) => { const t = d.createTexture({ size: [n, n, z], dimension: '3d', format: 'rgba16float', usage: T }); if (data) d.queue.writeTexture({ texture: t }, Uint16Array.from(data, f16), { bytesPerRow: 8 * n, rowsPerImage: n }, [n, n, z]); return t; };
  const n = sc.stirN, N = n + 1, stir = new Float32Array(4 * N ** 3);
  for (let i = 0; i < N ** 3; i++) { const o = i % N % n + n * (Math.floor(i / N) % N % n + n * (Math.floor(i / N / N) % n)); for (let c = 0; c < 4; c++) stir[4 * i + c] = sc.stir[4 * o + c]; }
  const atlas = d.createTexture({ size: [800, 520], format: 'rgba16float', usage: T });
  const tables = buf(Float32Array.from(sc.tables), S), nodes = new Uint32Array(16); nodes[8] = 1 << 20;
  const prims = d.createBuffer({ size: 96, usage: S }), un = b => ({ buffer: { type: 'uniform' }, resource: { buffer: b } }), ro = b => ({ buffer: { type: 'read-only-storage' }, resource: { buffer: b } });
  const items = { 0: ro(buf(Uint32Array.from(sc.systems), S)), 1: ro(buf(nodes, S)), 2: ro(prims), 3: ro(tables), 6: un(buf(new Uint32Array(12), U.UNIFORM)),
    15: { sampler: {}, resource: d.createSampler({ magFilter: 'linear', minFilter: 'linear' }) }, 16: { texture: { viewDimension: '3d' }, resource: tex3(64, 4, sc.lut).createView() },
    17: { buffer: { type: 'storage' }, resource: { buffer: d.createBuffer({ size: 16, usage: S }) } }, 22: { texture: { viewDimension: '2d-array' }, resource: d.createTexture({ size: [1, 1, 2], format: 'rgba16float', usage: T }).createView({ dimension: '2d-array' }) },
    23: { sampler: {}, resource: d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' }) }, 25: { texture: { viewDimension: '3d' }, resource: tex3(N, N, stir).createView() }, 26: { texture: {}, resource: atlas.createView() } };
  const group = skip => { const ks = Object.keys(items).filter(k => !skip.includes(+k)); const layout = d.createBindGroupLayout({ entries: ks.map(k => { const { resource, ...l } = items[k]; return { binding: +k, visibility: C, ...l }; }) });
    return { layout, bind: d.createBindGroup({ layout, entries: ks.map(k => ({ binding: +k, resource: items[k].resource })) }) }; };
  const g1b = group([26]), g1m = group([]);
  const jobL = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: C, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 112 } }, ...[1, 2, 3].map(binding => ({ binding, visibility: C, buffer: { type: 'storage' } }))] });
  const compile = async (code, layout, entry) => { const m = d.createShaderModule({ code }); for (const x of (await m.getCompilationInfo()).messages) if (x.type === 'error') console.log('WGSL', x.lineNum, x.message, code.split('\n')[x.lineNum - 1]);
    return e => d.createComputePipelineAsync({ layout, compute: { module: m, entryPoint: e ?? entry } }); };
  const buildOf = await compile(sc.build, d.createPipelineLayout({ bindGroupLayouts: [jobL, g1b.layout] })), pipes = {};
  await Promise.all([...new Set(sc.jobs.flatMap(j => j.passes.map(p => p.entry)))].map(async e => { pipes[e] = await buildOf(e); }));
  const shotL = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: C, buffer: { type: 'uniform' } }, { binding: 1, visibility: C, buffer: { type: 'storage' } }] });
  const shoot = await (await compile(sc.code, d.createPipelineLayout({ bindGroupLayouts: [shotL, g1m.layout] }), 'shoot'))();
  const read = async (b, size) => { const r = d.createBuffer({ size, usage: U.MAP_READ | U.COPY_DST }), e = d.createCommandEncoder(); e.copyBufferToBuffer(b, 0, r, 0, size); d.queue.submit([e.finish()]); await r.mapAsync(GPUMapMode.READ); return new Float32Array(r.getMappedRange()); };
  window.draw = async (k, px, zoom) => {
    const j = sc.jobs[k];
    if (window.held !== k) {
      window.held = k; const t0 = performance.now(), width = Math.ceil((j.n * 1.5 + 4) / 32) * 32;
      const work = d.createBuffer({ size: 4 * j.work, usage: S }), cells = d.createBuffer({ size: 8 * 800 * 520, usage: S }), state = d.createBuffer({ size: 48, usage: S }), jobs = buf(Uint32Array.from(j.job), U.UNIFORM);
      const bind = d.createBindGroup({ layout: jobL, entries: [{ binding: 0, resource: { buffer: jobs, size: 112 } }, ...[work, cells, state].map((buffer, i) => ({ binding: i + 1, resource: { buffer } }))] });
      d.queue.writeBuffer(tables, 16 * sc.shellRow, Float32Array.from(j.rows)); d.queue.writeBuffer(tables, 16 * (sc.shellRow + 1), Float32Array.of(0, 0, j.n, j.mapSlope));
      const pr = new Float32Array(24); pr.set(j.centre); new Uint32Array(pr.buffer)[3] = 5; pr.set([sc.shellRow, j.pcPerUnit, 5 * j.radiusPc / j.pcPerUnit, 0], 16); d.queue.writeBuffer(prims, 0, pr);
      const e = d.createCommandEncoder(), p = e.beginComputePass(); p.setBindGroup(1, g1b.bind);
      for (const q of j.passes) { p.setPipeline(pipes[q.entry]); p.setBindGroup(0, bind, [256 * q.block]); p.dispatchWorkgroups(q.x, q.y); }
      p.end(); e.copyBufferToTexture({ buffer: cells, bytesPerRow: 8 * width }, { texture: atlas }, [j.n * 1.5 + 4, j.n + 6]); e.copyBufferToBuffer(state, 0, tables, 16 * sc.shellRow, 16); d.queue.submit([e.finish()]);
      window.st = [...await read(state, 48)]; console.log(`map ${k}: ${(performance.now() - t0).toFixed(0)} ms, radius mean, least, most ${window.st.slice(0, 3).map(x => x.toFixed(2))} pc, cut ${window.st[8].toFixed(2)}`);
    }
    const half = 1.12 * window.st[2] / j.pcPerUnit / zoom, f = j.view, l = Math.hypot(f[0], f[1]), right = [-f[1] / l, f[0] / l, 0], down = [f[1] * right[2] - f[2] * right[1], f[2] * right[0] - f[0] * right[2], f[0] * right[1] - f[1] * right[0]], pix = 2 * half / px, far = 12 * j.radiusPc / j.pcPerUnit;
    const U0 = buf(Float32Array.of(...j.centre.map((x, i) => x - f[i] * far / 2), pix, ...right, px, ...down, far, ...f, 0), U.UNIFORM), shot = d.createBuffer({ size: 16 * px * px, usage: S });
    const e = d.createCommandEncoder(), p = e.beginComputePass(), t0 = performance.now(); p.setPipeline(shoot); p.setBindGroup(0, d.createBindGroup({ layout: shotL, entries: [{ binding: 0, resource: { buffer: U0 } }, { binding: 1, resource: { buffer: shot } }] })); p.setBindGroup(1, g1m.bind);
    p.dispatchWorkgroups(Math.ceil(px / 8), Math.ceil(px / 8)); p.end(); d.queue.submit([e.finish()]);
    const a = await read(shot, 16 * px * px); let ha = 0, o3 = 0; const o = new Float32Array(3 * px * px);
    for (let i = 0; i < px * px; i++) { ha += a[4 * i]; o3 += a[4 * i + 1]; o[3 * i] = a[4 * i]; o[3 * i + 1] = a[4 * i + 1]; }
    console.log(`shell ${k} zoom ${zoom}: radius ${(j.radiusPc / j.pcPerUnit / pix).toFixed(1)} px, light H-alpha ${(ha * pix * pix).toFixed(4)}, [O III] ${(o3 * pix * pix).toFixed(4)}, ${(performance.now() - t0).toFixed(0)} ms`);
    let s = ''; const b = new Uint8Array(o.buffer); for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s);
  };
});
for (let k = 0; k < JSON.parse(wants).length; k++) for (const [i, z] of zooms.split(',').entries()) {
  const b = await page.evaluate(([k, px, z]) => window.draw(k, px, z), [k, px, +z]);
  if (!i) fs.writeFileSync(`${out}-${k}.f32`, Buffer.from(b, 'base64'));
}
await browser.close(); server.close(); void os;
