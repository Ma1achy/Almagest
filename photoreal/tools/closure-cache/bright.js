// Brightness of the dust and gas light, moving and still, against a march at 1/16 of today's step (args.ref points, field filter 0.12 of
// that step) and that against 1/32. Linear light of the raw planes, 32 px blocks; the camera arrives along the move track and then holds.
await settle(A); await meter(A)
const pg = d.pages, use = pg.frame, N = 32, B = N / 2
const run = async f => { const e = dev.createCommandEncoder(); f(e); q.submit([e.finish()]); await idle(); check() }
async function plane(t) { const P = Math.ceil(w * 16 / 256) * 256, b = dev.createBuffer({ size: P * h, usage: 9 }); await run(e => e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: P }, [w, h])); await b.mapAsync(1); const a = new Float32Array(b.getMappedRange()), r = new Float32Array(w * h * 4); for (let y = 0; y < h; y++) r.set(a.subarray(y * P / 4, y * P / 4 + 4 * w), y * w * 4); b.unmap(); b.destroy(); return r }
const BX = Math.floor(w / B), BY = Math.floor(h / B)
const blocks = x => { const o = new Float64Array(3 * BX * BY); for (let y = 0; y < BY * B; y++) for (let i = 0; i < BX * B; i++) for (let c = 0; c < 3; c++) o[3 * (Math.floor(y / B) * BX + Math.floor(i / B)) + c] += x[4 * (y * w + i) + 1 + c]; return o }
async function mean(n, step, filter) { const k = Math.max(1, Math.ceil(4 / step / 2)), sum = new Float64Array(3 * BX * BY); d.ensureBands(k)
  for (let i = 0; i < n; i++) { q.writeBuffer(d.accBufs[0], 0, Float32Array.of(halton(i + 1, 5), halton(i + 1, 2), halton(i + 1, 3), 1, filter(i), step)); for (let b = 0; b < k; b++) await run(e => units.call(d, e, [[0, b]])); blocks(await plane(pg.host.mean[2])).forEach((v, j) => { sum[j] += v / n }) }
  q.writeBuffer(d.accBufs[0], 0, Float32Array.of(halton(1, 5), halton(1, 2), halton(1, 3), 1, .12, 1)); return sum }
const out = { view: args.view, options: pg.options, rows: {} }, n = args.ref ?? 6, truth = await mean(args.quick ? 1 : n, args.quick ? 1 : 1 / 16, () => .12), all = [0, 1, 2].map(c => { let s = 0; for (let i = c; i < truth.length; i += 3) s += truth[i]; return s })
function tell(name, x) { const e = [], tot = [0, 0, 0]; for (let i = 0; i < x.length; i++) { tot[i % 3] += x[i] / all[i % 3]; if (i % 3 === 1 && truth[i] > 1e-4 * all[1] / BX / BY) e.push(100 * (x[i] / truth[i] - 1)) }
  const s = e.map(Math.abs).sort((a, b) => a - b), r = { total: tot.map(v => +(100 * v - 100).toFixed(1)), mean: +(s.reduce((a, b) => a + b, 0) / s.length).toFixed(1), median: +s[s.length >> 1].toFixed(1), p99: +s[Math.floor(.99 * s.length)].toFixed(1), worst: +e.reduce((a, b) => Math.abs(b) > Math.abs(a) ? b : a, 0).toFixed(1) }; out.rows[name] = r; log(args.view, name, r)
  const at = [...Array(BX * BY).keys()].filter(i => truth[3 * i + 1] > 1e-4 * all[1] / BX / BY).map(i => [100 * (x[3 * i + 1] / truth[3 * i + 1] - 1), i % BX * N, Math.floor(i / BX) * N, truth[3 * i + 1] * BX * BY / all[1]]).sort((a, b) => a[0] - b[0]); log(args.view, name, 'darkest and brightest blocks: %, x, y, light against the mean', [...at.slice(0, 5), ...at.slice(-3)].map(v => v.map(z => +z.toFixed(2)))) }
if (!args.quick && !args.brief) {
tell('reference at 1/32', await mean(4, 1 / 32, () => .12))
tell('whole 1/16, filter 0.03', await mean(4, 1 / 16, () => .03))
tell('today moving (1 frame)', blocks(await (async () => { await mean(1, 1, () => .12); return plane(pg.host.half[2]) })()))
tell('today still (16 frames)', await mean(16, 1, i => i ? .03 : .12))
tell('16 frames, filter 0.12', await mean(16, 1, () => .12))
tell('whole 1/4, 4 frames', await mean(4, .25, () => .12))
tell('whole 1/8, 4 frames', await mean(4, .125, () => .12))
}
d.ensureBands(1); d.lastMarch = ''; d.lastFrame = -1; pg.frame = use; holding(true)
const show = async name => tell(name, blocks(await plane(pg.shown[2])))
const last = args.warm ?? 60; pg.reset(); for (let i = -last; i <= 0; i++) { o.opticalFrame = null; frame(poseAt('move', i)); await idle(); check() } await show('shells moving')
for (let i = 0; i < 45; i++) { o.opticalFrame = null; frame(A); await idle(); check() } await show('shells still')
return out
