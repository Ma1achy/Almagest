// Consecutive frames across a stretch of a motion, pages and today's march, against a 64-point reference of each frame.
// flicker = RMS over pixels of the frame-to-frame change of the error, in display levels.
// swap: run on past warm to the next page change and keep n frames about it.
let warm = args.warm ?? 96, n = args.n ?? 12, end = args.swap ? warm + 140 : warm + n
const speed = args.v ?? 1, pg = d.pages, use = pg?.frame, pose = i => poseAt(args.track, i * speed)
const R = newSet(), out = { view: args.view, track: args.track, speed, options: pg.options, rows: [] }, box = args.box ?? [1060, 660, 900, 560]
pg.frame = () => false; await settle(pose(0)); await build(R, { first: 64, n: 64 }); await compose(pose(0), R, R); await meter(pose(0))
pg.frame = use; pg.reset(); const got = [], tr = []
for (let i = 0; i < end; i++) {
  const b = { ...pg.stats }; o.opticalFrame = null; frame(pose(i)); if (i >= warm) { ctx.drawImage(canvas, 0, 0); got.push(ctx.getImageData(0, 0, W, H).data) }
  await idle(); check(); if (i >= warm) tr.push([pg.stats.whole - b.whole, pg.stats.pages - b.pages, pg.stats.fills - b.fills])
  if (args.swap && got.length > n) { got.shift(); tr.shift() }
  if (args.swap && end === warm + 140 && i >= warm && pg.stats.pages > b.pages) end = i + 1 + (n >> 1)
  if (args.swap && i === end - 1) warm = end - got.length
}
if (args.swap && !tr.some(t => t[1])) throw Error('no page change seen')
out.stats = { ...pg.stats }; out.trace = tr
if (args.stop) { // hold still: the page stays up until the mean of 16 replaces it
  const last = pose(warm + n - 1), held = []
  for (let k = 0; k < 200 && (d.accFrames < 16 || k < 6); k++) { o.opticalFrame = null; frame(last); ctx.drawImage(canvas, 0, 0); await idle(); held.push(ctx.getImageData(0, 0, W, H).data); if (held.length > 2) held.splice(0, 1) }
  out.stop = { step: compare(held[0], held[1]), total: compare(got.at(-1), held[1]) }; log('stop', out.stop)
}
pg.frame = () => false
let pr, pp, pb
const flick = (a, ra, b, rb) => { let s = 0; for (let i = 0; i < a.length; i++) if (i % 4 < 3) { const x = (b[i] - rb[i]) - (a[i] - ra[i]); s += x * x } return Math.sqrt(s / (.75 * a.length)) }
for (let k = 0; k < n; k++) {
  const p = pose(warm + k); await settle(p, true); await build(R, { first: 64, n: 64 }); await compose(p, R, R); const ref = await grab(p), base = await production(p, 1), x = got[k]
  const row = { k, page: compare(ref, x), base: compare(ref, base) }; if (k) { row.flickPage = flick(pp, pr, x, ref); row.flickBase = flick(pb, pr, base, ref) }
  out.rows.push(row); log(k, tr[k], [row.page.p99, (100 * row.page.over2).toFixed(2)], [row.base.p99, (100 * row.base.over2).toFixed(2)], 'flicker', row.flickPage, row.flickBase)
  const t = `clip-${args.view}${args.tag ? "-" + args.tag : ""}-${args.track}-${speed}-${String(k).padStart(2, '0')}`; await png(t + '-old', base, box); await png(t + '-new', x, box); await png(t + '-ref', ref, box)
  pr = ref; pp = x; pb = base; await window.ccPart(JSON.stringify(out))
}
return out
