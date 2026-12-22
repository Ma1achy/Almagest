// One page read at its own camera, then at growing offsets: where does the picture land? Fitted shift against a
// still image (16-point mean) at each offset, for a list of page options (points: a page's points).
const pg = d.pages, base = { ...pg.options }, off = args.off ?? [0, 4, 8, 16, 24], pose = i => poseAt('move', i), start = args.at ?? 0
const out = { view: args.view, off, sets: args.sets, rows: [] }, use = pg.frame, box = args.box ?? [1060, 660, 900, 560]
pg.frame = () => false; await settle(pose(start)); await production(pose(start), 16); await meter(pose(start))
for (const n of off) {
  const at = pose(start + n); pg.frame = () => false
  const ref = await still(at), today = await production(at, 1), t = { ...shiftFit(ref, today), ...shifts(ref, today) }
  t.low = low(ref, today); log(n, 'today', 'patch', t.low, 'fine', t.fine, 'smooth', t.smooth, 'rms', t.rms); out.rows.push({ n, set: null, ...t })
  if (args.png?.includes(n)) { await png(`shift-${args.view}${args.tag ? '-' + args.tag : ''}-${n}-ref`, ref, box); await png(`shift-${args.view}${args.tag ? '-' + args.tag : ''}-${n}-old`, today, box) }
  for (const [j, s] of args.sets.entries()) {
    Object.assign(pg.options, base, s, { maxTurnDeg: 90, maxZoom: 9 }); pg.reset(); pg.frame = use
    const cam0 = pose(start), key = d.closureKey
    pg.start(pg.front, structuredClone(cam0), key, s.points ?? 1, 16, d.obsNow); if (s.end) pg.front.end = [...cam.cameraRotationMatrix(at)].slice(6)
    await wholePage(pg.front)
    pg.history = [structuredClone(pose(start + n - 1))]; const w0 = pg.stats.whole
    d.lastMarch = ''; o.opticalFrame = null; frame(at); ctx.drawImage(canvas, 0, 0); const x = ctx.getImageData(0, 0, W, H).data; await idle(); check()
    if (pg.stats.whole !== w0 || !d.paged) throw Error('the page was not read')
    const f = { ...shiftFit(ref, x), ...shifts(ref, x) }, c = compare(ref, x); f.low = low(ref, x); log(n, s, 'fine', f.fine, 'smooth', f.smooth, 'rms', f.rms, 'over2', +(100 * c.over2).toFixed(2), 'patch', f.low); out.rows.push({ n, set: s, ...f, over2: c.over2 })
    if (args.png?.includes(n)) await png(`shift-${args.view}${args.tag ? '-' + args.tag : ''}-${n}-${j}`, x, box)
    if (args.whole?.includes(n)) { await png(`shift-${args.view}-${args.tag ?? 'a'}-${n}-${j}-whole-new`, x); if (!j) { await png(`shift-${args.view}-${args.tag ?? 'a'}-${n}-${j}-whole-ref`, ref); await png(`shift-${args.view}-${args.tag ?? 'a'}-${n}-${j}-whole-old`, today) } }
  }
  await window.ccPart(JSON.stringify(out))
}
return out
