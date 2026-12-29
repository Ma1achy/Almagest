// The light grid's cells drawn together over the galaxies against even ones: a settled still and moving frames, each against the fitted grid with twice the cells.
const pose = i => poseAt('move', i), out = { view: args.view, rows: {} }, S = {}, place = d.placeGrid.bind(d); let whole = false
d.placeGrid = () => { if (whole) for (const b of d.accBufs) q.writeBuffer(b, 32, new Float32Array(8)); else place() }
const P = Object.getPrototypeOf(d.pages), start = P.start
P.start = function (p, ...a) { start.call(this, p, ...a); if (whole) q.writeBuffer(p.acc, 32, new Float32Array(8)) }
const use = (c, all) => { whole = all; d.froxel.cells = c; d.halfW = 0; d.lastMarch = ''; d.pages?.reset() }
await settle(pose(0)); await production(pose(0), 16); await meter(pose(0))
for (const [k, c, all] of [['reference', 192, false], ['whole', 96, true], ['fitted', 96, false]]) {
  use(c, all); await settle(pose(0), true); S[k] = { still: await production(pose(0), 16), moving: [] }; check(); await png(`grid-${args.view}-still-${k}`, S[k].still)
  await settle(pose(0), true); for (let i = 1; i <= 44; i++) { frame(pose(i)); if (i > 34) ctx.drawImage(canvas, 0, 0); await idle(); if (i > 34) S[k].moving.push(ctx.getImageData(0, 0, W, H).data) } check(); await png(`grid-${args.view}-moving-${k}`, S[k].moving[5])
}
const row = (a, b) => { const c = compare(a, b), l = low(a, b); return { over2: +(100 * c.over2).toFixed(3), patch: l.worst, patchOver1: l.over1, at: l.where } }
for (const k of ['whole', 'fitted']) { out.rows[k] = { still: row(S.reference.still, S[k].still), moving: S[k].moving.map((x, i) => row(S.reference.moving[i], x)) }; log(args.view, k, 'still', out.rows[k].still); log(args.view, k, 'moving, % of patches over 1 level by frame', out.rows[k].moving.map(r => r.patchOver1), 'worst', out.rows[k].moving.map(r => Math.max(...r.patch.map(Math.abs)))) }
return out
