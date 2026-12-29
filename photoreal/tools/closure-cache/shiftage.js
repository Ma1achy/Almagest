// How far the picture drawn from shells lies from the truth (pixels, fitted over the frame): frames of a move, with the age of the copies
// read, and the same camera held still until it has copies of its own. A shift that follows the age is parallax within a shell; one that stays is in the sampling.
const v0 = args.v ?? 1, warm = args.warm ?? 40, n = args.n ?? 9, pose = i => poseAt(args.track ?? 'move', i * v0), out = { view: args.view, v: v0, rows: [] }
const use = d.pages.frame; d.pages.frame = () => false; await settle(pose(0)); await production(pose(0), 16); await meter(pose(0))
Object.assign(d.closure, { walkFill: [64, .012, 1, 2], shellSteps: [1] }, args.opt ?? {}); d.pages?.destroy(); d.pages = null; d.wantPages = ''; o.opticalFrame = null; frame(pose(0)); await idle(); check()
const pg = d.pages, snap = () => { ctx.drawImage(canvas, 0, 0); return ctx.getImageData(0, 0, W, H).data }; pg.reset()
const eye = c => cam.cameraFrame(c).eye, got = [], age = at => pg.shells.map(s => { if (!s.front.camera) return null; const a = eye(s.front.camera), b = eye(at); return +(cam.cameraFocalPx(at) * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * Math.sign((b[1] - a[1]) || (b[0] - a[0])) / s.radius).toFixed(1) })
for (let i = 0; i < warm + n; i++) { o.opticalFrame = null; frame(pose(i)); let x = null; if (i >= warm) x = snap(); await idle(); check(); if (x) got.push({ i, x, parallax: age(pose(i)) }) }
const last = pose(warm + n - 1); for (let i = 0; i < 70; i++) { o.opticalFrame = null; frame(last); await idle(); check() }
// The canvas must be read before the next await: afterwards it is empty and the last picture read would be scored again.
o.opticalFrame = null; frame(last); { const x = snap(); await idle(); check(); got.push({ i: 'held', x, parallax: age(last) }) }
for (const g of got) { const r = await fine(g.i === 'held' ? last : pose(g.i), args.pts ?? 2, args.step ?? 1 / 8), s = shifts(r, g.x), t = g.i === 'held' ? shifts(r, await fine(last, 1, 1)) : null
  out.rows.push({ i: g.i, parallax: g.parallax, fine: s.fine, smooth: s.smooth, today: t }); log(args.view, g.i, 'parallax of a point at each radius, px', g.parallax, 'fine', s.fine, 'smooth', s.smooth, t ? { today: [t.fine, t.smooth] } : ''); await window.ccPart(JSON.stringify(out)) }
return out
