// What a held camera is drawn from: its shells, and the mean of 16 whole marches they replace, against 1/16 step at the settled filter.
// Also a cold start: the pictures from the first frame until nothing changes.
const pg = d.pages, box = args.box ?? [1060, 660, 900, 560], p = poseAt('move', args.at ?? 0), snap = () => { ctx.drawImage(canvas, 0, 0); return ctx.getImageData(0, 0, W, H).data }
const base0 = pg.frame; pg.frame = () => false; await settle(p); await production(p, 16); await meter(p); const mean = await production(p, 16); pg.frame = base0
const ref = await fine(p, args.ref ?? 8, 1 / 16, .03)
const out = { view: args.view }, tell = (n, x) => { const c = compare(ref, x); out[n] = { p99: c.p99, over2: +(100 * c.over2).toFixed(1), bias: +c.bias.toFixed(2) }; log(args.view, n, out[n]) }
tell('mean of 16', mean); holding(true); pg.reset(); d.lastMarch = ''; const seen = []; let last = null
for (let i = 0; i < 90; i++) { o.opticalFrame = null; frame(p); const x = snap(); await idle(); check(); if (last) { const c = compare(last, x); if (c.over2 > .002) seen.push([i, c.p99, +(100 * c.over2).toFixed(1)]) } last = x; if (!d.accumulating && i > 40) break }
out.changes = seen; log(args.view, 'cold start, frames that change', seen); tell('shells', last); const c = compare(mean, last); log(args.view, 'mean to shells', c.p99, c.over2)
for (const [n, x] of [['ref', ref], ['mean', mean], ['shells', last]]) { await png(`held-${args.view}-${n}`, x); await png(`held-${args.view}-${n}-crop`, x, box) }
return out
