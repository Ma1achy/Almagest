// Whole frames, submit to GPU done, pages against today's march in alternating blocks of one page load (exclusive lock).
// Also the pages' own pass by GPU timestamp.
const pg = d.pages, use = pg.frame, speed = args.v ?? 1, n = args.block ?? 64, pose = i => poseAt(args.track, i * speed)
const qs = dev.createQuerySet({ type: 'timestamp', count: 2 }), res = dev.createBuffer({ size: 256, usage: 516 }), rb = dev.createBuffer({ size: 256, usage: 9 })
const T = { querySet: qs, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 }
d.clock.marchMs = () => 1 // today's march in one piece
await settle(pose(0)); await meter(pose(0))
let timed = false; const orig = (...a) => { const r = use.call(pg, ...a.slice(0, 9), T, a[10]); timed ||= r; return r }
async function one(i) { timed = false; o.opticalFrame = null; const t = performance.now(); frame(pose(i)); const cpu = performance.now() - t; await idle(); const ms = performance.now() - t; check()
  let gpu = null; if (timed) { const e = dev.createCommandEncoder(); e.resolveQuerySet(qs, 0, 2, res, 0); e.copyBufferToBuffer(res, 0, rb, 0, 16); q.submit([e.finish()]); await rb.mapAsync(1); const x = new BigUint64Array(rb.getMappedRange()); gpu = Number(x[1] - x[0]) / 1e6; rb.unmap() }
  return { ms, cpu, gpu } }
const out = { view: args.view, track: args.track, speed, options: pg.options, order: args.order, pages: [], march: [], none: [] }
const arms = args.order === 'BA' ? ['march', 'pages'] : ['pages', 'march']
for (let r = 0; r < 4; r++) for (const a of r & 1 ? [...arms].reverse() : arms) {
  pg.frame = a === 'pages' ? orig : () => false
  if (a === 'pages') { pg.reset(); for (let i = 0; i < 4 * n + n / 2; i++) { const x = await one(i); if (i > 2 * n) out.pages.push(x) } } // both kinds of page change are in the span
  else for (let i = 0; i < 12; i++) { const x = await one(2 * n + i); if (i > 1) out.march.push(x) }
}
// The rest of the frame: neither.
d.encodeUnits = () => {}; pg.frame = () => false; for (let i = 0; i < 40; i++) { const x = await one(2 * n + i); if (i > 1) out.none.push(x) } d.encodeUnits = units
const pct = (a, f) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * f))]
out.summary = Object.fromEntries(['pages', 'march', 'none'].map(k => [k, Object.fromEntries(['ms', 'cpu', 'gpu'].map(m => { const v = out[k].map(x => x[m]).filter(x => x !== null); return [m, v.length ? { med: +pct(v, .5).toFixed(2), p95: +pct(v, .95).toFixed(2), max: +pct(v, 1).toFixed(2) } : null] }))]))
out.stats = pg.stats; log(out.summary, out.stats); return out
