// Consecutive frames across a stretch of a motion, pages and today's march, against a still image (16-point mean) of each frame.
// flicker = RMS over pixels of the frame-to-frame change of the error, in display levels.
// fine: points of the reference march instead, step: its step against today's.
// swap: run on past warm to the next page change and keep n frames, `before` of them ahead of it.
let warm = args.warm ?? 96, n = args.n ?? 12, before = args.before ?? 2, end = args.swap ? warm + 140 : warm + n, seen = 0
if (args.opt) { Object.assign(d.closure, args.opt); d.pages?.destroy(); d.pages = null; d.wantPages = ''; await settle(A) }
const speed = args.v ?? 1, pg = d.pages, use = pg?.frame, pose = i => poseAt(args.track, i * speed)
const out = { view: args.view, track: args.track, speed, options: pg.options, rows: [] }, box = args.box ?? [1060, 660, 900, 560]
pg.frame = () => false; await settle(pose(0)); await production(pose(0), 16); await meter(pose(0))
if (args.time) { // frame times of the same motion, nothing read back
  pg.frame = use; pg.reset(); out.ms = []; out.paged = []
  for (let i = 0; i < args.time; i++) { o.opticalFrame = null; const t = performance.now(); frame(pose(i)); await idle(); out.ms.push(+(performance.now() - t).toFixed(1)); out.paged.push(+d.paged) }
  log('ms', out.ms.map((x, i) => (out.paged[i] ? '' : '*') + Math.round(x)).join(' '))
}
pg.frame = use; pg.reset(); const got = [], tr = []
for (let i = 0; i < end; i++) {
  phase = 'pages ' + i; const b = { ...pg.stats }; o.opticalFrame = null; frame(pose(i)); const keep = i >= warm - (args.swap ? before : 0); if (keep) { ctx.drawImage(canvas, 0, 0); got.push(ctx.getImageData(0, 0, W, H).data) }
  await idle(); check(); if (keep) tr.push([pg.stats.whole - b.whole, pg.stats.pages - b.pages, pg.stats.fills - b.fills, +d.paged])
  if (args.swap && !seen && got.length > before + 1) { got.shift(); tr.shift() }
  if (args.swap && !seen && i >= warm && pg.stats.pages > b.pages) { seen = 1; end = i + n - before }
  if (i === end - 1) { n = got.length; warm = end - n }
}
if (args.swap && !seen) throw Error('no page change seen')
out.stats = { ...pg.stats }; out.trace = tr
if (args.stop) { // hold still: the page stays up until the mean of 16 replaces it
  const last = pose(warm + n - 1), held = []; let soon; holding(true)
  for (let k = 0; k < 200 && (d.accFrames < 16 || k < 6); k++) { o.opticalFrame = null; frame(last); ctx.drawImage(canvas, 0, 0); await idle(); held.push(ctx.getImageData(0, 0, W, H).data); if (k === 3) soon = held.at(-1); if (held.length > 2) held.splice(0, 1) }
  holding(false); pg.frame = () => false; const today = await production(last, 4)
  const ref = await (args.fine ? fine(last, args.fine, args.step ?? 1) : still(last))
  out.stop = { step: compare(held[0], held[1]), closures: compare(ref, soon), today: compare(ref, today), final: compare(ref, held[1]) }; log('stop', Object.fromEntries(Object.entries(out.stop).map(([k, x]) => [k, [x.p99, +(100 * x.over2).toFixed(2)]])))
  const t = `clip-${args.view}${args.tag ? "-" + args.tag : ""}-${args.track}-${speed}-stop`; await png(t + '-old', today, box); await png(t + '-new', soon, box); await png(t + '-ref', ref, box); await png(t + '-final', held[1], box)
  if (args.whole !== undefined) await png(t + '-whole-final', held[1]) // the settled still
}
pg.frame = () => false
let pr, pp, pb
// % of pixels whose error changed by more than 4 levels since the frame before
const jump = (a, ra, b, rb) => { let c = 0; for (let i = 0; i < a.length; i += 4) { let m = 0; for (let k = 0; k < 3; k++) m = Math.max(m, Math.abs((b[i + k] - rb[i + k]) - (a[i + k] - ra[i + k]))); c += m > 4 } return +(400 * c / a.length).toFixed(2) }
const flick = (a, ra, b, rb) => { let s = 0; for (let i = 0; i < a.length; i++) if (i % 4 < 3) { const x = (b[i] - rb[i]) - (a[i] - ra[i]); s += x * x } return Math.sqrt(s / (.75 * a.length)) }
for (let k = 0; k < n; k++) {
  const p = pose(warm + k); const ref = await (args.fine ? fine(p, args.fine, args.step ?? 1) : still(p)), base = await production(p, 1), x = got[k]
  const row = { k, page: compare(ref, x), base: compare(ref, base) }; if (k) { row.flickPage = flick(pp, pr, x, ref); row.flickBase = flick(pb, pr, base, ref); row.jumpPage = jump(pp, pr, x, ref); row.jumpBase = jump(pb, pr, base, ref) }
  row.shiftPage = shifts(ref, x); row.shiftBase = shifts(ref, base); row.seamPage = seams(ref, x); row.seamBase = seams(ref, base); row.lowPage = low(ref, x); row.lowBase = low(ref, base); const sh = z => [z.fine, z.smooth]
  out.rows.push(row); log(k, sh(row.shiftPage), sh(row.shiftBase), tr[k], [row.page.p99, (100 * row.page.over2).toFixed(2)], [row.base.p99, (100 * row.base.over2).toFixed(2)], 'flicker', row.flickPage?.toFixed(2), row.flickBase?.toFixed(2), 'jump', row.jumpPage, row.jumpBase, 'patch', row.lowPage.worst, row.lowPage.over1, 'today', row.lowBase.worst, row.lowBase.over1)
  const t = `clip-${args.view}${args.tag ? "-" + args.tag : ""}-${args.track}-${speed}-${String(k).padStart(2, '0')}`; await png(t + '-old', base, box); await png(t + '-new', x, box); await png(t + '-ref', ref, box)
  log(k, 'seams', row.seamPage.rows, row.seamPage.cols, 'today', row.seamBase.rows, row.seamBase.cols)
  if (k === (args.whole ?? 0)) { await png(t + '-whole-new', x); await png(t + '-whole-ref', ref); await png(t + '-whole-old', base) }
  pr = ref; pp = x; pb = base; await window.ccPart(JSON.stringify(out))
}
return out
