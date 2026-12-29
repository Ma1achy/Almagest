// Shell pages made for one camera and read from later ones, against a 64-point march of the same frame and today's moving frame.
// args: track, ages (frames since the page's camera), v speed, opts: list of option sets, ref: points.
const pg0 = () => d.pages, vt = () => d.vt.bindGroup()
const box = args.box ?? [1060, 660, 900, 560], ages = args.ages ?? [0, 2, 8], sets = args.opts ?? [{}], nref = args.ref ?? 64
const pose = n => poseAt(args.track ?? 'move', n * (args.v ?? 1))
async function remake(opt) { Object.assign(d.closure, base, opt); d.pages?.destroy(); d.pages = null; d.wantPages = ''; o.opticalFrame = null; frame(pose(0)); await idle(); check(); if (!d.pages) throw Error('no pages') }
async function make(p) { // a whole page for camera p
  const pg = d.pages; await settle(p, true); pg.reset(); const key = d.closureKey || 'x', n = 16
  for (let i = 0; i < n; i++) { const e = dev.createCommandEncoder(); pg.whole(e, p, d.obsNow, key, vt(), n); q.submit([e.finish()]); await idle(); check() }
}
async function shells(p) {
  const pg = d.pages, f = pg.frame; await settle(p, true); let fills = pg.stats.fills
  pg.frame = (e, c, obs, key, v2) => { pg.draw(e, c, obs, v2); return true }
  try { d.lastMarch = ''; o.opticalFrame = null; frame(p); ctx.drawImage(canvas, 0, 0); const x = ctx.getImageData(0, 0, W, H).data; await idle(); check(); return { x, fills: pg.stats.fills - fills } } finally { pg.frame = f; d.lastMarch = '' }
}
const base = { ...d.closure }
// Total light of blocks, of the displayed frame turned back to light: distance of a block's mean from the reference's, in %.
const lin = Float32Array.from({ length: 256 }, (_, i) => { const x = i / 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4 })
function blocks(a, b) { const r = {}; for (const B of [8, 32, 128]) { const v = []; let s = 0; for (let y = 0; y + B <= H; y += B) for (let x = 0; x + B <= W; x += B) { let p = 0, t = 0; for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) { const k = 4 * ((y + j) * W + x + i); p += lin[a[k]] + lin[a[k + 1]] + lin[a[k + 2]]; t += lin[b[k]] + lin[b[k + 1]] + lin[b[k + 2]] } const z = p / Math.max(t, 1e-6) - 1; v.push(Math.abs(z)); s += z } v.sort((m, n) => m - n); r[B] = { med: +(100 * v[v.length >> 1]).toFixed(2), p99: +(100 * v[Math.floor(v.length * .99)]).toFixed(2), bias: +(100 * s / v.length).toFixed(2) } } return r }
const score = (ref, x) => { const c = compare(ref, x), s = shifts(ref, x); return { p50: c.med, p99: c.p99, over2: +(100 * c.over2).toFixed(1), bias: +c.bias.toFixed(2), shift: s.fine[0], worst: s.fine[1], blocks: blocks(x, ref) } }
d.pages.frame = () => false; await settle(pose(0)); log('settled'); await production(pose(0), 16); log('sixteen'); await meter(pose(0)); log('metered')
const out = { view: args.view, track: args.track ?? 'move', v: args.v ?? 1, rows: [] }, refs = {}, name = args.tag ?? 'a'
for (const a of ages) { refs[a] = await fine(pose(a), nref, args.step ?? 1); const today = await production(pose(a), 1), row = { age: a, today: score(refs[a], today) }; out.rows.push(row); log(args.view, a, 'today', row.today)
  await png(`shell-${args.view}-${name}-${a}-ref`, refs[a], box); await png(`shell-${args.view}-${name}-${a}-today`, today, box); if (a === ages.at(-1)) { await png(`shell-${args.view}-${name}-${a}-whole-ref`, refs[a]); await png(`shell-${args.view}-${name}-${a}-whole-today`, today) } }
for (const [i, opt] of sets.entries()) { await remake(opt); await make(pose(0))
  for (const a of ages) { const { x, fills } = await shells(pose(a)), row = { opt, age: a, fills, bytes: d.pages.bytes, shells: score(refs[a], x) }; out.rows.push(row); log(args.view, a, opt, 'fills', fills, row.shells)
    await png(`shell-${args.view}-${name}-${a}-s${i}`, x, box); if (a === ages.at(-1)) await png(`shell-${args.view}-${name}-${a}-whole-s${i}`, x); await window.ccPart(JSON.stringify(out)) } }
return out
