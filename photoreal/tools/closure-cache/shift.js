// One page read at its own camera, then at growing offsets: where does the picture land? Fitted shift against a
// 64-point reference at each offset, for a list of page options (points: a page's points).
const pg = d.pages, base = { ...pg.options }, off = args.off ?? [0, 4, 8, 16, 24], pose = i => poseAt('move', i), start = args.at ?? 0
const R = newSet(), out = { view: args.view, off, sets: args.sets, rows: [] }, use = pg.frame, box = args.box ?? [1060, 660, 900, 560]
pg.frame = () => false; await settle(pose(start)); await build(R, { first: 64, n: 64 }); await compose(pose(start), R, R); await meter(pose(start))
for (const n of off) {
  const at = pose(start + n); pg.frame = () => false
  await settle(at, true); await build(R, { first: 64, n: 64 }); await compose(at, R, R); const ref = await grab(at), today = await production(at, 1), t = shiftFit(ref, today)
  log(n, 'today', t.all, t.worst, t.rms, t.low); out.rows.push({ n, set: null, ...t })
  if (args.png?.includes(n)) { await png(`shift-${args.view}${args.tag ? '-' + args.tag : ''}-${n}-ref`, ref, box); await png(`shift-${args.view}${args.tag ? '-' + args.tag : ''}-${n}-old`, today, box) }
  for (const [j, s] of args.sets.entries()) {
    Object.assign(pg.options, base, s, { maxTurnDeg: 90, maxZoom: 9 }); pg.reset(); pg.frame = use
    const cam0 = pose(start), key = d.closureKey
    pg.start(pg.front, structuredClone(cam0), key, s.points ?? 1, 1, d.obsNow); pg.writePage(pg.front, cam0, d.obsNow, 0)
    { const e = dev.createCommandEncoder(), p = e.beginComputePass(); pg.build(p, pg.front, d.vt.bindGroup()); p.end(); q.submit([e.finish()]); await idle() }
    pg.history = [structuredClone(pose(start + n - 1))]; const w0 = pg.stats.whole
    d.lastMarch = ''; o.opticalFrame = null; frame(at); ctx.drawImage(canvas, 0, 0); const x = ctx.getImageData(0, 0, W, H).data; await idle(); check()
    if (pg.stats.whole !== w0 || !d.paged) throw Error('the page was not read')
    const f = shiftFit(ref, x), c = compare(ref, x); log(n, s, f.all, 'worst', f.worst, 'rms', f.rms, f.low, 'over2', +(100 * c.over2).toFixed(2)); out.rows.push({ n, set: s, ...f, over2: c.over2 })
    if (args.png?.includes(n)) await png(`shift-${args.view}${args.tag ? '-' + args.tag : ''}-${n}-${j}`, x, box)
  }
  await window.ccPart(JSON.stringify(out))
}
return out
