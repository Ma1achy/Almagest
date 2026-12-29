// The moving pass (tile-move.wgsl) by itself, drawn by the processor.
//   node tools/galaxy-pages/move-test.mjs [picture.f32 width height out-prefix]
// 1. A page with two surfaces at different depths, moved once by several distances: texels whose content the old eye saw must be right, those it
//    did not see must be counted as lost, so that their tile is marched. 2. A strip about a marched tile. 3. A flat picture moved 1, 3 and 7 times by
//    parts of a texel, saved for the contrast that is left (move-contrast.py). Reads a texel are printed for each.
import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { readFileSync as read, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
const here = new URL('.', import.meta.url).pathname.replace(/%20/g, ' '), root = join(here, '../../src/shaders/photometric')
const load = (f, seen = new Set()) => seen.has(f) ? '' : (seen.add(f), read(f, 'utf8').replace(/^\s*\/\/ #import (\S+).*$/gm, (_, p) => load(join(dirname(f), p), seen)))
// WORD=<bits>: the place as inverse distance in so many bits, over twice the page's depth, to compare; WORD=exact: as a float.
let code = load(join(root, 'dust-closure-move.wgsl')); const WORD = process.env.WORD
if (WORD) { const cut = (f, body) => { const i = code.indexOf('fn ' + f + '('), a = code.indexOf('{\n', i), b = code.indexOf('\n}', a); code = code.slice(0, a) + '{\n' + body + code.slice(b) }, most = 2 ** (+WORD || 1) - 2
  const range = '  let a = 1.0 / (pg.cam.at.w + pg.lim.y); let b = 1.0 / (pg.cam.at.w + pg.lim.x);\n'
  cut('cl_pack', WORD === 'exact' ? '  return select(bitcast<u32>(s), 0xffffffffu, s >= CL_NONE);' : range + `  if (s >= CL_NONE) { return 0xffffffffu; }\n  return u32(round(clamp(((1.0 / (pg.cam.at.w + s) - a) / (b - a) + 0.5) / 2.0, 0.0, 1.0) * ${most}.0));`)
  cut('cl_unpack', '  if (w == 0xffffffffu) { return vec3f(CL_NONE, 0.0, 0.0); }\n' + (WORD === 'exact' ? '  return vec3f(bitcast<f32>(w), 0.0, 0.0);' : range + `  return vec3f(1.0 / ((f32(w) / ${most}.0 * 2.0 - 0.5) * (b - a) + a) - pg.cam.at.w, 0.0, 0.0);`))
  // The tiles' depth ranges are kept in 16 bits, whatever the word.
  code = code.replace('fn mv_rank(w: u32) -> u32 { return w & 0xffffu; }', 'fn mv_rank(w: u32) -> u32 { if (w == 0xffffffffu) { return 0xffffu; } return u32(clamp((cl_unpack(w).x - pg.lim.x) / (pg.lim.y - pg.lim.x), 0.0, 1.0) * 65534.0); }').replace('\nfn mv_span(', '\nfn cm_rank_word(r: u32) -> u32 { return cl_pack(mix(pg.lim.x, pg.lim.y, f32(r) / 65534.0), 0.0, 0.0); }\nfn mv_span(').replace('select(vec2u(near, far), vec2u(0xffffffffu), near > far)', 'select(vec2u(cm_rank_word(near), cm_rank_word(far)), vec2u(0xffffffffu), near > far)') }
const [picture, pw, ph, out] = process.argv.slice(2)
const server = createServer((_, r) => { r.setHeader('content-type', 'text/html'); r.end('x') }); await new Promise(f => server.listen(0, '127.0.0.1', f))
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader'] }); let bad = false
try {
  const p = await browser.newPage(); p.on('console', m => console.log(m.text())); p.on('pageerror', e => console.log('error', e.message))
  if (picture) await p.route('**/picture', r => r.fulfill({ body: read(picture) }))
  await p.exposeFunction('save', (n, s) => writeFileSync(`${out}-${n}.f32`, Buffer.from(s, 'base64')))
  await p.goto(`http://127.0.0.1:${server.address().port}`)
  bad = !await p.evaluate(run, { code, WORD, more: JSON.parse(process.env.MORE ?? '{}'), w: +pw, h: +ph, picture: !!picture })
} finally { await browser.close(); server.close() }
process.exit(+bad)

async function run({ code, WORD, more, w: pw, h: ph, picture }) {
  const dev = await (await navigator.gpu.requestAdapter()).requestDevice(); let fault = ''; dev.addEventListener('uncapturederror', e => { fault ||= e.error.message; console.log(e.error.message.slice(0, 1500)) })
  const U = GPUBufferUsage, X = GPUTextureUsage, q = dev.queue, F = 1500, LIM = [1, 40], T = 32
  const t0 = performance.now(), pipe = await dev.createComputePipelineAsync({ layout: 'auto', compute: { module: dev.createShaderModule({ code }), entryPoint: 'cl_move', constants: { MV_COUNT: 1, ...more } } }); console.log('made in', ((performance.now() - t0) / 1000).toFixed(1), 's')
  const half = new Float32Array(1), bits = new Uint32Array(half.buffer), to16 = x => { half[0] = x; const b = bits[0], e = (b >>> 23 & 255) - 112; return e <= 0 ? Math.round(x * 2 ** 24) : (e << 10) + ((b & 0x7fffff) + 4096 >>> 13) }, from16 = h => { const x = h >> 10 & 31, m = h & 1023; return x ? 2 ** (x - 15) * (1 + m / 1024) : m * 2 ** -24 }
  const wordOf = (s, c) => { if (!WORD || s === null) return word(s); if (WORD === 'exact') { half[0] = s; return bits[0] } const D = c[15], a = 1 / (D + LIM[1]), b = 1 / (D + LIM[0]); return Math.round(Math.min(1, Math.max(0, ((1 / (D + s) - a) / (b - a) + .5) / 2)) * (2 ** +WORD - 2)) }
  const word = s => s === null ? 0xffffffff : (Math.round((s - LIM[0]) / (LIM[1] - LIM[0]) * 65534) | 127 << 16 | 127 << 24) >>> 0, place = w => w === 0xffffffff ? null : LIM[0] + (w & 65535) / 65534 * (LIM[1] - LIM[0])
  const store = (w, h) => ({ span: null, light: dev.createTexture({ size: [w, h], format: 'rgba16float', usage: X.TEXTURE_BINDING | X.STORAGE_BINDING | X.COPY_DST | X.COPY_SRC }), word: dev.createTexture({ size: [w, h], format: 'r32uint', usage: X.TEXTURE_BINDING | X.STORAGE_BINDING | X.COPY_DST | X.COPY_SRC }), w, h })
  const fill = (s, f, c) => { const l = new Uint16Array(4 * s.w * s.h), d = new Uint32Array(s.w * s.h), rank = new Uint32Array(d.length); for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) { const i = y * s.w + x, [v, z] = f(x, y); l.set([to16(v), to16(v), to16(v), to16(v / 2)], 4 * i); d[i] = c ? wordOf(z, c) : word(z); rank[i] = word(z) } q.writeTexture({ texture: s.light }, l, { bytesPerRow: 8 * s.w }, [s.w, s.h]); q.writeTexture({ texture: s.word }, d, { bytesPerRow: 4 * s.w }, [s.w, s.h])
    const nx = Math.ceil(s.w / T), ny = Math.ceil(s.h / T), t = new Uint32Array(8 * nx * ny); rank.forEach((v, i) => { if ((v & 65535) === 65535) return; const k = 8 * (Math.floor(Math.floor(i / s.w) / T) * nx + Math.floor(i % s.w / T)); t[k + 4] = Math.max(t[k + 4], 65535 - (v & 65535)); t[k + 5] = Math.max(t[k + 5], v & 65535) }); s.span = dev.createBuffer({ size: t.byteLength, usage: U.STORAGE | U.COPY_DST }); q.writeBuffer(s.span, 0, t); return s }
  const get = async s => { const r8 = Math.ceil(s.w / 32) * 256, r4 = Math.ceil(s.w / 64) * 256, a = dev.createBuffer({ size: r8 * s.h, usage: 9 }), b = dev.createBuffer({ size: r4 * s.h, usage: 9 }), e = dev.createCommandEncoder(); e.copyTextureToBuffer({ texture: s.light }, { buffer: a, bytesPerRow: r8 }, [s.w, s.h]); e.copyTextureToBuffer({ texture: s.word }, { buffer: b, bytesPerRow: r4 }, [s.w, s.h]); q.submit([e.finish()]); await a.mapAsync(1); await b.mapAsync(1)
    const A = new Uint16Array(a.getMappedRange()), B = new Uint32Array(b.getMappedRange()), l = new Float32Array(s.w * s.h), z = Array(s.w * s.h); for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) { l[y * s.w + x] = from16(A[y * r8 / 2 + 4 * x]); z[y * s.w + x] = place(B[y * r4 / 4 + x]) } a.destroy(); b.destroy(); return { l, z } }
  const page = (w, h, cam) => { const f = new Float32Array(48); f.set(cam ?? [1, 0, 0, w, 0, 1, 0, h, 0, 0, 1, F, 0, 0, 0, 0]); f[23] = 1; f.set([0, 0, 1], 24); f.set(LIM, 28); f.set([w, h], 36); return f }
  const sampler = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' })
  /** Moves a copy to an eye `by` units aside. marched(tile x, y): from `fresh`. */
  const move = async (from, by, { fresh = from, marched = () => false, plain = false, was, now } = {}) => {
    const { w, h } = from, to = store(w, h), nx = Math.ceil(w / T), ny = Math.ceil(h / T), n = nx * ny, u = new Float32Array(104), list = new Uint32Array(4 * n); u.set(page(w, h, was)); u.set(page(w, h, now), 48); u.set([...by, 0], 96)
    for (let i = 0; i < n; i++) { const x = i % nx, y = Math.floor(i / nx); let flags = plain ? 512 : 0; for (let k = 0; k < 9; k++) { const a = x + k % 3 - 1, b = y + Math.floor(k / 3) - 1; if (a >= 0 && b >= 0 && a < nx && b < ny && marched(a, b)) flags |= k === 4 ? 1 : 1 << (k < 4 ? k + 1 : k) } list.set([x * T, y * T, flags, i], 4 * i) }
    const buf = (data, usage) => { const b = dev.createBuffer({ size: data.byteLength, usage: usage | U.COPY_DST | U.COPY_SRC }); q.writeBuffer(b, 0, data); return b }, stat = to.span = buf(new Uint32Array(8 * n), U.STORAGE), views = [from.light, from.word, fresh.light, fresh.word, to.light, to.word].map(t => t.createView())
    const g = dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [buf(u, U.UNIFORM), buf(list, U.STORAGE), stat].map((buffer, binding) => ({ binding, resource: { buffer } })).concat({ binding: 3, resource: sampler }, { binding: 10, resource: { buffer: from.span } }, views.map((resource, i) => ({ binding: 4 + i, resource }))) })
    const e = dev.createCommandEncoder(), c = e.beginComputePass(); c.setPipeline(pipe); c.setBindGroup(0, g); c.dispatchWorkgroups(n, 16); c.end(); const back = dev.createBuffer({ size: 32 * n, usage: 9 }); e.copyBufferToBuffer(stat, 0, back, 0, 32 * n); q.submit([e.finish()]); await back.mapAsync(1); const s = new Uint32Array(back.getMappedRange()).slice()
    let lost = 0, reads = 0; for (let i = 0; i < n; i++) { lost += s[8 * i]; reads += s[8 * i + 3] } return { to, lost, stat: s, nx, reads: reads / (w * h) }
  }
  let good = true; const say = (ok, ...x) => { good &&= ok; console.log(ok ? 'ok  ' : 'BAD ', ...x) }

  const texel = z => 2 * z / F
  if (!WORD) { // 1 to 3 have their places in the pages' own word
  // 1. A wall at 12 units, plates before it at 8, and nothing at all to the right.
  const w = 256, h = 192, plates = Array.from({ length: 14 }, (_, i) => [((i * 61) % 230 - 125) * texel(8), ((i * 37) % 180 - 90) * texel(8), (2 + (i * 5) % 17) * texel(8)])
  const world = (x, y, eye) => { const a = (2 * x + 1 - w) / F, b = (2 * y + 1 - h) / F, X8 = eye[0] + 8 * a, Y8 = eye[1] + 8 * b; if (plates.some(([u, v, r]) => Math.hypot(X8 - u, Y8 - v) < r)) return [2 + .5 * Math.sin(X8 * 25) * Math.cos(Y8 * 21), 8]
    const X12 = eye[0] + 12 * a, Y12 = eye[1] + 12 * b; return X12 > 95 * texel(12) ? [0, null] : [1 + .3 * Math.sin(X12 * 14 + Y12 * 9), 12] }
  const old = fill(store(w, h), (x, y) => world(x, y, [0, 0, 0]))
  for (const step of [0, .4, 3.3, 9.6, 21]) { // texels the wall moves by; the plates half as much again
    const by = [step * texel(12), .3 * step * texel(12), 0], { to, lost, reads, stat, nx } = await move(old, by), falseIn = new Float64Array(stat.length / 8), why = {}, { l, z } = await get(to); let seen = 0, wrong = 0, worst = 0, hidden = 0, silent = 0, deep = 0
    const kind = (x, y, eye) => world(x, y, eye)[1]
    for (let y = 26; y < h - 26; y++) for (let x = 26; x < w - 26; x++) { const [v, s] = world(x, y, by); let flat = true; for (const [a, b] of [[2, 0], [-2, 0], [0, 2], [0, -2], [2, 2], [-2, -2], [2, -2], [-2, 2]]) flat &&= kind(x + a, y + b, by) === s; if (!flat) continue
      const near_ = s ?? 12, ox = x + by[0] / texel(near_), oy = y + by[1] / texel(near_); let was = true; const gone = kind(ox, oy, [0, 0, 0]) !== s; for (const [a, b] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [-2, 2], [2, -2], [-2, -2]]) was &&= kind(ox + a, oy + b, [0, 0, 0]) === s
      const i = y * w + x, e = Math.abs(l[i] - v), dz = s === null ? z[i] !== null : z[i] === null || Math.abs(z[i] - s) > .01
      if (was) { seen++; if (e > .03 || dz) { wrong++; const k = `${s}>${z[i]?.toFixed(1)}`; why[k] ??= [0]; why[k][0]++; if (why[k].length < 4) why[k].push([x, y]) } if (!dz) worst = Math.max(worst, e) } else if (gone) { hidden++; if (e > .3) silent++; deep += +dz; if (e > .1 || dz) falseIn[Math.floor(y / T) * nx + Math.floor(x / T)]++ } }
    say(wrong <= .001 * seen, `wall moved ${step} texels: ${seen} texels the old eye saw, ${wrong} wrong, worst light error of the rest ${worst.toFixed(4)} | ${hidden} it did not see (${silent} with false light, ${deep} at a false place), ${lost} counted lost in the whole copy | ${reads.toFixed(2)} reads a texel`)
    const untold = falseIn.reduce((a, v, i) => a + Math.max(0, v - stat[8 * i]), 0), all = falseIn.reduce((a, v) => a + v, 0)
    say(untold <= .02 * all, `of ${all} false ones ${untold} were not counted by their tile`, wrong ? JSON.stringify(why) : '')
  }
  // 2. One marched tile, of light 5.
  { const fresh = fill(store(w, h), () => [5, 8]), flat = fill(store(w, h), () => [1, 12]), { to, reads } = await move(flat, [0, 0, 0], { fresh, marched: (x, y) => x === 3 && y === 2 }), { l } = await get(to), row = Array.from({ length: 12 }, (_, i) => +l[80 * w + 128 + i].toFixed(2)), up = [l[(64 - 1) * w + 110], l[(64 - 3) * w + 95], l[80 * w + 95], l[80 * w + 96], l[80 * w + 127]].map(x => +x.toFixed(2))
    say(up[3] === 5 && up[4] === 5 && row[0] < 5 && row[0] > 4 && row.every((x, i) => !i || x <= row[i - 1]) && row[9] === 1 && Math.abs(up[2] - row[0]) < .01, 'strip past a marched tile:', JSON.stringify(row), JSON.stringify(up), reads.toFixed(2), 'reads a texel') }
  // 3. A hard edge, a dark line and a single bright texel, moved seven times: past their own range nothing may ring.
  { const n = 128, at0 = fill(store(n, n), (x, y) => { const u = (x - 40) * .955 + (y - 64) * .296; return [x === 100 && y === 30 ? 5 : Math.abs(x - 90 + (y - 64) * .3) < 1 && y > 50 ? .3 : u < 0 ? .3 : 1.5, 10] }); let at = at0; let seed = 9; const r = () => (seed = seed * 48271 % 2147483647) / 2147483647
    for (let i = 1; i <= 7; i++) { at = (await move(at, [(r() - .5) * texel(10), (r() - .5) * texel(10), 0])).to; if (i === 3 || i === 7) { const { l } = await get(at); let lo = 9, hi = 0, top = 0; for (let y = 12; y < n - 12; y++) for (let x = 12; x < n - 12; x++) { const v = l[y * n + x]; lo = Math.min(lo, v); if (Math.hypot(x - 100, y - 30) > 12) hi = Math.max(hi, v); else top = Math.max(top, v) }
      say(lo > .295 && hi < 1.51, `edge .3 to 1.5 after ${i} moves: ${lo.toFixed(3)} to ${hi.toFixed(3)}; a texel of 5 among 1.5 reaches ${top.toFixed(2)}`) } } }
  }
  // 4. A tilted disc, turned as the pages turn it, against the same disc drawn for the last eye. Both eyes' cameras have the galaxy at the origin.
  if (picture) { const a = new Float32Array(await (await fetch('/picture')).arrayBuffer()), n = 512, m = 384, D = 20, f = 3400
    const cam = (az, tilt) => { const b = [Math.cos(tilt) * Math.cos(az), Math.cos(tilt) * Math.sin(az), Math.sin(tilt)], x = [-Math.sin(az), Math.cos(az), 0], y = [b[1] * x[2] - b[2] * x[1], b[2] * x[0] - b[0] * x[2], b[0] * x[1] - b[1] * x[0]]; return [...x, n, ...y, m, ...b, f, 0, 0, 0, D] }
    // The texture lies in the disc, as fine as the store's texels at its middle, both across the view and along it.
    const at = (X, Y, low) => { const u = (X * f / 2 / D + pw / 2), v = (Y * f / 2 / D * low + ph / 2), i = Math.floor(u), j = Math.floor(v), p = u - i, q = v - j; if (i < 0 || j < 0 || i > pw - 2 || j > ph - 2) return 0; const k = j * pw + i; return ((1 - q) * ((1 - p) * a[k] + p * a[k + 1]) + q * ((1 - p) * a[k + pw] + p * a[k + pw + 1])) / 64 }
    // The finest band of move-contrast.py: less a Gaussian of .7 texel.
    const G = [-2, -1, 0, 1, 2].map(x => Math.exp(-x * x / .98)), GS = G.reduce((a, b) => a + b, 0) ** 2, fine = (t, i) => { let s = 0; for (let b = -2; b <= 2; b++) for (let c = -2; c <= 2; c++) s += G[b + 2] * G[c + 2] * t[i + b * n + c]; return t[i] - s / GS }
    const draw = c => fill(store(n, m), (x, y) => { let v = 0, z = null; for (let i = 0; i < 16; i++) { const p = [x + (i % 4 + .5) / 4 - .5, y + (Math.floor(i / 4) + .5) / 4 - .5], A = (2 * p[0] + 1 - c[3]) / f, B = (2 * p[1] + 1 - c[7]) / f, s = [0, 1, 2].map(k => c[k] * A + c[4 + k] * B), d = s.map((q, k) => q - c[8 + k]), t = -(s[2] * D) / d[2] ; const P = s.map((q, k) => q * D + d[k] * t); if (Math.hypot(P[0], P[1]) < 6 && t > -9 && t < 9) { v += at(P[0], P[1], Math.abs(c[10])) / 16; z = i < 6 || z === null ? t : z } } return [v, z] }, c)
    LIM[0] = -10; LIM[1] = 10 // the texture's rows run across the view at the start, near enough
    for (const [name, tilt, step] of [['close, 8 degrees up, an eye every 4 frames', 8, .667], ['35 degrees up, every 8 frames at a wider turn', 35, 2]]) { const e = tilt * Math.PI / 180, turn = k => cam(.3 + k * step * Math.PI / 180, e); let s = draw(turn(0)); 
      for (let k = 1; k <= 7; k++) { const g = await move(s, [0, 0, 0], { was: turn(k - 1), now: turn(k) }); s = g.to; if (![1, 3, 7].includes(k)) continue
        const { l } = await get(s), ref = (await get(draw(turn(k)))).l, use = []; let sum = 0, off = 0, top = 0, over = 0, seen = 0, p0 = 0, p1 = 0
        for (let y = 40; y < m - 40; y++) for (let x = 60; x < n - 60; x++) { const i = y * n + x; if (!(ref[i] > .05)) continue; seen++; const d = 64 * (l[i] - ref[i]); off += d * d; let lo = 1e9, hi = 0; for (let b = -2; b <= 2; b++) for (let c = -2; c <= 2; c++) { lo = Math.min(lo, ref[i + b * n + c]); hi = Math.max(hi, ref[i + b * n + c]) } const o = 64 * Math.max(lo - l[i], l[i] - hi); if (o > 1) over++; top = Math.max(top, o); p0 += fine(ref, i) ** 2; p1 += fine(l, i) ** 2 }
        console.log(`disc ${name}: ${k} moves, finest contrast kept ${Math.sqrt(p1 / p0).toFixed(2)}, off by ${Math.sqrt(off / seen).toFixed(2)} levels rms, past the range about it by over a level ${(100 * over / seen).toFixed(2)} % (most ${top.toFixed(1)}), lost ${g.lost} of ${seen}, ${g.reads.toFixed(2)} reads a texel`) } }
    LIM[0] = 1; LIM[1] = 40 }
  // 5. The flat picture.
  if (picture && !WORD) { const a = new Float32Array(await (await fetch('/picture')).arrayBuffer()); let seed = 5; const r = () => (seed = seed * 48271 % 2147483647) / 2147483647
    for (const plain of [false, true]) { let at = fill(store(pw, ph), (x, y) => [a[y * pw + x] / 64, 10]), sx = 0, sy = 0
      for (let i = 1; i <= 7; i++) { const dx = r() - .5 + (i % 2 ? .5 : -.5), dy = r() - .5, m = await move(at, [dx * texel(10), dy * texel(10), 0], { plain }); at.light.destroy(); at.word.destroy(); at = m.to; sx += dx; sy += dy
        if ([1, 3, 7].includes(i)) { const { l } = await get(at), b = new Uint8Array(l.buffer); let s = ''; for (let k = 0; k < b.length; k += 32768) s += String.fromCharCode(...b.subarray(k, k + 32768)); await save((plain ? 'plain-' : '') + i, btoa(s)); console.log(plain ? 'plain' : 'cubic', i, 'moves, now', sx.toFixed(4), sy.toFixed(4), 'aside,', m.reads.toFixed(2), 'reads a texel, lost', m.lost) } } } }
  return good && !fault
}
