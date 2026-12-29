// Which march each part of a frame with shells uses. For every setting: the pipelines handed to the marches of the shells' copies and of
// the live part, and fingerprints of the live part's planes and of the finished ones. The walk in the copies must leave the live planes as they were.
const sha = async x => [...new Uint8Array(await crypto.subtle.digest('SHA-256', x))].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('')
const buf = dev.createBuffer({ size: 256 * Math.ceil(w * 16 / 256) * h, usage: 9 })
async function plane(t) { const e = dev.createCommandEncoder(); e.copyTextureToBuffer({ texture: t }, { buffer: buf, bytesPerRow: 256 * Math.ceil(w * 16 / 256) }, [w, h]); q.submit([e.finish()]); await buf.mapAsync(1); const x = new Float32Array(buf.getMappedRange().slice(0)); buf.unmap(); return x }
const W4 = args.walk ?? [64, .012, 1, 2], arms = { plain: {}, fill: { walkFill: W4 }, near: { walkNear: W4 }, both: { walkFill: W4, walkNear: W4 } }, base = { ...d.closure }, out = { view: args.view, arms: {} }
await settle(A); await meter(A)
// An outside view has pages, not shells: they only have to run.
if (!d.pages.shells) { for (let i = 0; i < 24; i++) { o.opticalFrame = null; frame(poseAt('move', i)); await idle(); check() } out.pages = { ...d.pages.stats }; out.ok = d.pages.stats.frames > 0; log(args.view, 'pages', out.pages, out.ok ? 'PASS' : 'FAIL'); return out }
const march = d.ksMarch; let calls = null
d.ksMarch = function (p, bg, y0, rows, width, pipes) { if (calls) { const pg = d.pages, i = pg.shells.findIndex(s => s.march === bg), role = i >= 0 ? 'copies' : bg === pg.nearBg ? 'live' : bg === pg.fillBg ? 'entering' : 'other', x = d.walkPipes(); const n = ['dense1', 'denseN', 'prim'].filter(k => pipes?.[k] === x[k]).length; calls[role + (n === 3 ? ' walk' : n ? ' mixed' : ' plain')] = (calls[role + (n === 3 ? ' walk' : n ? ' mixed' : ' plain')] ?? 0) + 1 } return march.apply(this, arguments) }
for (const [name, opt] of Object.entries(arms)) {
  Object.assign(d.closure, base, { walkFill: [], walkNear: [] }, opt); d.pages?.destroy(); d.pages = null; d.wantPages = ''; o.opticalFrame = null; await settle(A)
  const pg = d.pages; pg.reset(); calls = {}
  for (let i = 0; i < 16; i++) { const e = dev.createCommandEncoder(); pg.whole(e, A, d.obsNow, d.closureKey || 'x', d.vt.bindGroup(), 16); q.submit([e.finish()]); await idle(); check() }
  const e = dev.createCommandEncoder(); pg.draw(e, A, d.obsNow, d.vt.bindGroup()); q.submit([e.finish()]); await idle(); check()
  const live = await plane(d.mean[2]), done = await plane(pg.shown[2]); let light = 0; for (let i = 1; i < done.length; i += 4) light += done[i]
  out.arms[name] = { calls, live: await sha(live), done: await sha(done), light }; calls = null; log(name, out.arms[name])
}
const a = out.arms; out.ok = a.fill.live === a.plain.live && a.fill.done !== a.plain.done && a.near.live !== a.plain.live && !!a.fill.calls['copies walk'] && !a.fill.calls['copies plain'] && !!a.fill.calls['live plain'] && !a.fill.calls['live walk']
log(args.view, out.ok ? 'PASS' : 'FAIL'); d.ksMarch = march; Object.assign(d.closure, base); return out
