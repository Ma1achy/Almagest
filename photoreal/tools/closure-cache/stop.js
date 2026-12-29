// What is shown after a moving camera stops, three frames after a page change, against the settled still of that pose.
// cal: the page and every partial mean of the still samples: the mix that errs least at each count.
// Otherwise the frames as shown, with `share` (or the build's own), and stills of frames 0, 1, 2, 4, 8 and 16.
const pg = d.pages, use = pg.frame, box = args.box ?? [1060, 660, 900, 560], pose = i => poseAt('move', i), plan = d.planBands.bind(d)
const go = async (end = 1e9) => { // move up to frame `end`, or three past the first page change after frame 60
  pg.frame = use; pg.reset(); let i = 0
  for (; i <= end; i++) { const b = pg.stats.pages; o.opticalFrame = null; frame(pose(i)); await idle(); check(); if (end === 1e9 && i >= 60 && pg.stats.pages > b) end = i + 3 }
  return end
}
const show = async p => { o.opticalFrame = null; frame(p); ctx.drawImage(canvas, 0, 0); await idle(); check(); return ctx.getImageData(0, 0, W, H).data }
pg.frame = () => false; await settle(pose(0)); await production(pose(0), 16); await meter(pose(0))
phase = 'find'; const end = await go(), last = pose(end); const ref = await still(last)
const out = { view: args.view, end }
if (args.cal) {
  const own = d.settle; d.planBands = () => ({ ...plan(), perSubmit: 1 })
  for (const tent of [false]) { // the tent was tried on antennae, close and face: worse at every count past the first
    phase = 'cal'; await go(end); d.settle = Array(15).fill(1)
    const page = await show(last), rows = []; let n = -1
    for (let k = 0; k < 60 && d.accFrames < 15; k++) {
      const x = await show(last); if (d.accFrames === n || !d.accFrames) continue; n = d.accFrames
      let A = 0, B = 0, C = 0; for (let i = 0; i < x.length; i++) if (i % 4 < 3) { const a = page[i] - ref[i], b = x[i] - ref[i]; A += a * a; B += b * b; C += a * b }
      const s = Math.min(1, Math.max(0, (A - C) / (A + B - 2 * C))), N = .75 * x.length
      rows.push([n, s, Math.sqrt(A / N), Math.sqrt(B / N), Math.sqrt(((1 - s) ** 2 * A + s * s * B + 2 * s * (1 - s) * C) / N)].map(x => +x.toFixed(4)))
    }
    out[tent ? 'tent' : 'raw'] = rows; log(args.view, tent ? 'tent' : 'raw', JSON.stringify(rows))
  }
  d.settle = own; d.planBands = plan; return out
}
if (args.share) d.settle = args.share
phase = 'stop'; await go(end); out.rows = []; const t = `stop-${args.view}`
for (let k = 0; k < 80; k++) {
  const x = await show(last), n = d.accFrames, c = compare(ref, x); let s = 0; for (let i = 0; i < x.length; i++) if (i % 4 < 3) s += (x[i] - ref[i]) ** 2
  out.rows.push([k, n, c.p99, +(100 * c.over2).toFixed(2), +Math.sqrt(s / (.75 * x.length)).toFixed(3)])
  if ([0, 1, 2, 4, 8, 16].includes(k)) await png(`${t}-${String(k).padStart(2, '0')}`, x, box)
  if (!k) await png(`${t}-whole-00`, x)
  if (k >= 16 && n >= 16) break
}
await png(t + "-whole-ref", ref); await png(t + '-ref', ref, box); log(args.view, 'shown', JSON.stringify(out.rows)); return out
