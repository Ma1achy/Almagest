// Soft patches: a page marched for a settled, held camera and read there, against the still image; then the same
// page built while moving. low = error through a 12 px blur: worst value per channel, and % of pixels over 1 level.
const pg = d.pages, use = pg.frame, at = poseAt('move', args.at ?? 0), out = { view: args.view, rows: [] }
const low = (a, b) => { const s = 24, nx = W / s, ny = Math.floor(H / s), g = new Float64Array(nx * ny * 3); let worst = [0, 0, 0], big = 0, m = 0
  for (let y = 0; y < ny * s; y++) for (let x = 0; x < W; x++) for (let c = 0, i = 4 * (y * W + x), k = 3 * (Math.floor(y / s) * nx + Math.floor(x / s)); c < 3; c++) g[k + c] += Math.max(-12, Math.min(12, b[i + c] - a[i + c])) / s / s
  let where; for (let k = 0; k < g.length; k += 3) { const v = Math.max(Math.abs(g[k]), Math.abs(g[k + 1]), Math.abs(g[k + 2])); big += v > 1; if (v > m) { m = v; worst = [g[k], g[k + 1], g[k + 2]].map(z => +z.toFixed(2)); where = [(k / 3 % nx) * s, Math.floor(k / 3 / nx) * s] } }
  return { worst, where, over1: +(300 * big / g.length).toFixed(2) } }
const say = async (name, x, ref) => { const f = { ...low(ref, x), over2: +(100 * compare(ref, x).over2).toFixed(2) }; log(name, f); out.rows.push({ name, ...f }); if (args.png) await png(`patch-${args.view}-${args.tag ?? 'a'}-${name}`, x) }
pg.frame = () => false; await settle(at); await production(at, 16); await meter(at)
const ref = await still(at); if (args.png) await png(`patch-${args.view}-${args.tag ?? 'a'}-ref`, ref)
await say('today', await production(at, 1), ref)
await say('today unsplit', await production(at, 1, false), ref)
const paged = async (lead, points = 1) => { pg.reset(); pg.frame = use; pg.start(pg.front, structuredClone(at), d.closureKey, points, 1, d.obsNow, [], lead); pg.writePage(pg.front, at, d.obsNow, 0)
  for (let i = 0; i < 1 + lead; i++) { const e = dev.createCommandEncoder(), p = e.beginComputePass(); pg.build(p, pg.front, d.vt.bindGroup()); p.end(); q.submit([e.finish()]); await idle() }
  pg.history = [poseAt('move', (args.at ?? 0) - .02)]; d.lastMarch = ''; o.opticalFrame = null; frame(at); ctx.drawImage(canvas, 0, 0); const x = ctx.getImageData(0, 0, W, H).data; await idle(); check(); if (!d.paged) throw Error('not paged'); return x }
await say('page', await paged(0), ref); await say('page light over 6 frames', await paged(6), ref); await say('page 4 points', await paged(0, 4), ref)
// Moving into the same pose at normal speed.
pg.frame = () => false; await settle(poseAt('move', -70)); pg.reset(); pg.frame = use
for (let i = -70; i <= 0; i++) { o.opticalFrame = null; frame(poseAt('move', (args.at ?? 0) + i)); if (!i) ctx.drawImage(canvas, 0, 0); await idle() }
{ const x = ctx.getImageData(0, 0, W, H).data; await say('moving', x, ref); pg.frame = () => false; await say('today, same tree', await production(at, 1), ref) }
return out
