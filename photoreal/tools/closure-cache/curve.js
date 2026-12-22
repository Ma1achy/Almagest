// Speed against setting: the page pass by GPU timestamp and whole frames, for a list of option sets (exclusive lock).
const pg = d.pages, use = pg.frame, speed = args.v ?? 1, pose = i => poseAt('move', i * speed), base = { ...pg.options }
const qs = dev.createQuerySet({ type: 'timestamp', count: 2 }), res = dev.createBuffer({ size: 256, usage: 516 }), rb = dev.createBuffer({ size: 256, usage: 9 })
const T = { querySet: qs, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 }
await settle(pose(0)); await meter(pose(0))
const stamp = [] // wall clock at the end of every frame, to set beside other users of the GPU
let timed = false; const own = (...a) => { const r = use.call(pg, ...a, T); timed ||= r; return r }
async function one(i) { timed = false; o.opticalFrame = null; const t = performance.now(); frame(pose(i)); await idle(); const ms = performance.now() - t; stamp.push([Date.now(), +ms.toFixed(1)]); check()
  let gpu = null; if (timed) { const e = dev.createCommandEncoder(); e.resolveQuerySet(qs, 0, 2, res, 0); e.copyBufferToBuffer(res, 0, rb, 0, 16); q.submit([e.finish()]); await rb.mapAsync(1); const x = new BigUint64Array(rb.getMappedRange()); gpu = Number(x[1] - x[0]) / 1e6; rb.unmap() } return { ms, gpu } }
const q3 = a => { a = a.filter(x => x !== null).sort((x, y) => x - y); return a.length ? [a[a.length >> 1], a[Math.floor(a.length * .95)], a.at(-1)].map(x => +x.toFixed(1)) : null }
const out = { view: args.view, speed, rows: [] }, sets = [null, ...args.sets], acc = sets.map(() => ({ ms: [], gpu: [], first: [] }))
for (let r = 0; r < 4; r++) for (const j of r & 1 ? sets.keys().toArray().reverse() : sets.keys()) {
  const s = sets[j]
  if (!s) { pg.frame = () => false; for (let i = 0; i < 9; i++) { const x = await one(10 + i); if (i) acc[j].ms.push(x.ms) } continue }
  if (s.none) { // the same frames with no dust work at all
    pg.frame = () => false; d.encodeUnits = () => {}; await one(0); for (let i = 1; i < (args.n ?? 80); i++) acc[j].ms.push((await one(i)).ms); d.encodeUnits = units; continue
  }
  Object.assign(pg.options, base, s); pg.frame = own; pg.reset()
  // The first page, as a held camera would have prepared it.
  await one(0); pg.start(pg.front, structuredClone(pose(0)), d.closureKey, 1, 1, d.obsNow); pg.writePage(pg.front, pose(0), d.obsNow, 0)
  { const e = dev.createCommandEncoder(), p = e.beginComputePass(); pg.build(p, pg.front, d.vt.bindGroup()); p.end(); q.submit([e.finish()]); await idle() }
  const n = args.n ?? 80; for (let i = 1; i < n; i++) { const w0 = pg.stats.whole, x = await one(i); acc[j].ms.push(x.ms); acc[j].gpu.push(x.gpu); acc[j].first.push(pg.stats.whole - w0) }
  acc[j].slices = pg.stats.slices; acc[j].points = pg.stats.points
}
sets.forEach((s, j) => { const a = acc[j], row = { set: s, slices: a.slices, points: a.points, frame: q3(a.ms), pass: q3(a.gpu), whole: a.first.reduce((x, y) => x + y, 0) }; log(row); out.rows.push({ ...row, all_ms: a.ms, all_pass: a.gpu }) })
out.stamp = stamp; return out
