// Light and per-band transmittance by distance: every stored shell, unpacked, against an n-point march of the same shell, and the
// composed frame against an n-point march of whole rays. Block means of the raw planes; sizes are native pixels.
Object.assign(d.closure, args.opt ?? {}); d.pages?.destroy(); d.pages = null; d.wantPages = ''; o.opticalFrame = null
await settle(A); await meter(A); d.ensureBands(1)
const pg = d.pages, n = args.ref ?? 16, k = [...d.obsNow.subarray(36, 39)], kv = (k[0] + k[1] + k[2]) / 3, area = d.obsNow[29]
const run = async f => { const e = dev.createCommandEncoder(); f(e); q.submit([e.finish()]); await idle(); check() }
async function plane(t, X, Y) { const P = Math.ceil(X * 16 / 256) * 256, b = dev.createBuffer({ size: P * Y, usage: 9 }); await run(e => e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: P }, [X, Y])); await b.mapAsync(1); const a = new Float32Array(b.getMappedRange()), r = new Float32Array(X * Y * 4); for (let y = 0; y < Y; y++) r.set(a.subarray(y * P / 4, y * P / 4 + 4 * X), y * X * 4); b.unmap(); b.destroy(); return r }
const half = x => { const s = x >> 15 ? -1 : 1, e = x >> 10 & 31, m = x & 1023; return s * (e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** -24 * m) }
pg.reset(); const kept = pg.shells.map(s => ({ E: new Float32Array(3 * s.w * s.h), t: new Float32Array(s.w * s.h) })), slices = 8
for (let i = 0; i < slices; i++) { await run(e => pg.whole(e, A, d.obsNow, d.closureKey || 'x', d.vt.bindGroup(), slices))
  for (const [j, s] of pg.shells.entries()) { const band = 2 * Math.ceil(s.h / slices / 2), y0 = i * band, rows = Math.min(band, s.h - y0), size = 8 * rows * s.pitch; if (rows <= 0) continue
    const b = dev.createBuffer({ size, usage: 9 }); await run(e => e.copyBufferToBuffer(pg.words, 0, b, 0, size)); await b.mapAsync(1); const u = new Uint32Array(b.getMappedRange()), F = cam.cameraFocalPx(A) * pg.options.shellScale / (s.half ? 2 : 1), cx = s.half ? W / 4 : W / 2, cy = s.half ? H / 4 : H / 2
    for (let y = 0; y < rows; y++) for (let x = 0; x < s.w; x++) { const c = u[y * s.pitch + x], z = 2 ** ((c >>> 27) - 24), at = (y0 + y) * s.w + x, dl = Math.hypot((2 * x + 1 - cx) / F, (2 * (y0 + y) + 1 - cy) / F, 1), f = area / (dl ** 3 * 1e-3)
      kept[j].E[3 * at] = (c & 511) * z * f; kept[j].E[3 * at + 1] = (c >>> 9 & 511) * z * f; kept[j].E[3 * at + 2] = (c >>> 18 & 511) * z * f; kept[j].t[at] = half(u[rows * s.pitch + y * s.pitch + x] & 65535) }
    b.unmap(); b.destroy() } }
// Block means: signed error of a over b in % of b (light), or in points of transmittance.
function blocks(a, b, X, Y, px, rel) { const out = {}; for (const N of [8, 32, 128]) { const B = N / px, v = []; let sa = 0; for (let y = 0; y + B <= Y; y += B) for (let x = 0; x + B <= X; x += B) { let p = 0, t = 0; for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) { const at = (y + j) * X + x + i; p += a[at]; t += b[at] } const z = 100 * (rel ? p / Math.max(t, 1e-30) - 1 : (p - t) / B / B); v.push(z); sa += z } const s = v.map(Math.abs).sort((p, r) => p - r); out[N] = { med: +s[s.length >> 1].toFixed(2), p99: +s[Math.floor(.99 * s.length)].toFixed(2), bias: +(sa / v.length).toFixed(2) } } return out }
const pick = (a, c) => { const r = new Float32Array(a.length / 3); for (let i = 0; i < r.length; i++) r[i] = a[3 * i + c]; return r }
const total = a => a.reduce((s, x) => s + x, 0)
async function reference(buf, X, Y, march) { const E = new Float32Array(3 * X * Y), Tr = new Float32Array(3 * X * Y); for (let i = 0; i < n; i++) { q.writeBuffer(buf, 0, Float32Array.of(halton(i + 1, 5), halton(i + 1, 2), halton(i + 1, 3), 1, args.filter ?? .12)); await run(march); const x = await plane(pg.host.mean[2], X, Y); for (let p = 0; p < X * Y; p++) for (let c = 0; c < 3; c++) { E[3 * p + c] += x[4 * p + 1 + c] / n; Tr[3 * p + c] += Math.exp(-k[c] * x[4 * p]) / n } } return { E, Tr } }
const out = { view: args.view, opt: args.opt, bands: k, n, shells: [] }
if (!args.frameOnly) for (const [j, s] of pg.shells.entries()) { const ref = await reference(s.acc, s.w, s.h, e => { const p = e.beginComputePass(); pg.host.march(p, s.march, 0, s.h, s.w); p.end() }), px = s.half ? 4 : 2
  const row = { shell: j, kpc: +(s.radius * 2.6 / .55).toFixed(2), light: [], T: [], ratio: [] }
  for (let c = 0; c < 3; c++) { const a = pick(kept[j].E, c), b = pick(ref.E, c), t = kept[j].t.map(x => Math.exp(-k[c] * x)); row.ratio.push(+(total(a) / total(b)).toFixed(4)); row.light.push(blocks(a, b, s.w, s.h, px, true)); row.T.push(blocks(t, pick(ref.Tr, c), s.w, s.h, px, false)) }
  out.shells.push(row); log(args.view, 'shell', row.kpc, 'kpc light/ref', row.ratio, 'light % 32px', row.light.map(x => x[32]), 'T points 32px', row.T.map(x => x[32])) }
// The composed frame for each number of shells, and today's moving frame as the control, against the mean of whole marches.
const whole = await reference(d.accBufs[0], w, h, e => { q.writeBuffer(d.accBufs[0], 32, new Float32Array(8)); units.call(d, e, [[0, 0]]) })
const judge = x => [0, 1, 2].map(c => { const a = new Float32Array(w * h), t = new Float32Array(w * h), T = pick(whole.Tr, c), E = pick(whole.E, c); for (let i = 0; i < a.length; i++) { a[i] = x[4 * i + 1 + c]; t[i] = Math.exp(-k[c] * x[4 * i]) } return { ratio: +(total(a) / total(E)).toFixed(4), T: +(100 * (total(t) - total(T)) / a.length).toFixed(2), light: blocks(a, E, w, h, 2, true), Tb: blocks(t, T, w, h, 2, false) } })
out.frames = {}
const note = (n, x) => { out.frames[n] = judge(x); log(args.view, n, 'light/ref', out.frames[n].map(x => x.ratio), 'T points', out.frames[n].map(x => x.T), '32px light', out.frames[n].map(x => x.light[32])) }
const [j0, j1, j2] = pg.host.jitter(0)
q.writeBuffer(d.accBufs[0], 0, Float32Array.of(j0, j1, j2, 1, .12)); await run(e => units.call(d, e, [[0, 0]])); note('today, before the tent', await plane(d.mean[2], w, h)); note('today', await plane(d.half[2], w, h))
for (const n of args.counts ?? [6]) { Object.assign(d.closure, { shells: n, fullShells: args.full ?? n }); d.pages.destroy(); d.pages = null; d.wantPages = ''; o.opticalFrame = null; await settle(A, true)
  const p = d.pages; p.reset(); for (let i = 0; i < slices; i++) await run(e => p.whole(e, A, d.obsNow, d.closureKey || 'x', d.vt.bindGroup(), slices)); await run(e => p.draw(e, A, d.obsNow, d.vt.bindGroup())); note(n + ' shells', await plane(p.shown[2], w, h)) }
return out
