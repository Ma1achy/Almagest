// The real march with rays thinned by distance. args: view, survey, tag, arms {name: {cuts, fp, step, whole, offset: first phase}}, reps, phases (0: timing only), scale (step length).
// Times whole marches (froxel to tent) in both orders; saves the mean of `phases` single frames and the first alone.
if (!args.phases && !args.tag) Object.assign(args, { tag: 'curve', phases: 8 })
const id = [args.view, args.survey, args.tag].filter(Boolean).join('_'), pose = poseAt(args.frame ?? 0), N = args.phases ?? 16
// Every setting at the moving dust filter (0.12 of a step) and, as f03, at the settled one (0.03); 'fine' is the truth: every ray, 1/16 step.
const all = { ...args.arms }
if (args.tag === 'star') { // exp/star-integral's placement: cuts by least share, at filter 0.06
  const cuts = { whole: [], 'c2.9_10.5': [2.9, 10.5], 'c1.7_7': [1.7, 7], 'c1_4.8': [1, 4.8] }
  for (const k of [1, 2]) for (const n in cuts) for (const share of [.2, .5]) all[`${n}_s${share}_x${k}`] = { cuts: cuts[n], share, filter: .06, scale: 1 / k }
  for (const [n, c] of [['fine', []], ['fine_c1.7_7', cuts['c1.7_7']]]) all[n] = { cuts: c, share: 1, scale: 1 / 16, bands: 12 }
} else if (args.tag === 'place') { // the fixed rule against placed samples, both at filter 0.06; truth and exposure from the curve run ('expo' is its whole_x2)
  const f = { filter: .06 }, far = [1, 4.8], mid = [1.7, 7], plain = { share: 1, gain: 0 }
  all.expo = { cuts: [], ...plain, scale: .5 }
  for (const k of [2, 4]) { all['c1_4.8_plain_x' + k] = { cuts: far, ...plain, ...f, scale: 1 / k }; all['c1.7_7_plain_x' + k] = { cuts: mid, ...plain, ...f, scale: 1 / k } }
  for (const k of [1, 2]) for (const [n, cuts] of [['whole', []], ['c1.7_7', mid], ['c1_4.8', far]]) all[`${n}_s0.2_x${k}`] = { cuts, ...f, scale: 1 / k }
  for (const k of [1, 2]) all['c1_4.8_s0.5_x' + k] = { cuts: far, share: .5, ...f, scale: 1 / k }
  for (const [share, gain, k] of [[.2, 5, 2], [.5, 5, 2], [.5, 2.5, 4]]) all[`c1_4.8_s${share}_g${gain}_x${k}`] = { cuts: far, share, gain, ...f, scale: 1 / k }
  if (args.fine) all.fine = { cuts: [], ...plain, scale: 1 / 16, bands: 12 } // no curve run to borrow from
  else for (const rotate of [false, true]) all['c1_4.8_plain_x2_n16' + (rotate ? '_rot' : '')] = { cuts: far, ...plain, ...f, scale: .5, rotate, phases: 16 }
} else if (args.tag === 'walk') { // on exp/transport-split's dust walk: cuts by the share of the picture's error a dust sample may carry
  const cut = { whole: [], 'c2.9_10.5': [2.9, 10.5], 'c1_4.8': [1, 4.8] }
  for (const e of [.012, .03]) for (const n in cut) all[`${n}_e${e}`] = { cuts: cut[n], walk: [64, e, 1, 2] }
  all['whole_e0.006'] = { cuts: [], walk: [64, .006, 1, 2] }
  if (args.view === 'arm') { all['c1_4.8_e0.012_n16'] = { ...all['c1_4.8_e0.012'], phases: 16 }; all['c1_4.8_e0.012_n16_rot'] = { ...all['c1_4.8_e0.012'], phases: 16, rotate: true }; all['c2.9_10.5_e0.012_n16_rot'] = { ...all['c2.9_10.5_e0.012'], phases: 16, rotate: true } }
} else if (args.tag === 'first') { // a frame with nothing to reuse: every ray, the map's start, and half as many rays beyond 1 kpc, as the shells' quick copies
  for (const [n, cuts] of [['whole', []], ['c4.8_14.4', [4.8, 14.4]], ['c2.9_10.5', [2.9, 10.5]], ['c2.4_9.5', [2.4, 9.5]], ['c1.7_7', [1.7, 7]], ['c1', [1]]]) for (const e of [.012, .02]) all[`${n}_e${e}`] = { cuts, walk: [64, e, 1, 2] }
} else if (args.tag === 'plain') { // the same cuts on the march without the dust walk, and on the walk: which one lands
  for (const plain of [true, false]) for (const [n, cuts] of [['whole', []], ['c2.9_10.5', [2.9, 10.5]]]) all[(plain ? 'plain_' : 'walk_') + n] = { cuts, plain }
} else if (args.tag === 'curve') { // time against error: cuts by step length, then thinning alone at the fine step
  for (const [n, cuts] of [['whole', []], ['c2.9_10.5', [2.9, 10.5]], ['c1_4.8', [1, 4.8]]]) for (const k of [1, 2, 4]) all[n + '_x' + k] = { cuts, scale: 1 / k }
  for (const [n, cuts] of [['whole', []], ['c2.9_10.5', [2.9, 10.5]], ['c1_4.8', [1, 4.8]]]) all[n + '_x1_f03'] = { cuts, filter: .03 }
  // Rays that change places in their block by frame, and the same without, over a whole cycle of 16: what a history could gather.
  for (const [n, cuts] of [['c2.9_10.5', [2.9, 10.5]], ['c1_4.8', [1, 4.8]]]) for (const rotate of [false, true]) all[`${n}_x2_n16${rotate ? '_rot' : ''}`] = { cuts, rotate, scale: .5, phases: 16 }
  for (const [n, cuts] of [['fine', []], ['fine_c2.9_10.5', [2.9, 10.5]], ['fine_c1_4.8', [1, 4.8]], ['fine_c4.8_14', [4.8, 14.4]]]) all[n] = { cuts, scale: 1 / 16, bands: 12 }
} else all.layered_whole = { cuts: [1, 4.8], whole: true }
if (!args.tag) { for (const n of Object.keys(args.arms)) all[n + '_f03'] = { ...args.arms[n], filter: .03 }; if (N) all.fine = { cuts: [], scale: 1 / 16, phases: 8, bands: 12 } }
args.arms = all; const arms = Object.entries(all)
const qs = dev.createQuerySet({ type: 'timestamp', count: 2 }), qb = dev.createBuffer({ size: 16, usage: 0x200 | 4 }), qr = dev.createBuffer({ size: 16, usage: 9 })
async function march({ filter, scale, phases, bands, offset, walk, plain, ...cfg }, j = 0) {
  usePlain(!!plain)
  if (walk) q.writeBuffer(d.accBufs[0], 32, Float32Array.of(...walk))
  setAcc(0, jitter(j + (offset ?? 0)), 1, filter ?? .12, scale ?? args.scale ?? 1)
  d.farRays = cfg; d.rayFrame = j; d.froxelDirty = true; d.ensureBands(bands ?? 1); d.timedFrame = d.lastFrame = 0
  if (bands) { // long marches: a submit for each band
    for (let b = 0; b < d.bandCount; b++) { const e = dev.createCommandEncoder(); d.encodeUnits(e, [[0, b]]); q.submit([e.finish()]); await idle() }
    check(); return 0
  }
  const e = dev.createCommandEncoder(); d.encodeUnits(e, [[0, 0]], { querySet: qs, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 })
  e.resolveQuerySet(qs, 0, 2, qb, 0); e.copyBufferToBuffer(qb, 0, qr, 0, 16); q.submit([e.finish()])
  await qr.mapAsync(1); const t = new BigUint64Array(qr.getMappedRange().slice(0)); qr.unmap(); check(); return Number(t[1] - t[0]) / 1e6
}
const out = { view: args.view, survey: args.survey, arms: args.arms, ms: {}, camera: null }
d.farRays = { cuts: [] }; await settle(pose); await production(pose, 1); await meter(pose); await settle(pose, true)
const obs = o.frameCtx.obsData ?? null; if (obs) out.kext = [...obs.slice(36, 40)]
if (arms.some(([, c]) => c.plain)) await makePlain()
const timed = arms.filter(([, c]) => !c.bands)
for (const [n, c] of timed) { out.ms[n] = []; await march(c) }
for (let i = 0; i < (args.reps ?? 6); i++) for (const [n, c] of i % 2 ? [...timed].reverse() : timed) out.ms[n].push(await march(c))
for (const n in out.ms) { const s = [...out.ms[n]].sort((a, b) => a - b); log(id, n, 'median ms', s[s.length >> 1].toFixed(2), 'min', s[0].toFixed(2)) }
await post(`rate-${id}.json`, JSON.stringify(out)) // kept if a picture fails later
if (args.truth) { // another run's fine march, drawn at this run's exposure
  const t = await load(`rate-${args.truth}-fine-mean.f32`); put(d.half[2], t); await post(`rate-${id}-fine-mean.rgba`, await grab(pose)); await post(`rate-${id}-fine-mean.f32`, t); await post(`rate-${id}-fine-trans.f32`, await load(`rate-${args.truth}-fine-trans.f32`))
}
if (N) for (const [n, c] of arms) {
  const sum = new Float32Array(w * h * 4), trans = new Float32Array(w * h), M = c.phases ?? N
  for (let j = 0; j < M; j++) {
    await march(c, j)
    if (!j) { await post(`rate-${id}-${n}-one.f32`, await plane(d.half[2])); await post(`rate-${id}-${n}-one.rgba`, await grab(pose)) }
    const x = await plane(d.mean[2]); for (let i = 0; i < x.length; i++) sum[i] += x[i] / M; for (let i = 0; i < trans.length; i++) trans[i] += Math.exp(-x[4 * i]) / M
  }
  await post(`rate-${id}-${n}-trans.f32`, trans); await post(`rate-${id}-${n}-mean.f32`, sum); put(d.half[2], sum); await post(`rate-${id}-${n}-mean.rgba`, await grab(pose)); log(id, n, 'saved')
}
usePlain(false); restore(); await post(`rate-${id}.json`, JSON.stringify(out)); return out
