// The crafted-gas shaders against their CPU twins in a browser (software Vulkan works): node parity.mjs
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const twin = JSON.parse(execFileSync(process.execPath, [path.join(import.meta.dirname, 'run.mjs'), 'twin.ts'], { encoding: 'utf8', maxBuffer: 1 << 28 }));
const server = createServer((_, r) => r.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html>')).listen(0, '127.0.0.1');
await new Promise(ok => server.once('listening', ok));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/opt/pw-browsers/chromium', args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--enable-features=Vulkan', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--use-vulkan=swiftshader'] });
try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const got = await page.evaluate(async t => {
    const adapter = await navigator.gpu.requestAdapter(), device = await adapter.requestDevice({ requiredFeatures: adapter.features.has('float32-filterable') ? ['float32-filterable'] : [], requiredLimits: { maxStorageBuffersPerShaderStage: adapter.limits.maxStorageBuffersPerShaderStage } });
    const S = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
    const buf = (a, usage = S) => { const b = device.createBuffer({ size: Math.max(32, a.byteLength), usage }); device.queue.writeBuffer(b, 0, a); return b; };
    const half = new Uint16Array(t.stir.length), f = new Float32Array(1), i = new Uint32Array(f.buffer);
    t.stir.forEach((x, k) => { f[0] = x; const v = i[0], s = v >>> 16 & 0x8000, e = (v >>> 23 & 255) - 112, m = v & 0x7fffff; half[k] = e <= 0 ? (e < -10 ? s : s | ((m | 0x800000) >> (1 - e)) + 0x1000 >> 13) : s | (e << 10) + (m + 0x1000 >> 13); });
    const tex = device.createTexture({ size: [t.stirN, t.stirN, t.stirN], dimension: '3d', format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    device.queue.writeTexture({ texture: tex }, half, { bytesPerRow: 8 * t.stirN, rowsPerImage: t.stirN }, [t.stirN, t.stirN, t.stirN]);
    const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' }), tables = buf(new Float32Array(t.rows));
    const read = async (b, at, n) => { const r = device.createBuffer({ size: 4 * n, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }), e = device.createCommandEncoder(); e.copyBufferToBuffer(b, 4 * at, r, 0, 4 * n); device.queue.submit([e.finish()]); await r.mapAsync(GPUMapMode.READ); return Array.from(new Float32Array(r.getMappedRange())); };
    const make = async (code, entryPoint) => { const module = device.createShaderModule({ code }), bad = (await module.getCompilationInfo()).messages.filter(m => m.type === 'error'); if (bad.length) throw new Error(bad.map(m => `${m.lineNum}: ${m.message}`).join('\n')); return device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint } }); };
    const run = (pipe, groups, x, y = 1) => { const e = device.createCommandEncoder(), p = e.beginComputePass(); p.setPipeline(pipe); groups.forEach((g, k) => p.setBindGroup(k, device.createBindGroup({ layout: pipe.getBindGroupLayout(k), entries: g }))); p.dispatchWorkgroups(x, y); p.end(); device.queue.submit([e.finish()]); };
    const out = {};
    for (const [name, pts, n] of [['gas', t.pts, 4096], ['small', t.small, 3072]]) {
      const res = buf(new Float32Array(4 * n)), entries = [{ binding: 3, resource: { buffer: buf(new Float32Array(pts)) } }, { binding: 4, resource: { buffer: res } }];
      if (name === 'gas') entries.push({ binding: 0, resource: { buffer: tables } }, { binding: 1, resource: tex.createView() }, { binding: 2, resource: sampler });
      run(await make(t.probe, name), [entries], n / 64); out[name] = await read(res, 0, 4 * n);
    }
    // The real build module: only what cb_pair touches is bound.
    const n = t.N, W0 = 49152, L0 = W0 + 10 * n * n, work = new Float32Array(L0 + 8 * n * n * 2);
    t.front.forEach((x, k) => { work[L0 + 8 * k] = x; });
    const job = new ArrayBuffer(256), U = new Uint32Array(job); U[15] = 0; U[16] = n; U[18] = n + 2;
    const wb = buf(work);
    run(await make(t.build, 'cb_pair'), [[{ binding: 0, resource: { buffer: buf(new Uint8Array(job), GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST) } }, { binding: 1, resource: { buffer: wb } }, { binding: 3, resource: { buffer: buf(new Float32Array([t.meanR, 1, 1, 30, 1, t.nII, 1, 0])) } }],
      [{ binding: 3, resource: { buffer: tables } }, { binding: 15, resource: sampler }, { binding: 25, resource: tex.createView() }]], n / 8, n / 8);
    out.pair = await read(wb, W0, 4 * n * n);
    return out;
  }, twin);
  const q = (a, p) => a.sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))], show = x => x.toExponential(1);
  const top = Math.max(...twin.want.filter((_, k) => k % 4 === 0)), dn = twin.want.flatMap((w, k) => k % 4 === 0 ? [Math.abs(got.gas[k] - w) / Math.max(w, 1e-3 * top)] : []);
  const ds = twin.smallWant.map((w, k) => Math.abs(got.small[k] - w)), cover = c => c.filter((_, k) => k % 4 === 3).reduce((a, x) => a + x, 0) / twin.N ** 2;
  const dp = []; for (let k = 0; k < twin.pair.length; k += 4) if (twin.pair[k + 3] > 0.99 && got.pair[k + 3] > 0.99) dp.push(Math.abs(got.pair[k] - twin.pair[k]));
  console.log(`density: median ${show(q([...dn], 0.5))}, 99% ${show(q([...dn], 0.99))} relative`);
  console.log(`small bodies: median ${show(q([...ds], 0.5))}, worst ${show(q([...ds], 1))} absolute (peak 1; disc 30)`);
  console.log(`second pair: cover ${cover(got.pair).toFixed(4)} GPU, ${cover(twin.pair).toFixed(4)} CPU; ln a apart by median ${show(q([...dp], 0.5))}, 99% ${show(q([...dp], 0.99))} over ${dp.length} directions`);
  const ok = q(dn, 0.99) < 0.05 && q(ds, 0.999) < 1e-2 && Math.abs(cover(got.pair) / cover(twin.pair) - 1) < 0.02 && q(dp, 0.99) < 0.02;
  console.log(ok ? 'PASS' : 'FAIL'); process.exitCode = ok ? 0 : 1;
} finally { await browser.close(); server.close(); }
