// What every frame of a flight is made of, by GPU timestamps on the app's own passes: exclusive lock. The passes of the shells are cut at each
// pipeline, all others are timed whole. args: view, opt, legs as film.js. Per frame: ms by part, work of the copies (rowCosts units), wall time
// (submit to done), time spent encoding.
// variants: [[name, closure options, walk]]: versions flown in turns, block frames each, back and forth, so that other work on the GPU meets all
// alike; every block's medians are given against the first version's. Each has its own shells and its own place on the path, except with walk
// (floats 16.. of the live part's u_acc), which shares the first one's shells. options null: no shells. The raster shows the last version's planes.
const base = { ...d.closure, ...args.opt }, sets = []
d.pages?.destroy(); d.pages = null
for (const [name, opt, walk] of args.variants ?? [['', {}]]) {
  if (walk && sets.length) { sets.push({ ...sets[0], name, walk, own: sets[0] }); continue }
  const x = { name, walk: walk ?? [0, 0, 0, 0], closure: opt ? { ...base, ...opt } : { ...d.closure, on: false }, at: 0, pages: null }
  if (opt) { d.closure = x.closure; d.pages = null; d.wantPages = ''; await settle(A); x.pages = d.pages }
  sets.push(x)
}
const MOST = 2000, qs = dev.createQuerySet({ type: 'timestamp', count: 2 * MOST }), res = dev.createBuffer({ size: 16 * MOST, usage: 516 }), rb = dev.createBuffer({ size: 16 * MOST, usage: 9 })
let labels = [], where = '', cur = ''
const stamp = l => { const i = labels.push(l) - 1; if (i >= MOST) throw Error('too many passes'); return { querySet: qs, beginningOfPassWriteIndex: 2 * i, endOfPassWriteIndex: 2 * i + 1 } }
const legs = args.legs ?? [[290, 1]], poses = []; let at = 0, turn = 0
const turned = c => { const m = cam.cameraRotationMatrix(c), t = turn / cam.cameraFocalPx(c), C = Math.cos(t), S = Math.sin(t), R = new Float64Array(9); for (let i = 0; i < 3; i++) { R[i] = C * m[i] + S * m[6 + i]; R[3 + i] = m[3 + i]; R[6 + i] = C * m[6 + i] - S * m[i] } c.flyQuat = cam.mat3ToQuat(R); return c }
for (const [n, v, r = 0] of legs) for (let i = 0; i < n; i++) { const c = poseAt('move', at); poses.push(turn ? turned(c) : c); at += v; turn += r }
await settle(poses[0]); await meter(poses[0]); holding(true)
const named = new Map()
for (const { pages: pg, own } of sets) { if (!pg || own) continue
const host = pg.host; for (const [k, n] of [[host.froxelPipe, 'froxel'], [pg.tentPipe, 'tent'], [pg.coverPipe, 'cover'], [pg.readPipe, 'read'], [pg.packPipe, 'pack']]) named.set(k, n)
const march = host.march; host.march = (p, bg, ...a) => { const j = pg.shells.findIndex(s => s.march === bg); cur = bg === pg.nearBg ? 'near' : bg === pg.fillBg ? 'enter' : 'shell' + j; march.call(host, p, bg, ...a); cur = '' }
for (const k of ['build', 'draw']) { const f = pg[k]; pg[k] = function (...a) { where = k; try { return f.apply(pg, a) } finally { where = '' } } } }
const cut = begin => { let p = null; const g = new Map(); return {
  setPipeline(x) { p?.end(); p = begin({ timestampWrites: stamp(cur || (where === 'build' ? 'copy ' : '') + (named.get(x) ?? '?')) }); p.setPipeline(x); for (const [i, b] of g) p.setBindGroup(i, ...b) },
  setBindGroup(i, ...b) { g.set(i, b); p?.setBindGroup(i, ...b) }, dispatchWorkgroups(...a) { p.dispatchWorkgroups(...a) }, dispatchWorkgroupsIndirect(...a) { p.dispatchWorkgroupsIndirect(...a) }, end() { p?.end() }, pushDebugGroup() { }, popDebugGroup() { } } }
// Every other pass goes by the slot it asks its timestamps for just before it begins (frame-graph.ts).
const SLOTS = { 0: 'lod', 1: 'lod', 2: 'lod', 3: 'lod', 4: 'lod', 5: 'clear', 6: 'cull', 9: 'prefix', 10: 'scatter', 11: 'sort', 12: 'raster', 13: 'telescope', 16: 'compose', 18: 'exposure', 19: 'scene', 29: 'dust', 30: 'deposit' }
let part = ''; const fc = r.frameCtx ?? o.frameCtx; for (const k of ['timestampWrites', 'renderTimestampWrites']) { const f = fc[k]; fc[k] = (slot, on) => { part = SLOTS[slot] ?? 'slot ' + slot; return f(slot, on) } }
const partOf = x => { const p = part; part = ''; return x.label || p }
const make = dev.createCommandEncoder.bind(dev)
dev.createCommandEncoder = x => { const e = make(x), c = e.beginComputePass.bind(e), r = e.beginRenderPass.bind(e)
  e.beginComputePass = (o = {}) => where ? cut(c) : c({ ...o, timestampWrites: stamp('rest ' + (partOf(o) || 'compute')) }); e.beginRenderPass = o => r({ ...o, timestampWrites: stamp('rest ' + (partOf(o) || 'render')) }); return e }
const rows = [], med = a => [...a].sort((x, y) => x - y)[a.length >> 1], from = args.from ?? 30, block = args.block ?? 8, plan = []
if (sets.length === 1) poses.forEach(() => plan.push(sets[0])); else {
  for (const x of sets) if (!x.own) for (let i = 0; i < from; i++) plan.push(x)
  for (let k = 0; k < (args.blocks ?? 12); k++) for (const x of k % 2 ? [...sets].reverse() : sets) for (let i = 0; i < block; i++) plan.push({ ...x, of: x, k })
}
let now
for (const step of plan) { const x = step.of ?? step, y = x.own ?? x, c = poses[Math.min(y.at++, poses.length - 1)], pg = x.pages, i = y.at - 1
  if (now !== x) { if (now?.pages && now.pages !== d.pages) throw Error('shells made anew'); if ((now?.own ?? now) !== y) { d.closure = x.closure; d.pages = pg; d.lastMarch = ''; if (pg && !i) pg.reset() } if (pg && sets.length > 1) q.writeBuffer(pg.accNear, 64, Float32Array.of(...x.walk)); now = x }
  labels = []; o.opticalFrame = null; if (!pg) d.lastMarch = ''; const s = performance.now(); frame(c); const cpu = performance.now() - s; await idle(); const wall = performance.now() - s; check()
  const e = make(); e.resolveQuerySet(qs, 0, 2 * labels.length, res, 0); e.copyBufferToBuffer(res, 0, rb, 0, 16 * labels.length); q.submit([e.finish()]); await rb.mapAsync(1); const t = new BigUint64Array(rb.getMappedRange(0, 16 * labels.length)), ms = {}
  // Passes overlap (a render pass begins while the work before it still runs): each counts from the end of the pass that ended before it.
  let last = 0n; for (const i of labels.map((_, i) => i).sort((a, b) => Number(t[2 * a + 1] - t[2 * b + 1]))) { const from = t[2 * i] > last ? t[2 * i] : last, l = labels[i]; ms[l] = (ms[l] ?? 0) + Math.max(0, Number(t[2 * i + 1] - from)) / 1e6; if (t[2 * i + 1] > last) last = t[2 * i + 1] }
  const span = labels.length ? Number(t.reduce((a, b) => a > b ? a : b) - t.reduce((a, b) => a < b ? a : b)) / 1e6 : 0; rb.unmap()
  rows.push({ ms, name: x.name, k: step.k, i, load: pg?.load, first: pg?.stats.first, cpu, wall, span, at: pg?.shells.map(s => s.at), made: pg?.shells.map(s => s.back.camera ? s.slices : 0) }) }
delete dev.createCommandEncoder
for (const x of sets) {
const total = {}, R = rows.filter(r => r.name === x.name && (sets.length > 1 ? r.k !== undefined : r.i >= from)), names = [...new Set(R.flatMap(r => Object.keys(r.ms)))]
for (const n of names) total[n] = [med(R.map(r => r.ms[n] ?? 0)), R.reduce((s, r) => s + (r.ms[n] ?? 0), 0) / R.length].map(x => +x.toFixed(1))
log(args.view, args.tag ?? '', x.name, 'wall', med(R.map(r => r.wall)).toFixed(1), 'cpu', med(R.map(r => r.cpu)).toFixed(1), 'median, mean by part', JSON.stringify(total))
// The five parts of a frame, ms: median, p95, worst.
const GROUPS = { near: l => ['near', 'enter', 'froxel', 'tent', 'cover'].includes(l), refresh: l => l.startsWith('shell') || l.startsWith('copy '), read: l => l === 'read', glare: l => l === 'rest telescope' || l.startsWith('rest Telescope'), rest: () => true }
const group = l => Object.keys(GROUPS).find(g => GROUPS[g](l)), sums = R.map(r => { const g = { near: 0, refresh: 0, read: 0, glare: 0, rest: 0 }; for (const [l, x] of Object.entries(r.ms)) g[group(l)] += x; g.gpu = r.span; g.wall = r.wall; return g })
const at3 = a => { const s = [...a].sort((x, y) => x - y); return [s[s.length >> 1], s[Math.floor(.95 * s.length)], s.at(-1)].map(x => +x.toFixed(1)) }
log(args.view, args.tag ?? '', x.name, 'groups: median p95 worst', JSON.stringify(Object.fromEntries(Object.keys(sums[0]).map(k => [k, at3(sums.map(x => x[k]))]))))
x.blocks = Object.fromEntries(Object.keys(sums[0]).map(k => [k, [...new Set(R.map(r => r.k))].map(n => med(sums.filter((_, i) => R[i].k === n).map(x => x[k])))]))
// Against the first version, block by block: median, tenth and ninetieth percentile of the ratios.
if (x !== sets[0]) log(args.view, args.tag ?? '', x.name, 'of', sets[0].name, 'ratio median p10 p90', JSON.stringify(Object.fromEntries(Object.keys(x.blocks).map(k => { const r = x.blocks[k].map((v, i) => v / sets[0].blocks[k][i]).sort((a, b) => a - b); return [k, [r[r.length >> 1], r[Math.floor(.1 * r.length)], r[Math.floor(.9 * r.length)]].map(v => +v.toFixed(2))] }))))
}
return { view: args.view, legs, rows }
