// The same flight drawn several ways, frame by frame, as the app draws a moving camera: one march a frame, always the first phase.
// args: view, track ('move' or 'rot'), frames, speed, box [x, y, w, h] native pixels. arms: name -> { reads: [share, most], step }.
const N = args.frames ?? 24, box = (args.box ?? [1060, 660, 900, 560]).map(x => Math.round(x * (size))), speed = args.speed ?? 1
const arms = Object.entries(args.arms ?? { fine: { reads: [0, 1], step: 1 / 16 }, today: { reads: [0, 1] }, walk012: { reads: [.012, 64] }, walk02: { reads: [.02, 64] }, walk03: { reads: [.03, 64] }, fixed4: { reads: [-.02, 4] } })
const set = (reads, step) => q.writeBuffer(d.accBufs[0], 0, Float32Array.of(halton(1, 5), halton(1, 2), halton(1, 3), 1, .12, step, ...reads))
const one = async (pose, { reads, step = 1 }) => { // one frame at the first phase
  set(reads, step); finer(Math.max(1 / step, reads[1] > 1 ? 4 : 1)); d.lastMarch = ''; d.stillFrames = 0; d.lastFrame = -1; frame(pose); await idle()
  const B = Math.ceil(4 / step); d.ensureBands(B)
  for (let b = 0; b < B; b++) { const e = dev.createCommandEncoder(); units.call(d, e, [[0, b]]); q.submit([e.finish()]); await idle(); check() }
  try { return await grab(pose) } finally { finer(1) }
}
const pose = i => poseAt(args.track === 'rot' ? 'rot' : 'move', i * speed), out = { view: args.view, track: args.track, box, arms: Object.fromEntries(arms), rows: [] }
await settle(pose(0)); await one(pose(0), arms[0][1]); await meter(pose(0))
let before = null
for (let k = 0; k < N; k++) {
  await settle(pose(k), true); const got = {}; for (const [n, a] of arms) got[n] = await one(pose(k), a)
  const row = { k }, ref = got[arms[0][0]]
  for (const [n] of arms) { // error against the fine march, and how it changed since the frame before; display levels, worst channel
    const x = got[n], err = new Uint32Array(512), jump = new Uint32Array(512); let light = 0, own = 0
    for (let i = 0; i < x.length; i += 4) { let e = 0, c = 0, t = 0; for (let m = 0; m < 3; m++) { const z = x[i + m] - ref[i + m]; light += x[i + m]; e = Math.max(e, Math.abs(z)); if (before) { c = Math.max(c, Math.abs(z - before[n][i + m] + before[arms[0][0]][i + m])); t = Math.max(t, Math.abs(x[i + m] - before[n][i + m])) } } err[e]++; jump[n === arms[0][0] ? t : Math.min(c, 511)]++ }
    const at = (h, p) => { let s = 0; for (let i = 511; i >= 0; i--) { s += h[i]; if (s > (1 - p) * x.length / 4) return i } return 0 }
    row[n] = { light: +(light / x.length * 4 / 3).toFixed(2), err: at(err, .99), flicker: before ? at(jump, .99) : null }
    await png(`film-${args.view}-${args.track}-${size}-${n}-${String(k).padStart(2, '0')}`, x, box)
  }
  if (globalThis.paced) row.capped = undefined
  out.rows.push(row); before = got; log(k, row); await window.ccPart(JSON.stringify(out))
}
set([.012, 64], 1); return out
