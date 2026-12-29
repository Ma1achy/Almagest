// Whole frames (submit to GPU done) and the march pass (GPU timestamps) of every arm, in alternating blocks on one page.
// GPU_EXCLUSIVE=1. `base` runs twice a round: the difference is the noise floor.
const speed = args.v ?? 1, track = args.track ?? 'move', B = args.block ?? 14, skip = 4, pose = i => poseAt(track, i * speed)
const qs = dev.createQuerySet({ type: 'timestamp', count: 4 }), res = dev.createBuffer({ size: 256, usage: 516 }), rb = dev.createBuffer({ size: 256, usage: 9 })
const TW = { querySet: qs, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 }, enc0 = d.encode
d.reconstructTimestamps = { querySet: qs, beginningOfPassWriteIndex: 2, endOfPassWriteIndex: 3 }
let marched = false
d.encode = function (e, s, dt, mt, ...more) { const x = enc0.call(this, e, s, dt, TW, ...more); marched = x.marched; return x }
await settle(pose(0)); await meter(pose(0))
const arms = { base: PLAIN, ...Object.fromEntries(Object.entries(args.arms).map(([k, x]) => [k, { ...PLAIN, density: .25, history: true, ...x }])), base_again: PLAIN }
const names = Object.keys(arms), rows = Object.fromEntries(names.map(k => [k, []]))
for (let k = 0; k < (args.rounds ?? 4); k++) for (const a of k & 1 ? [...names].reverse() : names) {
  await settle(pose(0), true, arms[a].foot)
  d.rays = arms[a]
  for (let i = 0; i < B; i++) {
    if (d.rays === PLAIN) d.lastMarch = ''
    const t = performance.now(); frame(pose(i)); const cpu = performance.now() - t; await idle(); const ms = performance.now() - t; check()
    if (!marched) throw Error('no march')
    const e = dev.createCommandEncoder(); e.resolveQuerySet(qs, 0, 4, res, 0); e.copyBufferToBuffer(res, 0, rb, 0, 32); q.submit([e.finish()]); await rb.mapAsync(1)
    const x = new BigUint64Array(rb.getMappedRange()), gpu = Number(x[1] - x[0]) / 1e6, rec = d.rays === arms.base || d.rays === arms.base_again ? 0 : Number(x[3] - x[2]) / 1e6; rb.unmap()
    if (i >= skip) rows[a].push([ms, gpu, cpu, rec])
  }
}
const pct = (a, f) => +[...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * f))].toFixed(1)
const sum = Object.fromEntries(names.map(a => [a, { frame: pct(rows[a].map(x => x[0]), .5), p95: pct(rows[a].map(x => x[0]), .95), march: pct(rows[a].map(x => x[1]), .5), rebuild: pct(rows[a].map(x => x[3]), .5), p25: pct(rows[a].map(x => x[0]), .25), cpu: pct(rows[a].map(x => x[2]), .5) }]))
for (const a of names) log(args.view, a, sum[a])
return { view: args.view, sum, rows }
