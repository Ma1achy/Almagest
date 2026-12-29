// One galaxy at several sizes on screen, moving: the last frame against the settled still, and the rays and samples of its pages. For two builds, one run each.
const P = d.pages, out = { view: args.view, rows: [] }, last = args.n ?? 60, speed = args.speed ?? 1
for (const z of args.zooms) { const pose = i => { const c = poseAt('move', i * speed); c.zoom *= z; if (c.focalLength_mm) c.focalLength_mm *= z; return c }
  await settle(pose(last)); await production(pose(last), 16); await meter(pose(last)); const truth = await still(pose(last)); check(); if (args.stills) await png(`window-${args.view}-${z}-still`, truth)
  P.reset(); await settle(pose(0), true); const s0 = { ...P.stats }, F = []; d.vtCount = true; d.vt.resetStats()
  for (let i = 1; i <= last; i++) { frame(pose(i)); if (i > last - 6) { ctx.drawImage(canvas, 0, 0); F.push(ctx.getImageData(0, 0, W, H).data) } await idle() }
  const n = await d.vt.readStats(); d.vtCount = false; check(); const x = F.at(-1), c = compare(truth, x), g = low(truth, x); let jump = 0; for (let k = 1; k < F.length; k++) jump += compare(F[k - 1], F[k]).over2 / (F.length - 1)
  const row = { zoom: z, samples: n.samples, texels: P.stats.texels, page: (P.subjects?.[0].front ?? P.front).size ?? P.front.need, drawn: P.stats.drawn, fills: P.stats.fills - s0.fills, whole: P.stats.whole - s0.whole, pages: P.stats.pages - s0.pages, points: P.stats.points, max: c.max, p99: c.p99, over2: +(100 * c.over2).toFixed(3), bias: +c.bias.toFixed(4), 'patches over 1, %': g.over1, worst: g.worst, 'over 2 from frame to frame, %': +(100 * jump).toFixed(3) }
  // Grain in motion: each of the last frames against the settled still of its own pose, and how that error changes from one frame to the next.
  { const E = [], lit = []; for (let k = 2; k < 6; k++) { const t = await still(pose(last - 5 + k)), e = new Int16Array(W * H); for (let i = 0; i < e.length; i++) { const l = t[4 * i] + t[4 * i + 1] + t[4 * i + 2]; e[i] = F[k][4 * i] + F[k][4 * i + 1] + F[k][4 * i + 2] - l; if (k === 2 && l > 12) lit.push(i) } E.push(e) }
    const rms = f => +Math.sqrt(lit.reduce((a, i) => a + f(i) ** 2, 0) / lit.length / 9).toFixed(3); row['grain on the galaxy, levels: in a frame, from frame to frame'] = [rms(i => E[3][i]), rms(i => E[3][i] - E[2][i]), rms(i => E[1][i] - E[0][i])]; row['lit pixels'] = lit.length }
  out.rows.push(row); log(args.view, args.build ?? 'now', row); await png(`window-${args.view}-${z}-${args.build ?? 'now'}`, x) }
return out
