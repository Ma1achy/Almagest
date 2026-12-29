// What each kernel of the march costs: the march's time without it. Skipped kernels leave last frame's results in place. args: view.
const pose = poseAt(0), out = {}, K = d.ksPipes
const cfgs = { whole: { cuts: [] }, thin: { cuts: [1, 4.8] } }
const name = new Map(Object.entries(K).filter(([, p]) => p instanceof GPUComputePipeline).map(([n, p]) => [p, n])); log('kernels', [...name.values()].join(' '))
let off = new Set(), cur
const E = GPUComputePassEncoder.prototype, set = E.setPipeline, D = E.dispatchWorkgroups, I = E.dispatchWorkgroupsIndirect
E.setPipeline = function (p) { cur = name.get(p) ?? 'other'; return set.call(this, p) }
E.dispatchWorkgroups = function (...a) { if (!off.has(cur)) return D.apply(this, a) }
E.dispatchWorkgroupsIndirect = function (...a) { if (!off.has(cur)) return I.apply(this, a) }
const march4 = ['light', 'dense1', 'denseN', 'prim'], modes = { all: [], light: ['light'], dense1: ['dense1'], denseN: ['denseN'], prim: ['prim'], march: march4, march_tail: [...march4, 'tail'], march_tail_classify: [...march4, 'tail', 'prepScan', 'classify'], everything: [...march4, 'tail', 'prepScan', 'classify', 'other'] }
const qs = dev.createQuerySet({ type: 'timestamp', count: 2 }), qb = dev.createBuffer({ size: 16, usage: 0x200 | 4 }), qr = dev.createBuffer({ size: 16, usage: 9 })
async function march(cfg, scale, skip) {
  setAcc(0, jitter(0), 1, .06, scale); d.farRays = cfg; d.froxelDirty = true; d.ensureBands(1); d.timedFrame = d.lastFrame = 0; off = new Set(skip)
  const e = dev.createCommandEncoder(); d.encodeUnits(e, [[0, 0]], { querySet: qs, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 }); off = new Set()
  e.resolveQuerySet(qs, 0, 2, qb, 0); e.copyBufferToBuffer(qb, 0, qr, 0, 16); q.submit([e.finish()])
  await qr.mapAsync(1); const t = new BigUint64Array(qr.getMappedRange().slice(0)); qr.unmap(); check(); return Number(t[1] - t[0]) / 1e6
}
d.farRays = { cuts: [] }; await settle(pose); await production(pose, 1); await meter(pose); await settle(pose, true)
for (const [c, cfg] of Object.entries(cfgs)) for (const scale of [1, 1e5]) {
  const ms = {}, L = Object.entries(modes); await march(cfg, scale, [])
  for (let i = 0; i < 8; i++) for (const [n, skip] of i % 2 ? [...L].reverse() : L) (ms[n] ??= []).push(await march(cfg, scale, skip))
  const m = n => { const x = [...ms[n]].sort((a, b) => a - b); return (x[3] + x[4]) / 2 }, all = m('all'), key = c + (scale > 1 ? '_nosteps' : '')
  out[key] = { ms, all, light: all - m('light'), dense1: all - m('dense1'), denseN: all - m('denseN'), prim: all - m('prim'), march: all - m('march'), tail: m('march') - m('march_tail'), classify: m('march_tail') - m('march_tail_classify'), other: m('march_tail_classify') - m('everything'), empty: m('everything') }
  log(args.view, key, Object.entries(out[key]).filter(([n]) => n !== 'ms').map(([n, x]) => n + ' ' + x.toFixed(1)).join(', '))
}
restore(); return out
