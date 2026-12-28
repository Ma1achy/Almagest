// Runs gaslight.wgsl on the installed browser's software WebGPU and compares with sheets.py. node wgsl_check.mjs (after wgsl_case.py)
import fs from 'node:fs'; import http from 'node:http'; import { createRequire } from 'node:module';
import { softBrowser } from '../../../cli/browser/soft-browser.mjs';
const { chromium } = createRequire('/')('playwright');
const c = JSON.parse(fs.readFileSync('out/case.json')); const code = fs.readFileSync('gaslight.wgsl', 'utf8');
const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<!doctype html>'); }).listen(0); const url = `http://localhost:${srv.address().port}/`;
const b = await softBrowser(chromium);
const p = await b.newPage(); await p.goto(url); p.on('console', (m) => console.log(m.text()));
const out = await p.evaluate(async ({ c, code }) => {
  const a = await navigator.gpu.requestAdapter(); const d = await a.requestDevice(); const err = []; d.onuncapturederror = (e) => err.push(e.error.message);
  const test = code + `\n@group(2) @binding(0) var<storage, read> qs: array<vec4f>; @group(2) @binding(1) var<storage, read_write> res: array<vec4f>;
@compute @workgroup_size(64) fn probe(@builtin(global_invocation_id) i: vec3u) { if (i.x < arrayLength(&qs)) { let q = qs[i.x]; res[i.x] = vec4f(gas_light(q.x, q.y, q.z, q.w), 1.0); } }`;
  const mod = d.createShaderModule({ code: test }); const info = (await mod.getCompilationInfo()).messages.map((m) => m.type + ' ' + m.lineNum + ' ' + m.message);
  const buf = (x, usage) => { const g = d.createBuffer({ size: Math.max(16, x.byteLength), usage: usage | GPUBufferUsage.COPY_DST }); d.queue.writeBuffer(g, 0, x); return g; };
  const S = GPUBufferUsage.STORAGE, U = GPUBufferUsage.UNIFORM; const tex = d.createTexture({ size: c.dims.slice(0, 3), dimension: '3d', format: 'rgba16float', usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
  const L = Uint32Array.from(c.lines); const dims = new ArrayBuffer(32); new Uint32Array(dims).set(c.dims); new Float32Array(dims, 16).set([...c.scale, 1]);
  const r = d.createComputePipeline({ layout: 'auto', compute: { module: mod, entryPoint: 'rebuild' } }); const pr = d.createComputePipeline({ layout: 'auto', compute: { module: mod, entryPoint: 'probe' } });
  const res = d.createBuffer({ size: c.q.length * 4, usage: S | GPUBufferUsage.COPY_SRC }), back = d.createBuffer({ size: c.q.length * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const g = (pipe, n, e) => d.createBindGroup({ layout: pipe.getBindGroupLayout(n), entries: e.map(([binding, x]) => ({ binding, resource: x instanceof GPUBuffer ? { buffer: x } : x })) });
  const e = d.createCommandEncoder(); let s = e.beginComputePass(); s.setPipeline(r); s.setBindGroup(1, g(r, 1, [[0, buf(L, S)], [1, buf(Float32Array.from(c.weight), S)], [2, tex.createView()], [3, buf(new Uint8Array(dims), U)]])); s.dispatchWorkgroups(...c.dims.slice(0, 3).map((x) => Math.ceil(x / 4))); s.end();
  s = e.beginComputePass(); s.setPipeline(pr); s.setBindGroup(0, g(pr, 0, [[0, buf(Float32Array.from(c.sheet), U)], [1, tex.createView()], [2, d.createSampler({ magFilter: 'linear', minFilter: 'linear' })]])); s.setBindGroup(2, g(pr, 2, [[0, buf(Float32Array.from(c.q), S)], [1, res]])); s.dispatchWorkgroups(Math.ceil(c.q.length / 256)); s.end();
  e.copyBufferToBuffer(res, 0, back, 0, c.q.length * 4); d.queue.submit([e.finish()]); await back.mapAsync(GPUMapMode.READ); return { info, err, v: [...new Float32Array(back.getMappedRange())] };
}, { c, code });
await b.close(); srv.close(); console.log(out.info, out.err); const rel = []; for (let i = 0; i < c.ref.length; i++) for (let k = 0; k < 3; k++) rel.push(Math.abs(out.v[i * 4 + k] / c.ref[i][k] - 1)); rel.sort((x, y) => x - y); const at = (q) => rel[Math.floor(q * (rel.length - 1))];
console.log('samples', c.ref.length, 'relative difference from sheets.py: median', at(.5).toExponential(1), 'p99', at(.99).toExponential(1), 'max', at(1).toExponential(1)); if (!(at(.99) < .02) || out.err.length) process.exit(1);
