// What every frame of a flight is made of, by GPU timestamps on the app's own passes: exclusive lock. The passes of the shells are cut at each
// pipeline, all others are timed whole. args: view, opt, legs as film.js. Per frame: ms by part, work of the copies (rowCosts units), wall time
// (submit to done), time spent encoding.
if (args.opt) { Object.assign(d.closure, args.opt); d.pages?.destroy(); d.pages = null; d.wantPages = ''; await settle(A) }
const MOST = 2000, qs = dev.createQuerySet({ type: 'timestamp', count: 2 * MOST }), res = dev.createBuffer({ size: 16 * MOST, usage: 516 }), rb = dev.createBuffer({ size: 16 * MOST, usage: 9 })
let labels = [], where = '', cur = ''
const stamp = l => { const i = labels.push(l) - 1; if (i >= MOST) throw Error('too many passes'); return { querySet: qs, beginningOfPassWriteIndex: 2 * i, endOfPassWriteIndex: 2 * i + 1 } }
const legs = args.legs ?? [[290, 1]], poses = []; let at = 0, turn = 0
const turned = c => { const m = cam.cameraRotationMatrix(c), t = turn / cam.cameraFocalPx(c), C = Math.cos(t), S = Math.sin(t), R = new Float64Array(9); for (let i = 0; i < 3; i++) { R[i] = C * m[i] + S * m[6 + i]; R[3 + i] = m[3 + i]; R[6 + i] = C * m[6 + i] - S * m[i] } c.flyQuat = cam.mat3ToQuat(R); return c }
for (const [n, v, r = 0] of legs) for (let i = 0; i < n; i++) { const c = poseAt('move', at); poses.push(turn ? turned(c) : c); at += v; turn += r }
await settle(poses[0]); await meter(poses[0]); holding(true)
const pg = d.pages, H = pg.host, named = new Map([[H.froxelPipe, 'froxel'], [pg.tentPipe, 'tent'], [pg.coverPipe, 'cover'], [pg.readPipe, 'read'], [pg.packPipe, 'pack']])
const march = H.march; H.march = (p, bg, ...a) => { const j = pg.shells.findIndex(s => s.march === bg); cur = bg === pg.nearBg ? 'near' : bg === pg.fillBg ? 'enter' : 'shell' + j; march(p, bg, ...a); cur = '' }
for (const k of ['build', 'draw']) { const f = pg[k]; pg[k] = function (...a) { where = k; try { return f.apply(pg, a) } finally { where = '' } } }
const cut = begin => { let p = null; const g = new Map(); return {
  setPipeline(x) { p?.end(); p = begin({ timestampWrites: stamp(cur || (where === 'build' ? 'copy ' : '') + (named.get(x) ?? '?')) }); p.setPipeline(x); for (const [i, b] of g) p.setBindGroup(i, ...b) },
  setBindGroup(i, ...b) { g.set(i, b); p?.setBindGroup(i, ...b) }, dispatchWorkgroups(...a) { p.dispatchWorkgroups(...a) }, dispatchWorkgroupsIndirect(...a) { p.dispatchWorkgroupsIndirect(...a) }, end() { p?.end() }, pushDebugGroup() { }, popDebugGroup() { } } }
const make = dev.createCommandEncoder.bind(dev)
dev.createCommandEncoder = x => { const e = make(x), c = e.beginComputePass.bind(e), r = e.beginRenderPass.bind(e)
  e.beginComputePass = (o = {}) => where ? cut(c) : c({ ...o, timestampWrites: stamp('rest ' + (o.label ?? 'compute')) }); e.beginRenderPass = o => r({ ...o, timestampWrites: stamp('rest ' + (o.label ?? 'render')) }); return e }
const rows = [], total = {}
pg.reset?.(); d.lastMarch = ''
for (const c of poses) { labels = []; o.opticalFrame = null; const s = performance.now(); frame(c); const cpu = performance.now() - s; await idle(); const wall = performance.now() - s; check()
  const e = make(); e.resolveQuerySet(qs, 0, 2 * labels.length, res, 0); e.copyBufferToBuffer(res, 0, rb, 0, 16 * labels.length); q.submit([e.finish()]); await rb.mapAsync(1); const t = new BigUint64Array(rb.getMappedRange(0, 16 * labels.length)), ms = {}
  labels.forEach((l, i) => { ms[l] = (ms[l] ?? 0) + Number(t[2 * i + 1] - t[2 * i]) / 1e6 }); const span = labels.length ? Number(t.reduce((a, b) => a > b ? a : b) - t.reduce((a, b) => a < b ? a : b)) / 1e6 : 0; rb.unmap()
  rows.push({ ms, load: pg.load, first: pg.stats.first, cpu, wall, span, made: pg.shells.map(s => s.back.camera ? s.slices : 0) }) }
delete dev.createCommandEncoder; H.march = march
const med = a => a.sort((x, y) => x - y)[a.length >> 1], from = args.from ?? 30, R = rows.slice(from), names = [...new Set(R.flatMap(r => Object.keys(r.ms)))]
for (const n of names) total[n] = [med(R.map(r => r.ms[n] ?? 0)), R.reduce((s, r) => s + (r.ms[n] ?? 0), 0) / R.length].map(x => +x.toFixed(1))
log(args.view, args.tag ?? '', 'wall', med(R.map(r => r.wall)).toFixed(1), 'cpu', med(R.map(r => r.cpu)).toFixed(1), 'median, mean by part', JSON.stringify(total))
return { view: args.view, legs, rows }
