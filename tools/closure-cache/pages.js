// The renderer's own closure pages (?closure=...) through a motion, against 64-point references and today's moving frame.
const N = args.frames ?? 160, speed = args.v ?? 1, at = args.at ?? [1, 40, 80, 120, 159], pg = d.pages
if (!pg) throw Error('pages are off')
const pose = i => poseAt(args.track, i * speed), out = { view: args.view, track: args.track, speed, options: pg.options, rows: [] }
const R = newSet(), use = pg.frame
await settle(pose(0)); await build(R, { first: 64, n: 64 }); pg.frame = () => false
await compose(pose(0), R, R); await meter(pose(0))
const held = await production(pose(0), 16)
async function fly() { // every frame of the motion through the renderer's ordinary path
  pg.frame = use; pg.reset(); const s0 = { ...pg.stats }, got = {}, tr = []
  for (let i = 0; i < N; i++) {
    const b = { ...pg.stats }
    o.opticalFrame = null; frame(pose(i)); if (at.includes(i)) { ctx.drawImage(canvas, 0, 0); got[i] = ctx.getImageData(0, 0, W, H).data }
    await idle(); check(); tr.push((pg.stats.whole - b.whole) + 2 * (pg.stats.pages - b.pages) + 4 * (pg.stats.fills - b.fills))
  }
  const s = { ...pg.stats }; for (const k in s0) if (k !== 'points' && k !== 'slices') s[k] -= s0[k]
  pg.frame = () => false; return { got, s, tr: tr.join('') }
}
// The still camera after the motion: the page stays up until the mean is whole.
const a = await fly(), b = await fly(); out.stats = a.s; out.trace = a.tr; log('stats', a.s, a.tr); out.bytes = pg.bytes
const show = c => [c.med, c.p99, (100 * c.over2).toFixed(2)].join('/')
for (const i of at) {
  await settle(pose(i), true); await build(R, { first: 64, n: 64 }); await compose(pose(i), R, R); const ref = await grab(pose(i))
  const base = await production(pose(i), 1), row = { i, page: compare(ref, a.got[i]), again: compare(a.got[i], b.got[i]), base: compare(ref, base) }
  out.rows.push(row); log('frame', i, 'page', show(row.page), 'production', show(row.base), 'repeat', show(row.again), 'bias', row.page.bias.toFixed(3))
  if (args.png?.includes(i)) { const t = `pages-${args.view}-${args.track}-${speed}-${i}`, box = args.box ?? [1060, 660, 900, 560]; await png(t + '-ref', ref, box); await png(t + '-page', a.got[i], box); await png(t + '-base', base, box); await png(t + '-diff', diffImage(ref, a.got[i], 16), box) }
}
return out
