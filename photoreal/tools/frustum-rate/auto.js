// Rates placed by recent frames. args: view, survey, aims (0: every ray; a list: fixed cuts), frames, turn (degrees a frame), jump (frame of a cut to 'view' from elsewhere), save [frames],
// end: fly so that the last frame is the view's own pose, which truth (a fine march's id) was made for; clip [x, y, w, h]: that crop of every frame.
// Flies the track with real single frames; logs ms, mean cuts and their fastest change; saves pictures, light and cut maps of the named frames, for the rate and for every ray.
const id = ['auto', args.view, args.survey, args.tag].filter(Boolean).join('_'), F = args.frames ?? 40, save = args.save ?? []
const qs = dev.createQuerySet({ type: 'timestamp', count: 2 }), qb = dev.createBuffer({ size: 16, usage: 0x200 | 4 }), qr = dev.createBuffer({ size: 16, usage: 9 })
const turned = (c, deg) => { const x = structuredClone(c), a = deg * Math.PI / 360, [w0, x0, y0, z0] = [c.flyQuat[3], c.flyQuat[0], c.flyQuat[1], c.flyQuat[2]], [sw, sy] = [Math.cos(a), Math.sin(a)]
  x.flyQuat = [x0 * sw - z0 * sy, y0 * sw + w0 * sy, z0 * sw + x0 * sy, w0 * sw - y0 * sy]; return x }
const at = n => { let c = poseAt(args.end ? n - F + 1 : n); if (args.turn) c = turned(c, args.turn * n); return c }
let ms
async function go(pose, cfg) { // one moving frame of the renderer, its march timed
  d.farRays = cfg; d.encodeUnits = (e, u) => units.call(d, e, u, { querySet: qs, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 })
  try { d.lastMarch = ''; o.opticalFrame = null; frame(pose) } finally { d.encodeUnits = units }
  const e = dev.createCommandEncoder(); e.resolveQuerySet(qs, 0, 2, qb, 0); e.copyBufferToBuffer(qb, 0, qr, 0, 16); q.submit([e.finish()])
  await qr.mapAsync(1); const t = new BigUint64Array(qr.getMappedRange().slice(0)); qr.unmap(); ms = Number(t[1] - t[0]) / 1e6; check()
}
async function cuts() {
  const t = d.rateSet.cuts, p = Math.ceil(t.width * 16 / 256) * 256, b = dev.createBuffer({ size: p * t.height, usage: 9 }), e = dev.createCommandEncoder()
  e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: p }, [t.width, t.height]); q.submit([e.finish()]); await b.mapAsync(1)
  const a = new Float32Array(b.getMappedRange()), out = []; for (let y = 0; y < t.height; y++) for (let x = 0; x < t.width; x++) out.push(a[y * p / 4 + 4 * x] * 4.727272727, a[y * p / 4 + 4 * x + 1] * 4.727272727)
  b.destroy(); out.w = t.width; return out
}
if (args.plain) { await makePlain(); usePlain(true) } // plain: without the dust walk
d.farRays = { cuts: [] }; await settle(at(0)); await production(at(0), 1); await meter(at(0)); await settle(at(0), true)
const res = { args, runs: {} }
const cut = (x, [a, b, cw, ch]) => { const y = new Uint8Array(cw * ch * 4); for (let j = 0; j < ch; j++) y.set(x.subarray(4 * ((b + j) * W + a), 4 * ((b + j) * W + a + cw)), 4 * j * cw); return y }
for (const aim of args.aims) {
  const fixed = Array.isArray(aim), name = fixed ? 'c' + aim.join('_') : aim ? 'a' + aim : 'whole', run = res.runs[name] = { ms: [], cut2: [], cut4: [], fastest: [] }, cfg = fixed ? { cuts: aim } : aim ? { cuts: [4.8, 14.4], aim } : { cuts: [] }
  d.freeRateSet(); let last
  for (let n = 0; n < F; n++) {
    await go(at(n), cfg); run.ms.push(ms)
    if (aim && !fixed) {
      const c = await cuts(), med = k => { const s = c.filter((_, i) => i % 2 === k).sort((a, b) => a - b); return [s[s.length >> 3], s[s.length >> 1], s[s.length * 7 >> 3]].map(x => +x.toFixed(2)) }
      run.cut2.push(med(0)); run.cut4.push(med(1)); if (last) run.fastest.push(Math.max(...c.map((x, i) => Math.abs(Math.log2(x / last[i]))))); last = c
      if (save.includes(n)) await post(`${id}-${name}-${n}-cuts.f32`, new Float32Array(c))
    }
    if (args.clip) await post(`${id}-${name}-clip.rgba` + (n ? '?append' : ''), cut(await grab(at(n)), args.clip))
    if (save.includes(n)) { await post(`${id}-${name}-${n}.rgba`, await grab(at(n))); await post(`${id}-${name}-${n}.f32`, await plane(d.mean[2])) }
  }
  if (args.phases) { // the last view held: the mean of single frames shows what detail is lost, free of grain
    const sum = new Float32Array(w * h * 4), pose = at(F - 1)
    for (let j = 0; j < args.phases; j++) {
      setAcc(0, jitter(j), 1, .12, 1); d.farRays = cfg; d.froxelDirty = true; d.ensureBands(1); d.timedFrame = d.lastFrame = 0
      const e = dev.createCommandEncoder(); d.encodeUnits(e, [[0, 0]]); q.submit([e.finish()]); await idle(); check()
      const x = await plane(d.mean[2]); for (let i = 0; i < x.length; i++) sum[i] += x[i] / args.phases
    }
    await post(`${id}-${name}-mean.f32`, sum); put(d.half[2], sum); await post(`${id}-${name}-mean.rgba`, await grab(pose)); restore()
  }
  const med = a => [...a].sort((x, y) => x - y)[a.length >> 1].toFixed(2)
  log(id, name, 'ms first', run.ms[0].toFixed(2), 'last ten', med(run.ms.slice(-10)), 'cuts2', run.cut2.at(-1), 'cuts4', run.cut4.at(-1), 'fastest', run.fastest.length ? Math.max(...run.fastest).toFixed(3) : '')
}
if (args.truth) { put(d.half[2], await load(`rate-${args.truth}-fine-mean.f32`)); await post(`${id}-fine-mean.rgba`, await grab(at(F - 1))); restore() }
return res
