// Variants of a shell's fill timed in turn, in one page, as ratios to the first: a load on the chip that comes and goes falls on all of them.
// args: opt (closure options), shells (which), rounds, set: [{ name, walk, soft, cut, path, probe, march: [[text, text in its place]] }]. Also what each does a ray: steps, samples, octaves, on average.
// slices: [rows, ...]: the same fill cut up as the scheduler does, without and with 2 rows more on either side, in passes of their own: its time against one whole march.
// It is timed without tools/gpu-safe's pacing, so it cuts its own work.
// Work in pieces, a submit each, sized from the last piece's time from hand-over to done: about 40 ms, so that a costlier next one stays under 100. A long submit
// hangs the graphics chip for every program on it, not only for this one. record(encoder, from, count); count grows from \`first\`, and never by more than half.
const PIECE = 40, pieces = { n: 0, worst: 0, what: '' }
async function inPieces(total, record, first = 8, even = 2, what = phase) {
  for (let at = 0, n = first; at < total;) { const m = Math.min(n, total - at), e = dev.createCommandEncoder(); record(e, at, m); const t = performance.now(); q.submit([e.finish()]); await idle(); check()
    const ms = performance.now() - t; pieces.n++; if (ms > pieces.worst) { pieces.worst = ms; pieces.what = what }
    if (ms > 400 && m <= even) throw Error('stopped: the smallest piece took ' + Math.round(ms) + ' ms'); at += m; n = Math.max(even, even * Math.floor(m * Math.min(1.5, PIECE / ms) / even)) }
}
// What the shells' draw records in one pass, taken down and handed over in order: marches in pieces, the rest in passes of its own.
async function drawInPieces(pg, pose, from = 0) {
  const ops = [], march = pg.host.march, pass = new Proxy({}, { get: (_, k) => (...a) => { ops.push([k, a]) } }); pg.host.march = (p, bg, y0, rows, width, walk) => { ops.push(['march', [bg, y0, rows, width, walk]]) }
  try { pg.draw({ beginComputePass: () => pass }, pose, d.obsNow, d.vt.bindGroup(), from) } finally { pg.host.march = march }
  let rest = []; const flush = async () => { if (!rest.some(([k]) => k.startsWith('dispatch'))) { rest = []; return } const list = rest; rest = []; await inPieces(1, e => { const p = e.beginComputePass(); for (const [k, a] of list) p[k](...a); p.end() }, 1, 1, 'draw') }
  for (const [k, a] of ops) if (k === 'march') { await flush(); const [bg, y0, rows, width, walk] = a; await inPieces(rows, (e, at, n) => { const p = e.beginComputePass(); march(p, bg, y0 + at, n, width, walk); p.end() }, 8, 2, 'march in draw') } else if (k !== 'end') rest.push([k, a])
  await flush()
}
const qs = dev.createQuerySet({ type: 'timestamp', count: 2 }), res = dev.createBuffer({ size: 256, usage: 516 }), rb = dev.createBuffer({ size: 256, usage: 9 })
const T = { querySet: qs, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 }
// The same pieces for every variant, sized once from the dearest: each pays the same for being cut.
let ROWS = 8
async function whole(j) { let ms = 0; for (let y = 0; y < H1(j); y += ROWS) ms += await time(p => fill(j)(p, y, Math.min(ROWS, H1(j) - y))); return ms }
async function time(rec) { const e = dev.createCommandEncoder(), p = e.beginComputePass({ timestampWrites: T }); rec(p); p.end(); e.resolveQuerySet(qs, 0, 2, res, 0); e.copyBufferToBuffer(res, 0, rb, 0, 16); q.submit([e.finish()]); await rb.mapAsync(1); const t = new BigUint64Array(rb.getMappedRange()), x = Number(t[1] - t[0]) / 1e6; rb.unmap(); check(); return x }
Object.assign(d.closure, args.opt ?? {}); d.pages?.destroy(); d.pages = null; d.wantPages = ''; o.opticalFrame = null
await settle(A); await meter(A); const pg = d.pages; pg.reset(); const run = async f => { const e = dev.createCommandEncoder(); f(e); q.submit([e.finish()]); await idle(); check() }
for (let i = 0; i < 16; i++) await run(e => pg.whole(e, A, d.obsNow, d.closureKey || 'x', d.vt.bindGroup(), 16))
await drawInPieces(pg, A) // the live part's own bounds
d.walkPipes(); const made = Object.fromEntries(['dense1', 'denseN', 'prim'].map(k => [k, window.__ks.find(z => z.x.compute.constants.KS_WALK && z.x.compute.entryPoint === 'ks_' + k)])); if (!made.prim) throw Error('no walk pipelines seen')
const code = made.prim.code, swap = (c, a, b) => { if (c.split(a).length !== 2) throw Error('not once: ' + a); return c.replace(a, () => b) }
let counted = code + '\nvar<private> m_count: vec4f;\n'
counted = swap(counted, 'fn gamer_noise(p: vec3f) -> f32 {', 'fn gamer_noise(p: vec3f) -> f32 {\n  m_count.z += 1.0;'); counted = swap(counted, '  let h = dt / f32(count);\n', '  let h = dt / f32(count);\n  m_count.x += 1.0; m_count.y += f32(count);\n')
counted = swap(counted, 'textureStore(out_d, vec2<i32>(gid), vec4f(dv_glow.y / max(dv_glow.x, 1e-30), dv_glow.x * emis_scale, dv_lum(l_show(m_emis)), 0.0));', 'textureStore(out_d, vec2<i32>(gid), m_count);')
const pipes = {}, cache = {}
const change = (c, list) => list.reduce((c, [a, b]) => swap(c, a, b), c), mods = {}
const variant = async (v, count) => { const p = JSON.stringify([v.march, count]), module = v.march || count ? mods[p] ??= dev.createShaderModule({ code: change(count ? counted : code, v.march ?? []) }) : null, k = JSON.stringify([v.cut, v.path, v.probe, v.march, count]); return cache[k] ??= Object.fromEntries(await Promise.all(Object.entries(made).map(async ([n, z]) => [n, await dev.createComputePipelineAsync({ ...z.x, compute: { ...z.x.compute, ...(module ? { module } : {}), constants: { ...z.x.compute.constants, KS_CUT: v.cut ?? 0, GAMER_PATH: v.path ?? 0, KS_PROBE: v.probe ?? 0 } } })]))) }
for (const v of args.set) pipes[v.name] = [{ ...(await variant(v, false)), tail: null }, { ...(await variant(v, true)), tail: null }]
let now; d.walkPipes = () => now
// Shell 'near' is the part marched every frame: `plain` marches it without the walk, `step` is its step.
const acc = j => j === 'near' ? pg.accNear : pg.shells[j].acc; let plain = false
const use = (v, j, count) => { now = pipes[v.name][count]; plain = !!v.plain; if (j === 'near') q.writeBuffer(pg.accNear, 20, Float32Array.of(v.step ?? 0.5)); q.writeBuffer(acc(j), 16, Float32Array.of(v.soft ?? 0.12)); q.writeBuffer(acc(j), 64, Float32Array.of(...(v.walk ?? [64, 0.012, 1, 1]))) }
const fill = j => (p, y = 0, n = H1(j)) => j === 'near' ? pg.host.march(p, pg.nearBg, y, n, w, !plain) : pg.host.march(p, pg.shells[j].march, y, n, pg.shells[j].w, true)
const H1 = j => j === 'near' ? h : pg.shells[j].h
const reduce = dev.createComputePipeline({ layout: 'auto', compute: { module: dev.createShaderModule({ code: `@group(0) @binding(0) var t: texture_2d_array<f32>; @group(0) @binding(1) var<storage, read_write> o: array<vec4f>;
@compute @workgroup_size(8) fn main(@builtin(global_invocation_id) g: vec3u) { let n = textureDimensions(t); if (g.x >= n.y) { return; } var s = vec4f(0); for (var i = 0u; i < n.x; i++) { s += textureLoad(t, vec2u(i, g.x), 0, 0); } o[g.x] = s; }` }), entryPoint: 'main' } })
const sums = dev.createBuffer({ size: 16 * 4096, usage: 132 }), back = dev.createBuffer({ size: 16 * 4096, usage: 9 })
const counts = async (v, j) => { use(v, j, 1); await inPieces(H1(j), (e, y, n) => { const p = e.beginComputePass(); fill(j)(p, y, n); p.end() }); await run(e => { const p = e.beginComputePass(); p.setPipeline(reduce); p.setBindGroup(0, dev.createBindGroup({ layout: reduce.getBindGroupLayout(0), entries: [{ binding: 0, resource: d.depth.createView({ dimension: '2d-array' }) }, { binding: 1, resource: { buffer: sums } }] })); p.dispatchWorkgroups(512); p.end(); e.copyBufferToBuffer(sums, 0, back, 0, 16 * 4096) })
  await back.mapAsync(1); const a = new Float32Array(back.getMappedRange()), s = [0, 0, 0]; for (let y = 0; y < H1(j); y++) for (let k = 0; k < 3; k++) s[k] += a[4 * y + k]; back.unmap(); return s.map(x => +(x / H1(j) / (j === 'near' ? w : pg.shells[j].w)).toFixed(1)) }
const out = { view: args.view, radiiPc: pg.shells.map(x => Math.round(x.radius * 2600 / 0.55)), rows: {} }, base = args.set[0], pick = (a, f) => !a.length ? 1 : a.slice().sort((x, y) => x - y)[Math.floor(f * (a.length - 1) + 0.5)]
for (const j of args.shells) { const got = Object.fromEntries(args.set.map(v => [v.name, []])), rate = Object.fromEntries(args.set.map(v => [v.name, []]))
  { let most = 0; ROWS = 8; for (const v of args.set) { use(v, j, 0); for (let y = 0; y < H1(j); y += 8) most = Math.max(most, await time(p => fill(j)(p, y, Math.min(8, H1(j) - y)))) } ROWS = Math.max(8, Math.min(128, 8 * Math.floor(PIECE / most))); log('shell', j, 'worst 8 rows', most.toFixed(1), 'ms, pieces of', ROWS) }
  // Each variant between two of the first: base, a, base, b, base ... and the other way round in the next round.
  for (let r = 0; r < args.rounds; r++) { const list = args.set.slice(1); if (r % 2) list.reverse(); use(base, j, 0); let before = await whole(j); got[base.name].push(before)
    for (const v of list) { use(v, j, 0); const x = await whole(j); use(base, j, 0); const after = await whole(j); got[v.name].push(x); got[base.name].push(after); rate[v.name].push(x / Math.sqrt(before * after)); rate[base.name].push(after / before); before = after } }
  out.rows[j] = {}; for (const v of args.set) { const a = rate[v.name]; out.rows[j][v.name] = { ratio: +pick(a, 0.5).toFixed(3), from: +pick(a, 0.16).toFixed(3), to: +pick(a, 0.84).toFixed(3), counts: await counts(v, j), ms: +pick(got[v.name], 0.5).toFixed(1), least: +Math.min(...got[v.name]).toFixed(1) }; log(args.view, 'shell', j, v.name, JSON.stringify(out.rows[j][v.name])) }
  if (args.slices) { const x = pg.shells[j], S = out.rows[j].slices = {}; use(base, j, 0)
    for (const edge of [0, 2]) for (const n of args.slices) { const rate = [], starts = Array.from({ length: Math.ceil(x.h / n) }, (_, i) => i * n), skip = Math.max(1, Math.ceil(starts.length / 48))
      for (let r = 0; r < 3; r++) { const before = await whole(j); let t = 0, rows = 0; for (let i = r % skip; i < starts.length; i += skip) { const y = starts[i], a = Math.max(0, y - edge), b = Math.min(x.h, y + n + edge); rows += Math.min(n, x.h - y); t += await time(p => pg.host.march(p, x.march, a, b - a, x.w, true)) }
        const after = await whole(j); rate.push(t * x.h / rows / Math.sqrt(before * after)) }
      S[`${n}+${2 * edge}`] = [pick(rate, 0.5), pick(rate, 0), pick(rate, 1)].map(v => +v.toFixed(2)) }
    log(args.view, 'shell', j, 'slices of n rows against whole', JSON.stringify(S)) }
  await window.ccPart(JSON.stringify(out)) }
return out
