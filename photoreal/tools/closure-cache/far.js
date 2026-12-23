// Inside a galaxy: the march's time and steps beyond a distance, one jittered ray a texel, unsplit march.
const pc = 1e-3 / (d.vt.scene.kpcPerUnit), cutsPc = [30, 100, 300, 1000, 3000, 10000], out = { view: args.view, kpcPerUnit: d.vt.scene.kpcPerUnit, rows: [] }
radii.fill(1e5); cutsPc.forEach((x, i) => { radii[i] = x * pc })
await settle(A); const set = newSet(), t = { n: 1, filter: .12 }
await build(set, t); const steps = (await layerStats(set)).slice(0, 7), all = steps.reduce((a, b) => a + b, 0)
const time = async range => { const x = []; for (let i = 0; i < 5; i++) x.push(await build(set, { ...t, range })); return x.sort((a, b) => a - b)[2] }
const total = await time(0), none = await time(15) // the last segment is empty: what a march of nothing costs, the dust's light table included
log('kpc per unit', out.kpcPerUnit, 'whole march ms', +total.toFixed(1), 'empty', +none.toFixed(1), 'steps a ray', +all.toFixed(1)); Object.assign(out, { total, none, steps })
for (const [i, c] of cutsPc.entries()) { const far = await time(i + 1), near = await time((i + 1) << 8), row = { pc: c, stepsBeyond: +(100 * steps.slice(i + 1).reduce((a, b) => a + b, 0) / all).toFixed(1), farMs: +far.toFixed(1), nearMs: +near.toFixed(1), farShare: +(100 * (far - none) / (total - none)).toFixed(1), pxPc: c * 1 / (cam.cameraFocalPx(A)) }; log(row); out.rows.push(row) }
return out
