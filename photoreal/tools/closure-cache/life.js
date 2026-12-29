// Lifetime on whole frames. The anchor's cached segments are reprojected to later cameras and
// compared, on the displayed 8-bit frame, with a set built there from different samples.
const track = args.track, ds = args.d, KF = 8
const pose0 = poseAt(track, 0), out = { view: args.view, track, step, D, radii, eyeA, anchorPose, focal: cam.cameraFocalPx(A), d: [] }
const R = newSet(), A64 = newSet(), S = newSet(), a8 = newSet(8), a4 = newSet(4), a8_16 = newSet(8), p8 = newSet(8)
const NA = args.n ?? 64
await build(A64, { n: NA, flags: args.flags ?? 1 }); await merge(A64, a8, 2); await merge(A64, a4, 4)
out.steps = (await layerStats(A64)).map(x => x / NA)
await build(S, { n: 16 }); await merge(S, a8_16, 2)
await build(S, { n: 1, filter: .12 }); await merge(S, p8, 2)
const fails = {}, fail = k => fails[k] ??= new Uint8Array(W * H).fill(255)
const box = { sun: [1100, 500, 900, 560], disc: [1100, 600, 900, 560], disc60: [1100, 600, 900, 560] }[args.view] ?? [1060, 660, 900, 560]
for (let i = 0; i < ds.length; i++) {
  const n = ds[i], pose = poseAt(track, n), t0 = performance.now(), row = { n }
  await settle(pose); await build(R, { first: 64, n: NA })
  await compose(pose, R, a8); row.meter = await meter(pose)
  const ref = await grab(pose)
  row.again = compare(ref, await grab(pose))
  const base = await production(pose, 1); row.base = compare(ref, base, fail('base'), i)
  const arm = async (k, set, opt, against = ref, keep = false) => { const { x, miss } = await image(pose, R, set, opt); row[k] = compare(against, x, keep ? fail(k) : null, i); row[k].miss = miss; return x }
  const x8 = await arm('k8', a8, { mask: 255 }, ref, true)
  await arm('k16', A64, { G: 1, mask: 65535 }, ref, true); await arm('k4', a4, { G: 4, mask: 15 }, ref, true)
  await arm('k8cubic', a8, { mask: 255, flags: DEPTH | CUBIC }); await arm('k8mid', a8, { mask: 255, flags: 0 }); await arm('k8freshknots', a8, { mask: 255, flags: DEPTH | FRESHKNOT })
  await arm('k8n16', a8_16, { mask: 255 }, ref, true)
  for (let m = 1; m < KF; m++) await arm('live' + m, a8, { mask: 255 & ~((1 << m) - 1) }, ref, m === 2 || m === 4)
  for (let k = 0; k < KF; k++) await arm('seg' + k, a8, { mask: 1 << k }, ref, true)
  // Point samples, drawn as production draws one moving frame (3 x 3 tent): against the mean, and against a fresh set of their own kind.
  const px = await arm('point', p8, { mask: 255, tent: true }, ref, true)
  await build(S, { n: 1, filter: .12 }); await compose(pose, S, p8, { tent: true }); const f1 = await grab(pose)
  row.pointself = compare(f1, px, fail('pointself'), i)
  row.sec = (performance.now() - t0) / 1000
  if (args.png?.includes(n)) { const t = `life-${args.view}-${track}-${n}`; await png(t + '-ref', ref, box); await png(t + '-k8', x8, box); await png(t + '-base', base, box); await png(t + '-diff', diffImage(ref, x8, 16), box) }
  out.d.push(row); await window.ccPart(JSON.stringify(out))
  const s = k => k + ' ' + [row[k].med, row[k].p99, (100 * row[k].over2).toFixed(2)].join('/')
  log(`d=${n}`, ['again', 'base', 'k16', 'k8', 'k4', 'k8cubic', 'k8freshknots', 'k8n16', 'live2', 'live4', 'live6', 'point', 'pointself'].map(s).join('  '), 'miss ' + (100 * row.k8.miss[4]).toFixed(1), row.sec.toFixed(0) + 's')
}
return out
