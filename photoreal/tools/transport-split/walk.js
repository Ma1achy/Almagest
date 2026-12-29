// The real march with the fine dust walk. args: view, survey, reps, phases, arms {name: {walk: [most samples, share, a footprint, step], scale, filter, bands}}.
// plain: the kernel with the walk compiled out; walk: with only the walk. Times whole marches (froxel to tent) in both orders;
// saves the mean of `phases` single frames and the first alone.
const id = [args.view, args.survey, args.tag].filter(Boolean).join('_'), pose = poseAt(args.frame ?? 0), N = args.phases ?? 8
const arms = Object.entries(args.arms ?? {
  today: {}, half: { scale: .5 }, quarter: { scale: .25 },
  w2_012: { walk: [64, .012, 1, 2] }, w3_012: { walk: [64, .012, 1, 3] }, w3_016: { walk: [64, .016, 1, 3] }, w3_006: { walk: [64, .006, 1, 3] },
  fine: { scale: 1 / 16, bands: 12 },
})
const layout = dev.createPipelineLayout({ bindGroupLayouts: [d.marchLayout, d.vt.layout, d.ksBandLayout] }), pipes = {}
for (const [n, on] of [['plain', 'false'], ['walk', 'true']]) {
  const code = d.marchCode.replace(/KS_WALK: bool = \w+/, 'KS_WALK: bool = ' + on); if (!code.includes('KS_WALK: bool = ' + on)) throw Error('walk switch')
  const m = dev.createShaderModule({ code }); for (const e of (await m.getCompilationInfo()).messages) if (e.type === 'error') throw Error(n + ' ' + e.lineNum + ' ' + e.message)
  pipes[n] = { ...d.ksPipes }
  await Promise.all(['classify', 'light', 'dense1', 'denseN', 'prim', 'tail'].filter(k => pipes[n][k]).map(async k => { pipes[n][k] = await dev.createComputePipelineAsync({ layout, compute: { module: m, entryPoint: 'ks_' + k } }) }))
}
const shipped = d.ksPipes
const qs = dev.createQuerySet({ type: 'timestamp', count: 2 }), qb = dev.createBuffer({ size: 16, usage: 0x200 | 4 }), qr = dev.createBuffer({ size: 16, usage: 9 })
async function march({ filter, scale, bands, walk, shipped: both }, j = 0) {
  setAcc(0, jitter(j), 1, filter ?? .12, scale ?? 1); q.writeBuffer(d.accBufs[0], 32, Float32Array.of(...(walk ?? [0, 0, 0, 0])))
  d.ksPipes = both ? shipped : pipes[walk ? 'walk' : 'plain']; d.froxelDirty = true; d.ensureBands(bands ?? 1); d.timedFrame = d.lastFrame = 0
  if (bands) {
    for (let b = 0; b < d.bandCount; b++) { const e = dev.createCommandEncoder(); d.encodeUnits(e, [[0, b]]); q.submit([e.finish()]); await idle() }
    check(); return 0
  }
  const e = dev.createCommandEncoder(); d.encodeUnits(e, [[0, 0]], { querySet: qs, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 })
  e.resolveQuerySet(qs, 0, 2, qb, 0); e.copyBufferToBuffer(qb, 0, qr, 0, 16); q.submit([e.finish()])
  await qr.mapAsync(1); const t = new BigUint64Array(qr.getMappedRange().slice(0)); qr.unmap(); check(); return Number(t[1] - t[0]) / 1e6
}
const out = { view: args.view, survey: args.survey, arms: Object.fromEntries(arms), ms: {} }
await settle(pose); await production(pose, 1); await meter(pose); await settle(pose, true)
const timed = arms.filter(([, c]) => !c.bands)
for (const [n, c] of timed) { out.ms[n] = []; await march(c) }
for (let i = 0; i < (args.reps ?? 6); i++) for (const [n, c] of i % 2 ? [...timed].reverse() : timed) out.ms[n].push(await march(c))
for (const n in out.ms) if (out.ms[n].length) { const s = [...out.ms[n]].sort((a, b) => a - b); log(id, n, 'median ms', s[s.length >> 1].toFixed(2), 'min', s[0].toFixed(2)) }
if (N) for (const [n, c] of arms) {
  const sum = new Float32Array(w * h * 4)
  for (let j = 0; j < N; j++) {
    await march({ bands: 4, ...c }, j) // short submits: a slow whole march can lose the device
    if (!j) await post(`walk-${id}-${n}-one.rgba`, await grab(pose))
    const x = await plane(d.mean[2]); if (!j) await post(`walk-${id}-${n}-one.f32`, x); for (let i = 0; i < x.length; i++) sum[i] += x[i] / N
  }
  await post(`walk-${id}-${n}-mean.f32`, sum); put(d.half[2], sum); await post(`walk-${id}-${n}-mean.rgba`, await grab(pose)); log(id, n, 'saved')
}
d.ksPipes = shipped; q.writeBuffer(d.accBufs[0], 32, Float32Array.of(64, .012, 1, 2)); restore(); await post(`walk-${id}.json`, JSON.stringify(out)); return out
