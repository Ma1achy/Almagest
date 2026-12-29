// The live disc (disc-thin.wgsl): pictures against the reference, samples, memory, times. node gpu/thin.mjs DATA VIEW [match|time|age|mass ...]; env PLAYWRIGHT, CHANNEL, SETS; SOFT=1 runs on the processor (SwiftShader): pictures and samples only, its times mean nothing
import { createServer } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)); const [data, view, ...modes] = process.argv.slice(2);
const { chromium } = createRequire(join(process.env.PLAYWRIGHT ?? here, 'x.js'))('playwright');
const server = createServer((q, r) => { const p = q.url.split('?')[0].slice(1); try { r.setHeader('content-type', p ? 'application/octet-stream' : 'text/html'); r.end(p ? readFileSync(p.endsWith('.wgsl') ? join(here, p) : join(data, view, p)) : '<!doctype html>'); } catch { r.statusCode = 404; r.end(); } });
await new Promise(r => server.listen(0, '127.0.0.1', r));
const SOFT = !!process.env.SOFT, browser = await chromium.launch({ ...(process.env.BROWSER ? { executablePath: process.env.BROWSER } : { channel: process.env.CHANNEL ?? 'chromium' }), args: ['--enable-unsafe-webgpu', ...(SOFT ? ['--disable-gpu', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--disable-gpu-watchdog'] : ['--use-angle=metal']), '--ignore-gpu-blocklist', '--disable-dawn-features=timestamp_quantization'] });
try {
  const page = await browser.newPage(); page.on('console', m => console.log(m.text())); page.on('pageerror', e => console.error(e.message)); await page.exposeFunction('save', (n, b) => writeFileSync(join(data, view, n), Buffer.from(b, 'base64')));
  await page.goto(`http://127.0.0.1:${server.address().port}/`); await page.evaluate(run, { soft: SOFT, modes, sets: JSON.parse(process.env.SETS ?? '[{}]') });
} finally { await browser.close(); server.close(); }

async function run({ soft, modes, sets }) {
  const get = async n => (await fetch('/' + n)).arrayBuffer(), text = async n => new TextDecoder().decode(await get(n)), M = JSON.parse(await text('meta.json')), F = M.F, K = M.MK;
  const ad = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (soft && !/swiftshader/i.test([ad.info?.architecture, ad.info?.device, ad.info?.description].join())) throw Error('a real chip answered in place of the processor: stopped before any work');
  const timed = ad.features.has('timestamp-query'), dev = await ad.requestDevice({ requiredFeatures: timed ? ['timestamp-query'] : [], requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize, maxBufferSize: ad.limits.maxBufferSize, maxStorageBuffersPerShaderStage: Math.min(10, ad.limits.maxStorageBuffersPerShaderStage) } });
  console.log('card', ad.info?.vendor, ad.info?.architecture, ad.info?.description, timed ? '' : 'NO TIMES'); dev.addEventListener('uncapturederror', e => console.log('GPU error: ' + e.error.message));
  const mod = dev.createShaderModule({ code: (await Promise.all(['march', 'bake', 'fast', 'thin'].map(n => text(`disc-${n}.wgsl`)))).join('\n') }), fm = dev.createShaderModule({ code: await text('disc-fill.wgsl') }); for (const m of (await mod.getCompilationInfo()).messages) if (m.type === 'error') console.log(m.lineNum, m.message);
  const pipe = (entryPoint, constants, module = mod) => dev.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint, constants } });
  const mem = (size, usage) => dev.createBuffer({ size, usage }), B = {}; for (const n of ['R', 'C', 'JT', 'T', 'bands']) { const d = await get(n + '.bin'); B[n] = mem(d.byteLength, 128 | 8); dev.queue.writeBuffer(B[n], 0, d); }
  const rep = dev.createSampler({ addressModeU: 'repeat', magFilter: 'linear', minFilter: 'linear' }), near = dev.createSampler({ addressModeU: 'repeat' }), lin = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const tex = async (dimension, size, format, bpp, n) => { const t = dev.createTexture({ dimension, size, format, usage: 4 | 2 }); dev.queue.writeTexture({ texture: t }, await get(n + '.bin'), { bytesPerRow: size[0] * bpp, rowsPerImage: size[1] }, size); return t; };
  const top = await tex('2d', [M.top[2], M.top[1], 2], 'r32float', 4, 'top'), light = await tex('3d', [M.light[2], M.light[1], M.light[0]], 'rg16float', 4, 'light'), repl = dev.createSampler({ addressModeV: 'repeat', magFilter: 'linear', minFilter: 'linear' });
  const qs = timed && dev.createQuerySet({ type: 'timestamp', count: 256 }), qb = mem(2048, 0x200 | 4);
  const params = o => {
    const a = new ArrayBuffer(304), f = new Float32Array(a), u = new Uint32Array(a), [bx, by] = o.block ?? [1, 1]; f.set([...M.eye, o.p, ...o.B[0], M.dist, ...o.B[1], o.w, ...o.B[2], o.h]); u.set([o.row ?? 0, bx, by, o.phase ?? 0], 16);
    f.set([M.lr0, M.dlr, M.r0, M.r1, M.rin, M.rout, M.a, M.ri, M.Q, M.hm, M.j0, M.j1, o.step ?? .7, o.dtau ?? .5, o.skin ?? .1, o.err ?? .005, K[0], K[1], K[3], K[4], K[8], K[9], K[10], o.count ? 1 : 0, ...F.slice(5, 9), ...F.slice(10, 14), ...F.slice(14, 18), ...F.slice(18, 22), F[2], F[3], F[4], 99, o.lim ?? .1, 0, o.since ?? 0, F[25] ?? 14, F[26], F[27], F[28], F[29] ?? 0, F[30] ?? 1, F[31] ?? 0, M.most, F[32] ?? 1], 20);
    const b = mem(304, 64 | 8); dev.queue.writeBuffer(b, 0, a); return b;
  };
  const bind = (p, e) => dev.createBindGroup({ layout: p.getBindGroupLayout(0), entries: Object.entries(e).map(([b, r]) => ({ binding: +b, resource: r instanceof GPUBuffer ? { buffer: r } : r instanceof GPUTexture ? r.createView() : r })) });
  // passes: [pipeline, entries, groups, after(encoder)]; ms of each
  async function go(list) {
    const e = dev.createCommandEncoder(); list.forEach(([p, en, g, after], i) => { const c = e.beginComputePass(timed ? { timestampWrites: { querySet: qs, beginningOfPassWriteIndex: 2 * i, endOfPassWriteIndex: 2 * i + 1 } } : {}); c.setPipeline(p); c.setBindGroup(0, bind(p, en)); c.dispatchWorkgroups(...g.map(Math.ceil)); c.end(); after?.(e); });
    const r = mem(2048, 1 | 8), n = list.length; if (timed) e.resolveQuerySet(qs, 0, 2 * n, qb, 0); e.copyBufferToBuffer(qb, 0, r, 0, 16 * n); dev.queue.submit([e.finish()]); await r.mapAsync(1); const t = new BigInt64Array(r.getMappedRange().slice(0)); r.destroy(); return Array.from({ length: n }, (_, i) => Number(t[2 * i + 1] - t[2 * i]) / 1e6);
  }
  const read = async (b, size) => { const r = mem(size, 1 | 8), e = dev.createCommandEncoder(); e.copyBufferToBuffer(b, 0, r, 0, size); dev.queue.submit([e.finish()]); await r.mapAsync(1); const a = new Float32Array(r.getMappedRange().slice(0)); r.destroy(); return a; };
  const b64 = a => { const u = new Uint8Array(a.buffer ?? a); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
  const show = v => { const s = [...v].sort((a, b) => a - b); return `${s[s.length >> 1].toFixed(2)} (least ${s[0].toFixed(2)}, 95% under ${s[Math.floor(.95 * (s.length - 1))].toFixed(2)})`; };
  // paths: one table for this camera distance
  const orbit = dev.createTexture({ size: [512, 512], format: 'rgba16float', usage: 4 | 8 }), sweep = mem(2048, 128), q0 = M.refs[0], po = await pipe('orbits'); const to = []; for (let i = 0; i < (modes.includes('time') ? 5 : 1); i++) to.push((await go([[po, { 0: params(q0), 22: orbit, 23: sweep }, [64]]]))[0]); console.log('path table 512 x 512, 2 MB, made once a camera distance, ms', show(to));
  // volume: half floats made in one small buffer, a slice of ROWS radii at a time, each copied to the texture that is read between cells
  const ROWS = 32;
  async function volume([x, y, z], thick) {
    if (thick) {                                                           // opaque discs: four channels a cell, heat by cell, light of the centre (disc-bake.wgsl)
      const V = { d: [x, y, z], thick, bytes: 0, lv: [0, 1, 2].map(l => ({ x: x >> l, y: y >> l, t: dev.createTexture({ dimension: '3d', size: [x >> l, y >> l, z], format: 'rgba8unorm', usage: 4 | 8 }) })) }; V.bytes = V.lv.reduce((s, l) => s + 4 * l.x * l.y * z, 0); V.bake = await pipe('bake'); V.half = await pipe('halve'); return V;
    }
    const V = { d: [x, y, z], lv: [0, 1, 2].map(l => ({ x: x >> l, y: y >> l, t: dev.createTexture({ dimension: '3d', size: [x >> l, y >> l, z], format: 'r16float', usage: 4 | 2 }) })) }; V.b = mem(Math.max(2 * x, 256) * ROWS * z, 128 | 4); V.bytes = V.lv.reduce((s, l) => s + 2 * l.x * l.y * z, 0) + V.b.size;
    V.bake = await pipe('bake_thin', { NX: x, NY: y, NZ: z, ROWS }); V.half = await Promise.all([1, 2].map(l => pipe('halve_thin', { NX: x >> l, NY: y >> l, NZ: z, ROWS }))); return V;
  }
  const copy = (V, l, row) => e => { const L = V.lv[l]; e.copyBufferToTexture({ buffer: V.b, bytesPerRow: Math.max(2 * L.x, 256), rowsPerImage: ROWS }, { texture: L.t, origin: [0, row, 0] }, [L.x, Math.min(ROWS, L.y), V.d[2]]); };
  const slice = (V, i, n) => V.thick ? [V.bake, { 0: params({ ...q0, row: i * V.d[1] / n }), 1: B.R, 2: B.C, 4: B.JT, 5: B.bands, 8: light, 11: repl, 12: V.lv[0].t }, [V.d[0] / 4, V.d[1] / n / 4, V.d[2] / 4]] : [V.bake, { 0: params({ ...q0, row: i * V.d[1] / n }), 1: B.R, 5: B.bands, 17: V.b }, [V.d[0] / 8, ROWS / 4, V.d[2] / 4], copy(V, 0, i * ROWS)];
  const levels = V => V.thick ? [1, 2].map(l => [V.half, { 0: params(q0), 1: B.R, 2: B.C, 12: V.lv[l].t, 16: V.lv[l - 1].t }, [V.lv[l].x / 4, V.lv[l].y / 4, V.d[2] / 4]]) : [1, 2].flatMap(l => Array.from({ length: Math.ceil(V.lv[l].y / ROWS) }, (_, i) => [V.half[l - 1], { 0: params({ ...q0, row: i * ROWS }), 16: V.lv[l - 1].t, 17: V.b }, [V.lv[l].x / 16, ROWS / 4, V.d[2] / 4], copy(V, l, i * ROWS)]));
  const fillAll = async (V, n = V.d[1] / ROWS) => { const t = await go([...Array.from({ length: n }, (_, i) => slice(V, i, n)), ...levels(V)]); return { all: t.slice(0, n).reduce((a, b) => a + b), worst: Math.max(...t.slice(0, n)), levels: t.slice(n).reduce((a, b) => a + b, 0) }; };
  const seen = {}, rays = async (V, o, img) => { const k = [V.d, V.thick, o.mixed ?? .5, o.fine ?? 3, o.far ?? 0].join(); seen[k] ??= await pipe('thin', { NX: V.d[0], NY: V.d[1], NZ: V.d[2], THICK: V.thick ? 1 : 0, MIXED: o.mixed ?? .5, FINE: o.fine ?? 3, FAR: o.far ?? 0 }); const [bx, by] = o.block ?? [1, 1]; return [seen[k], { 0: params(o), 1: B.R, 2: B.C, 6: img, 9: top, 10: o.near ? near : rep, 13: V.lv[0].t, 14: V.lv[1].t, 15: V.lv[2].t, 19: B.T, 20: orbit, 21: sweep, 24: lin }, [o.w / bx / 8, o.h / by / 8]]; };
  const fp = await pipe('main', undefined, fm), fill = (img, full, w, h, [bx, by], phase, knee) => { const a = new ArrayBuffer(48), u = mem(48, 64 | 8); new Uint32Array(a).set([w, h, 0, 0, bx, by, phase % bx, Math.floor(phase / bx)]); new Float32Array(a).set([knee, 1.3, .38, 0], 8); dev.queue.writeBuffer(u, 0, a); return [fp, { 0: u, 1: img, 2: full }, [w / 8, h / 8]]; };
  const samples = async (V, o) => { const img = mem(o.w * o.h * 16, 128 | 4); await go([await rays(V, { ...o, count: 1 }, img)]); const f = await read(img, o.w * o.h * 16); img.destroy(); let s = 0, hit = 0, most = 0; for (let i = 0; i < f.length; i += 4) { s += f[i + 3]; if (f[i] + f[i + 1] > 0) hit++; most = Math.max(most, f[i + 3]); } return `samples a ray ${(4 * s / f.length).toFixed(1)} over the frame, ${(s / hit).toFixed(1)} a ray that meets gas (${(400 * hit / f.length).toFixed(0)}% of them), most ${most}`; };
  const memo = {}; const vol = async (d, thick) => memo[d.join() + thick] ??= await volume(d, thick);
  for (const set of sets) {
    const V = await vol(set.vol ?? [512, 512, 32], !!set.thick), T = []; for (let i = 0; i < (modes.includes('time') ? 4 : 1); i++) T.push(await fillAll(V)); console.log(JSON.stringify(set)); console.log(' volume', V.d.join(' x '), (V.bytes / 1e6).toFixed(1), 'MB with its coarser levels and the slice buffer; made in ms', show(T.map(t => t.all)), 'worst slice', show(T.map(t => t.worst)), 'levels', show(T.map(t => t.levels)));
    if (modes.includes('mass')) {                                             // gas in the stored volume by radius, over that of the smooth disc, and the mean of its square
      const rows = [], [x, y, z] = V.d, stride = Math.max(x, 128), half = h => { const e = h >> 10 & 31, f = h & 1023; return e ? 2 ** (e - 15) * (1 + f / 1024) : f * 2 ** -24; }; for (let i = 0; i < y / ROWS; i++) { await go([slice(V, i, y / ROWS)]); const u = new Uint16Array((await read(V.b, 2 * stride * ROWS * z)).buffer); for (let j = 0; j < ROWS; j++) { let s = 0, q = 0; for (let k = 0; k < z; k++) for (let l = 0; l < x; l++) { const m = half(u[(k * ROWS + j) * stride + l]); s += m; q += m * m; } rows.push([M.r0 + (M.r1 - M.r0) * (i * ROWS + j + .5) / y, s / x * 7.2 / z, q / x * 7.2 / z]); } }
      await save(`mass-${set.name ?? ''}.json`, btoa(JSON.stringify(rows)));
    }
    if (modes.includes('match')) for (const q of M.refs.filter(r => r.tag.startsWith('noise'))) { const o = { ...q, ...set }, img = mem(q.w * q.h * 16, 128 | 4); await go([await rays(V, o, img)]); await save(`${set.name ?? 'thin-'}${q.tag}.bin`, b64(await read(img, q.w * q.h * 16))); img.destroy(); console.log(' ', q.tag, await samples(V, o), '| reference', q.samples.toFixed(0)); }
    const W = 3024, H = 1890, full = { ...q0, ...set, w: W, h: H, p: q0.p * q0.w / W };
    if (modes.includes('time')) {
      console.log(' ', W, 'x', H, await samples(V, full)); const img = mem(W * H * 16, 128), out = mem(W * H * 16, 128), blocks = [[1, 1], [2, 2], [4, 2]], R = {}; const N = set.n ?? 40, dt = 2 * Math.PI * 8 ** 1.5 / 240;
      for (let i = -6; i < N; i++) for (const turning of [0, 1]) for (const b of blocks) { const n = b[0] * b[1], o = { ...full, block: b, phase: ((i + 6) % n), since: turning * ((i + 6) % 16) * dt }, t = await go([await rays(V, o, img), ...(n > 1 ? [fill(img, out, W, H, b, o.phase, 1e9)] : []), ...(turning ? [slice(V, (i + 6) % (V.d[1] / ROWS), V.d[1] / ROWS)] : [])]); if (i >= 0) (R[`${turning ? 'turning' : 'still'}, 1 ray per ${n}`] ??= []).push([t[0], n > 1 ? t[1] : 0, turning ? t[t.length - 1] : 0, t.reduce((a, c) => a + c)]); }
      for (const [k, v] of Object.entries(R)) console.log(' ', k, ['rays', 'fill', 'bake slice', 'all'].map((n, j) => `${n} ${show(v.map(x => x[j]))}`).join(' | ')); img.destroy(); out.destroy();
    }
    if (modes.includes('age')) {                                              // how far a volume may age before the new one shows as a jump: old one turned on, against one made afresh
      const hash = (i, j, k, s) => { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1440662683) + Math.imul(s, 1274126177)) >>> 0; h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0; return (h ^ (h >>> 16)) >>> 0; };
      const clocks = t => { const b = []; for (let n = 0; n < 14; n++) for (let l = 0; l < 2; l++) { const jj = n + M.bandlo, L = F[1] * 2 * Math.PI * (Math.exp(1.5 * jj * M.band) + M.a), p = t / L + (hash(jj, 7, 3, 11) & 0xffff) / 65536 + .5 * l, k = Math.floor(p); b.push((p - k) * L, L, hash(jj, k, l, 5 + F[9]) & 0xfffff, hash(jj, k - 1, l, 5 + F[9]) & 0xfffff); } dev.queue.writeBuffer(B.bands, 0, new Float32Array(b)); };
      const o = { ...full, w: 960, h: 600, p: q0.p * q0.w / 960 }, dt = 2 * Math.PI * 8 ** 1.5 / 240, shot = async since => { const img = mem(o.w * o.h * 16, 128 | 4); await go([await rays(V, { ...o, since }, img)]); const f = await read(img, o.w * o.h * 16); img.destroy(); return f; };
      const t0 = K[2], frames = [2, 4, 8, 16, 32, 64], old = {}; clocks(t0); await fillAll(V); for (const n of frames) old[n] = await shot(n * dt);
      for (const n of frames) { clocks(t0 + n * dt); await fillAll(V); const f = await shot(0); let a = 0, c = 0, m = 0; for (let i = 0; i < f.length; i += 4) { a += (f[i + 1] - old[n][i + 1]) ** 2; m += f[i + 1]; c++; } console.log(`  after ${n} frames (one turn at 8 GM/c2 in 240): jump when renewed, rms over mean light ${(Math.sqrt(a / c) / (m / c)).toFixed(3)}`); } clocks(t0); await fillAll(V);
    }
  }
}
