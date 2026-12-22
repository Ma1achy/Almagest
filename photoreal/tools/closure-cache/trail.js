// Where do a page's soft patches come from? Fly to a page change, then draw the same frame again from the same page
// marched anew from the tree as it is, and with today's march; the still image comes last (settling changes the tree).
const pg = d.pages, use = pg.frame, out = { view: args.view, rows: [] }
const low = (a, b) => { const s = 24, nx = W / s, ny = Math.floor(H / s), g = new Float64Array(nx * ny * 3); let worst = [0, 0, 0], big = 0, m = 0
  for (let y = 0; y < ny * s; y++) for (let x = 0; x < W; x++) for (let c = 0, i = 4 * (y * W + x), k = 3 * (Math.floor(y / s) * nx + Math.floor(x / s)); c < 3; c++) g[k + c] += Math.max(-12, Math.min(12, b[i + c] - a[i + c])) / s / s
  let where; for (let k = 0; k < g.length; k += 3) { const v = Math.max(Math.abs(g[k]), Math.abs(g[k + 1]), Math.abs(g[k + 2])); big += v > 1; if (v > m) { m = v; worst = [g[k], g[k + 1], g[k + 2]].map(z => +z.toFixed(2)); where = [(k / 3 % nx) * s, Math.floor(k / 3 / nx) * s] } }
  return { worst, where, over1: +(300 * big / g.length).toFixed(2) } }
const say = async (name, x, ref) => { const f = { ...low(ref, x), over2: +(100 * compare(ref, x).over2).toFixed(2) }; log(name, f); out.rows.push({ name, ...f }); if (args.png) await png(`trail-${args.view}-${args.tag ?? 'a'}-${name}`, x) }
const snap = async () => { ctx.drawImage(canvas, 0, 0); const x = ctx.getImageData(0, 0, W, H).data; await idle(); check(); return x }
const tree = () => { const s = d.vt.scene; return [s.res.missing.dust.size, s.res.missing.light.size, d.vt.fills] }
pg.frame = () => false; await settle(poseAt('move', 0)); await production(poseAt('move', 0), 16); await meter(poseAt('move', 0))
pg.reset(); pg.frame = use; let i = 0, last = ""; const seen = []
for (;; i++) { const n0 = pg.stats.pages; o.opticalFrame = null; frame(poseAt('move', i)); const t = tree().join(); if (t !== last) { seen.push([i, t]); last = t } if (pg.stats.pages > n0) seen.push([i, 'page', +closureCam(pg.front)]); await idle(); check(); if (i >= (args.warm ?? 60) && pg.stats.pages > n0) break; if (i > 260) throw Error('no change') }
function closureCam(p) { return p.camera.azDeg.toFixed(2) }
log('tree [dust, light missing, fills]', seen.slice(-40))
for (let k = 0; k < 8; k++) { i++; o.opticalFrame = null; frame(poseAt('move', i)); if (k === 7) out.live = await snap(); else await idle() }
const at = poseAt('move', i), live = out.live; delete out.live
const p = pg.front, before = { points: p.points, slices: p.slices }
const again = async lead => { const c = structuredClone(p.camera); pg.start(p, c, d.closureKey, p.points, 1, d.obsNow, [], lead); pg.writePage(p, at, d.obsNow, 0); for (let j = 0; j < 1 + lead; j++) { const e = dev.createCommandEncoder(), c2 = e.beginComputePass(); pg.build(c2, p, d.vt.bindGroup()); c2.end(); q.submit([e.finish()]) } await idle()
  pg.back.camera = null; pg.old = null; pg.history = [poseAt('move', i - .02)]; const n = pg.stats.whole; o.opticalFrame = null; d.lastMarch = ''; frame(at); const x = await snap(); if (!d.paged || pg.stats.whole !== n) throw Error('page not read'); return x }
const redo = await again(0)
pg.frame = () => false; const today = await production(at, 1), ref = await still(at)
log('frame', i, before, 'tree', tree()); await say('page as flown', live, ref); await say('page marched anew', redo, ref); await say('today', today, ref); if (args.png) await png(`trail-${args.view}-${args.tag ?? 'a'}-ref`, ref)
return out
