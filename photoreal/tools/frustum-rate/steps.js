// Steps a ray takes in each depth layer, and the march's time, with samples placed by importance or by the fixed rule. Needs FR_STEPS=layers. args: view, cuts.
const pose = poseAt(0), cuts = args.cuts ?? [1, 4.8], fixed = { share: 1, gain: 0 }, out = {}
const arms = { fixed: { cuts: [], ...fixed }, placed: { cuts: [] }, fixed_split: { cuts, whole: true, ...fixed }, placed_split: { cuts, whole: true }, fixed_thin: { cuts, ...fixed }, placed_thin: { cuts }, share0: { cuts, share: 0.05 }, gain5: { cuts, gain: 5 } }
const qs = dev.createQuerySet({ type: 'timestamp', count: 2 }), qb = dev.createBuffer({ size: 16, usage: 0x200 | 4 }), qr = dev.createBuffer({ size: 16, usage: 9 })
async function march(cfg, scale = 1) {
  setAcc(0, jitter(0), 1, .06, scale); d.farRays = cfg; d.rayFrame = 0; d.froxelDirty = true; d.ensureBands(1); d.timedFrame = d.lastFrame = 0
  const e = dev.createCommandEncoder(); d.encodeUnits(e, [[0, 0]], { querySet: qs, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 })
  e.resolveQuerySet(qs, 0, 2, qb, 0); e.copyBufferToBuffer(qb, 0, qr, 0, 16); q.submit([e.finish()])
  await qr.mapAsync(1); const t = new BigUint64Array(qr.getMappedRange().slice(0)); qr.unmap(); check(); return Number(t[1] - t[0]) / 1e6
}
async function mean(tex) { // of the first channel
  const p = Math.ceil(tex.width * 16 / 256) * 256, e = dev.createCommandEncoder(); e.copyTextureToBuffer({ texture: tex }, { buffer: rb, bytesPerRow: p }, [tex.width, tex.height]); q.submit([e.finish()])
  await rb.mapAsync(1); const a = new Float32Array(rb.getMappedRange()); let s = 0
  for (let y = 0; y < tex.height; y++) for (let x = 0; x < tex.width; x++) s += a[y * p / 4 + 4 * x]
  rb.unmap(); check(); return s / (tex.width * tex.height)
}
d.farRays = { cuts: [] }; await settle(pose); await production(pose, 1); await meter(pose); await settle(pose, true)
const ms = {}, L = Object.entries(arms); for (const [, c] of L) await march(c)
for (let i = 0; i < 6; i++) for (const [n, c] of i % 2 ? [...L].reverse() : L) for (const k of [1, 1e5]) (ms[n + (k > 1 ? '_nosteps' : '')] ??= []).push(await march(c, k))
for (const [n, c] of L) {
  await march(c); const s = c.cuts.length ? await Promise.resolve().then(async () => { const x = []; for (const l of d.rateSet.layers) x.push([await mean(l.planes[0]), l.block]); return x }) : [[await mean(d.mean[0]), 1]]
  const t = k => { const x = ms[k].sort((a, b) => a - b); return (x[2] + x[3]) / 2 }
  out[n] = { ms: t(n), empty: t(n + '_nosteps'), steps: s.map(x => x[0]), perTexel: s.map(([x, b]) => x / b / b) }
  log(args.view, n, 'ms', t(n).toFixed(1), 'almost no steps', t(n + '_nosteps').toFixed(1), 'steps per ray by layer', s.map(x => x[0].toFixed(1)).join(' '), 'per texel', out[n].perTexel.reduce((a, b) => a + b, 0).toFixed(1))
}
restore(); return out
