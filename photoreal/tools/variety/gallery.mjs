// Draws the scene's remnants or wind bubbles with the renderer's own shaders in software WebGPU, each with all its shells.
//   NODE_PATH=$(npm root -g) node tools/variety/gallery.mjs OUT/ PX '{"class":"remnants","from":0,"count":100,"n":256}' [room]
// Writes OUT/<i>.f32 (px x px x 4 floats: H-alpha, [O III] pair, red low ions, synchrotron) and <i>.json.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [, , out, size, wants, frame = '1.25'] = process.argv, px = +size;
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const scene = execFileSync('npx', ['vite-node', 'tools/variety/scene.ts', wants], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 29 });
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
  const atlasOf = n => d.createTexture({ size: [Math.ceil((n * 1.5 + 4) / 32) * 32, n + 8], format: 'rgba16float', usage: T });
  const tables = buf(Float32Array.from(sc.tables), S), nodes = new Uint32Array(16); nodes[8] = 1 << 20;
  const prims = d.createBuffer({ size: 96, usage: S }), un = b => ({ buffer: { type: 'uniform' }, resource: { buffer: b } }), ro = b => ({ buffer: { type: 'read-only-storage' }, resource: { buffer: b } });
  const items = { 0: ro(buf(Uint32Array.from(sc.systems), S)), 1: ro(buf(nodes, S)), 2: ro(prims), 3: ro(tables), 6: un(buf(new Uint32Array(12), U.UNIFORM)),
    15: { sampler: {}, resource: d.createSampler({ magFilter: 'linear', minFilter: 'linear' }) }, 16: { texture: { viewDimension: '3d' }, resource: tex3(64, 4, sc.lut).createView() },
    17: { buffer: { type: 'storage' }, resource: { buffer: d.createBuffer({ size: 16, usage: S }) } }, 22: { texture: { viewDimension: '2d-array' }, resource: d.createTexture({ size: [1, 1, 2], format: 'rgba16float', usage: T }).createView({ dimension: '2d-array' }) },
    24: { texture: {}, resource: atlasOf(8).createView() }, 23: { sampler: {}, resource: d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' }) }, 25: { texture: { viewDimension: '3d' }, resource: tex3(N, N, stir).createView() }, 27: { texture: {}, resource: atlasOf(8).createView() } };
  const group = skip => { const ks = Object.keys(items).filter(k => !skip.includes(+k)); const layout = d.createBindGroupLayout({ entries: ks.map(k => { const { resource, ...l } = items[k]; return { binding: +k, visibility: C, ...l }; }) });
    const bindTo = tex => d.createBindGroup({ layout, entries: ks.map(k => ({ binding: +k, resource: tex && +k === 27 ? tex.createView() : items[k].resource })) });
    return { layout, bind: bindTo(null), bindTo }; };
  const g1b = group([27]), g1m = group([]);
  const jobL = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: C, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 256 } }, ...[1, 2, 3].map(binding => ({ binding, visibility: C, buffer: { type: 'storage' } }))] });
  const compile = async (code, layout, entry) => { const m = d.createShaderModule({ code }); for (const x of (await m.getCompilationInfo()).messages) if (x.type === 'error') console.log('WGSL', x.lineNum, x.message, code.split('\n')[x.lineNum - 1]);
    return e => d.createComputePipelineAsync({ layout, compute: { module: m, entryPoint: e ?? entry } }); };
  const buildOf = await compile(sc.build, d.createPipelineLayout({ bindGroupLayouts: [jobL, g1b.layout] })), pipes = {};
  await Promise.all([...new Set(sc.jobs.flatMap(j => j.shells.flatMap(s => s.passes.map(p => p.entry))))].map(async e => { pipes[e] = await buildOf(e); }));
  const shotL = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: C, buffer: { type: 'uniform' } }, { binding: 1, visibility: C, buffer: { type: 'storage' } }] });
  const shoot = await (await compile(sc.code, d.createPipelineLayout({ bindGroupLayouts: [shotL, g1m.layout] }), 'shoot'))();
  const read = async (b, size) => { const r = d.createBuffer({ size, usage: U.MAP_READ | U.COPY_DST }), e = d.createCommandEncoder(); e.copyBufferToBuffer(b, 0, r, 0, size); d.queue.submit([e.finish()]); await r.mapAsync(GPUMapMode.READ); return new Float32Array(r.getMappedRange()); };
  const PC = sc.pcPerUnit;
  // j.front: also hand back the front itself (tools/variety/bands.py): the map's level 0, then radius, ln gas, speed and column.
  // A map stays with its shell until the object is done; its table rows are put back whenever it is used.
  const place = (j, first) => {
    d.queue.writeBuffer(tables, 16 * sc.shellRow, Float32Array.from(j.rows)); d.queue.writeBuffer(tables, 16 * (sc.shellRow + 1), Float32Array.of(0, 0, j.n, j.mapSlope));
    if (!first) d.queue.writeBuffer(tables, 16 * sc.shellRow, Float32Array.from(j.held.st.slice(0, 4)));
    const pr = new Float32Array(24); pr.set(j.centre); new Uint32Array(pr.buffer)[3] = 5; pr.set([sc.shellRow, PC, 5 * j.radiusPc / PC, 0], 16); d.queue.writeBuffer(prims, 0, pr);
  };
  const buildMap = async j => {
    if (j.held) { place(j, false); return j.held.st; }
    const width = Math.ceil((j.n * 1.5 + 4) / 32) * 32;
    const work = d.createBuffer({ size: 4 * j.work, usage: S }), cells = d.createBuffer({ size: 8 * width * (j.n + 8), usage: S }), state = d.createBuffer({ size: 48, usage: S }), jobs = buf(Uint32Array.from(j.job), U.UNIFORM);
    const bind = d.createBindGroup({ layout: jobL, entries: [{ binding: 0, resource: { buffer: jobs, size: Math.min(256, jobs.size) } }, ...[work, cells, state].map((buffer, i) => ({ binding: i + 1, resource: { buffer } }))] });
    place(j, true); const atlas = atlasOf(j.n);
    const e = d.createCommandEncoder(), p = e.beginComputePass(); p.setBindGroup(1, g1b.bind);
    for (const q of j.passes) { p.setPipeline(pipes[q.entry]); p.setBindGroup(0, bind, [256 * q.block]); p.dispatchWorkgroups(q.x, q.y); }
    p.end(); e.copyBufferToTexture({ buffer: cells, bytesPerRow: 8 * width }, { texture: atlas }, [j.n * 1.5 + 4, j.n + 6]); e.copyBufferToBuffer(state, 0, tables, 16 * sc.shellRow, 16); d.queue.submit([e.finish()]);
    const st = [...await read(state, 48)];
    if (window.fronts && !j.front) { const f = window.fronts, a = await read(work, 4 * j.work), M = j.front_m * j.front_m, at = 6 * M + 8 * j.n; j.front = { n: j.n, m: j.front_m, map: a.slice(at, at + 4 * j.n * j.n), planes: [0, 3, 4, 5].map(k => a.slice(k * M, (k + 1) * M)), st }; void f; }
    for (const b of [work, cells, state, jobs]) b.destroy(); j.held = { st, atlas, bind: g1m.bindTo(atlas) }; return st;
  };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // One picture of an object with all its shells: H-alpha, [O III], low ions (erg/s/pc^2), synchrotron (Lsun r/pc^2).
  window.draw = async (k, px, room) => {
    const o = sc.jobs[k], t0 = performance.now(), f = o.view, l = Math.hypot(f[0], f[1]), r0 = [-f[1] / l, f[0] / l, 0], d0 = cross(f, r0), c = Math.cos(o.roll), s = Math.sin(o.roll);
    const right = r0.map((x, i) => c * x + s * d0[i]), down = cross(f, right), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    // The held map, n x n pixels of p pc about (x, y) pc: light per pc^2, one shell.
    const shootMap = async (j, st, n, p, x, y) => {
      const pix = p / PC, far = 24 * st[2] / PC, q = j.centre.map((v, i) => v - o.centre[i]), at = o.centre.map((v, i) => v + f[i] * (dot(q, f) - far / 2) + (right[i] * x + down[i] * y) / PC);
      const u0 = buf(Float32Array.of(...at, pix, ...right, n, ...down, far, ...f, 0), U.UNIFORM), shot = d.createBuffer({ size: 16 * n * n, usage: S });
      const e = d.createCommandEncoder(), ps = e.beginComputePass(); ps.setPipeline(shoot); ps.setBindGroup(0, d.createBindGroup({ layout: shotL, entries: [{ binding: 0, resource: { buffer: u0 } }, { binding: 1, resource: { buffer: shot } }] })); ps.setBindGroup(1, j.held.bind);
      ps.dispatchWorkgroups(Math.ceil(n / 8), Math.ceil(n / 8)); ps.end(); d.queue.submit([e.finish()]);
      const a = await read(shot, 16 * n * n); shot.destroy(); return a;
    };
    const add = (out, j, a, n, p, x0, y0) => {
      let ha = 0, o3 = 0, low = 0; const per = 1 / PC ** 2, q = j.centre.map((v, i) => (v - o.centre[i]) * PC), cx = dot(right, q) - x0, cy = dot(down, q) - y0, sy = 0.45 * j.radiusPc;
      for (let i = 0; i < n * n; i++) {
        ha += a[4 * i]; o3 += a[4 * i + 1]; low += a[4 * i + 2]; if (sc.reads) out[4 * i + 3] += a[4 * i + 3]; for (let c = 0; c < 3; c++) out[4 * i + c] += a[4 * i + c] * per * j.light[c];
        if (j.synchrotron && !sc.reads) { const x = (i % n + 0.5 - n / 2) * p - cx, y = (Math.floor(i / n) + 0.5 - n / 2) * p - cy; out[4 * i + 3] += 1e6 * j.synchrotron * Math.exp(-0.5 * (x * x + y * y) / sy / sy) / (2 * Math.PI * sy * sy); }
      }
      return [ha, o3, low].map(x => +(x * (p / PC) ** 2).toFixed(4));
    };
    // First a coarse look at its own shells: the frame holds 98.5 % of their light.
    const own = o.shells.slice(0, o.own), n1 = 160, maps = []; let half = 0;
    for (const j of own) { const st = await buildMap(j), q = j.centre.map((v, i) => (v - o.centre[i]) * PC); half = Math.max(half, Math.hypot(dot(right, q), dot(down, q)) + st[2]); maps.push(st); }
    const coarse = new Float32Array(4 * n1 * n1), p1 = 2.1 * half / n1;
    for (const [i, j] of own.entries()) { const st = own.length > 1 ? await buildMap(j) : maps[0]; add(coarse, j, await shootMap(j, st, n1, p1, 0, 0), n1, p1, 0, 0); }
    const xs = new Float64Array(n1), ys = new Float64Array(n1); let all = 0;
    for (let i = 0; i < n1 * n1; i++) { const v = coarse[4 * i] + coarse[4 * i + 1] + coarse[4 * i + 2]; xs[i % n1] += v; ys[Math.floor(i / n1)] += v; all += v; }
    const ends = h => { let a = 0, s = 0, b = n1 - 1, t = 0; while (s + h[a] < 0.0075 * all) s += h[a++]; while (t + h[b] < 0.0075 * all) t += h[b--]; return [(a - n1 / 2) * p1, (b + 1 - n1 / 2) * p1]; };
    const [xa, xb] = ends(xs), [ya, yb] = ends(ys), x0 = (xa + xb) / 2, y0 = (ya + yb) / 2, p = room * Math.max(xb - xa, yb - ya) / px, out = new Float32Array(4 * px * px), lights = [];
    for (const [i, j] of o.shells.entries()) { const st = o.shells.length > 1 ? await buildMap(j) : maps[0]; lights.push(add(out, j, await shootMap(j, st, px, p, x0, y0), px, p, x0, y0)); void i; }
    for (const j of o.shells) { j.held.atlas.destroy(); delete j.held; }
    const pack = a => { let t = ''; const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); for (let i = 0; i < b.length; i += 32768) t += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(t); };
    const fronts = window.fronts ? own.map(j => { const f = j.front; delete j.front; return { n: f.n, m: f.m, state: f.st, map: pack(f.map), planes: f.planes.map(pack) }; }) : null;
    let str = ''; const b = new Uint8Array(out.buffer); for (let i = 0; i < b.length; i += 32768) str += String.fromCharCode(...b.subarray(i, i + 32768));
    return { data: btoa(str), fronts, index: o.index, facts: { ...o.facts, view: o.view, roll: o.roll, pcPerPixel: p, at: [x0, y0], drawn: lights, ms: Math.round(performance.now() - t0) } };
  };
  window.count = sc.jobs.length; window.fronts = sc.fronts;
});
for (let k = 0, m = await page.evaluate(() => window.count); k < m; k++) {
  const b = await page.evaluate(([k, px, r]) => window.draw(k, px, r), [k, px, +frame]);
  fs.writeFileSync(`${out}${b.index}.f32`, Buffer.from(b.data, 'base64')); fs.writeFileSync(`${out}${b.index}.json`, JSON.stringify(b.facts)); if (b.fronts) fs.writeFileSync(`${out}${b.index}.front.json`, JSON.stringify(b.fronts));
  console.log(`${b.index} ${b.facts.id} R ${b.facts.radiusPc.toFixed(1)} pc, light ${JSON.stringify(b.facts.drawn)}, ${b.facts.ms} ms`);
}
await browser.close(); server.close();
