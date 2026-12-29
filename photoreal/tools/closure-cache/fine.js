// What the still hides: pages, today's moving frame and today's still against stills marched in finer steps (CC_STEPS lifts the step limit).
const pg = d.pages, use = pg.frame, pose = i => poseAt('move', i), at = args.at ?? 70, fine = args.steps ?? [2, 8], out = { view: args.view, at, rows: {} }
const cut = n => { for (const b of d.accBufs) q.writeBuffer(b, 20, Float32Array.of(1 / n)); d.lastMarch = '' }
pg.frame = () => false; await settle(pose(0)); await production(pose(0), 16); await meter(pose(0))
pg.frame = use; pg.reset(); phase = 'pages'; let x
for (let i = 0; i <= at; i++) { o.opticalFrame = null; frame(pose(i)); if (i === at) { ctx.drawImage(canvas, 0, 0); x = ctx.getImageData(0, 0, W, H).data } await idle(); check() }
if (!d.paged) throw Error('not paged'); pg.frame = () => false
const p = pose(at), ref = await still(p), moving = await production(p, 1), S = {}
for (const n of fine) { cut(n); const t = performance.now(); S[n] = await production(p, 16); log('1/' + n, 'steps:', Math.round(performance.now() - t), 'ms') } cut(1)
const top = fine.at(-1), pic = (t, y) => png(`fine-${args.view}-${t}`, y, args.box ?? [1060, 660, 900, 560])
const row = (k, a, b) => { const c = compare(a, b), z = shifts(a, b), l = low(a, b); out.rows[k] = { p99: c.p99, over2: +(100 * c.over2).toFixed(2), bias: +c.bias.toFixed(3), fine: z.fine, smooth: z.smooth, patch: l }; log(k, c.p99, (100 * c.over2).toFixed(2) + '%', 'bias', c.bias.toFixed(3), 'fine', z.fine, 'smooth', z.smooth, 'patch', l.worst, l.over1) }
for (const n of fine.slice(0, -1)) row(`still 1/${n} vs 1/${top}`, S[top], S[n])
row(`still vs 1/${top}`, S[top], ref); row(`today moving vs 1/${top}`, S[top], moving); row(`pages vs 1/${top}`, S[top], x); row('pages vs still', ref, x); row('today moving vs still', ref, moving)
await pic('new', x); await pic('ref', ref); await pic('old', moving); await pic('fine', S[top]); await png(`fine-${args.view}-whole-fine`, S[top]); await png(`fine-${args.view}-whole-ref`, ref)
return out
