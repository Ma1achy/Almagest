// Faint stretches of a page marched at a quarter of their rays: moving frames at several limits against every ray marched, in display
// levels, with the steps each takes, and both against the settled still of the last pose.
const pose = i => poseAt('move', i), P = d.pages, out = { view: args.view, rows: {} }, from = args.from ?? 70, S = {}
await settle(pose(0)); await production(pose(0), 16); await meter(pose(0)); const limits = args.limits ?? [0, 1e-4, 1e-3, 1e-2]
for (const l of limits) { P.options.faint = l; P.reset(); await settle(pose(0), true); S[l] = []; let n = 0; d.vtCount = true
  for (let i = 1; i <= from + 9; i++) { if (i === from - 40) d.vt.resetStats(); frame(pose(i)); if (i >= from) ctx.drawImage(canvas, 0, 0); await idle(); if (i >= from) S[l].push(ctx.getImageData(0, 0, W, H).data) }
  const s = await d.vt.readStats(); d.vtCount = false; check(); out.rows[l] = { samples: s.samples }; await png(`faint-${args.view}-${l}`, S[l][9]) }
const truth = await still(pose(from + 9)); check(); await png(`faint-${args.view}-still`, truth)
const jump = a => { let s = 0; for (let k = 1; k < 10; k++) { const c = compare(a[k - 1], a[k]); s += c.over2 } return +(100 * s / 9).toFixed(3) } // pixels that change by over 2 levels from frame to frame
for (const l of limits) { const r = out.rows[l]; r.share = +(r.samples / out.rows[limits[0]].samples).toFixed(3); const e = compare(truth, S[l][9]), g = low(truth, S[l][9]); r.still = { p99: e.p99, over2: +(100 * e.over2).toFixed(3), bias: +e.bias.toFixed(3), patchOver1: g.over1 }; r.flicker = jump(S[l])
  if (l !== limits[0]) { const c = S[l].map((x, k) => { const c = compare(S[limits[0]][k], x), g = low(S[limits[0]][k], x); return [c.max, +(100 * c.over2).toFixed(3), +c.bias.toFixed(4), g.over1, Math.max(...g.worst.map(Math.abs))] }); r['max, % over 2, bias, % patches over 1, worst patch'] = [c[0], c[4], c[9]] }
  log(args.view, l, r) }
return out
