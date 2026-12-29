// Moving frames, timed three ways from the same start: plain (nothing attached), passes (each pass stamped), split (a new pass
// at every change of pipeline, so that work sharing one pass gets its own time; the extra passes cost a little).
const pose = i => poseAt('move', i), out = { view: args.view, build: args.build, arms: {} }, n = args.n ?? 80
const Q = 1024, qs = dev.createQuerySet({ type: 'timestamp', count: Q }), res = dev.createBuffer({ size: 8 * Q, usage: 516 }), rb = dev.createBuffer({ size: 8 * Q, usage: 9 })
let mode = '', marks = []; const E = GPUCommandEncoder.prototype, begin = {}, name = p => window.__pipes.get(p) ?? '?'
const writes = m => { const i = 2 * marks.length; marks.push(m); return { querySet: qs, beginningOfPassWriteIndex: i, endOfPassWriteIndex: i + 1 } }
for (const k of ['beginComputePass', 'beginRenderPass']) { begin[k] = E[k]; E[k] = function (x) {
  if (!mode || 2 * marks.length + 2 > Q || x?.timestampWrites) return begin[k].call(this, x)
  let m = { pass: x?.label ?? '', names: [] }, p = begin[k].call(this, { ...x, timestampWrites: writes(m) })
  if (mode === 'passes' || k === 'beginRenderPass') { const s = p.setPipeline; p.setPipeline = y => { if (m.names.at(-1) !== name(y)) m.names.push(name(y)); return s.call(p, y) }; return p }
  const groups = new Map(), enc = this
  return new Proxy({}, { get: (_, f) => {
    if (f === 'setBindGroup') return (i, ...a) => { groups.set(i, a); p.setBindGroup(i, ...a) }
    if (f === 'setPipeline') return y => { const l = name(y)
      if (m.names.length && m.names[0] !== l) { p.end(); m = { pass: x?.label ?? '', names: [] }; p = begin[k].call(enc, { ...x, timestampWrites: writes(m) }); for (const [i, a] of groups) p.setBindGroup(i, ...a) }
      m.names = [l]; p.setPipeline(y) }
    const v = p[f]; return typeof v === 'function' ? v.bind(p) : v } }) } }
const stamps = async () => { const c = marks.length; if (!c) return []; const e = dev.createCommandEncoder(); e.resolveQuerySet(qs, 0, 2 * c, res, 0); e.copyBufferToBuffer(res, 0, rb, 0, 16 * c); submit([e.finish()]); await rb.mapAsync(1); const x = new BigUint64Array(rb.getMappedRange().slice(0)); rb.unmap()
  return marks.map((m, i) => [m.pass, m.names.join('+'), Number(x[2 * i]) / 1e6, Number(x[2 * i + 1]) / 1e6]) }
for (const a of ['plain', 'passes', 'split']) {
  await settle(pose(0)); phase = a; const rows = out.arms[a] = []
  for (let i = 1; i <= n + 20; i++) { marks = []; mode = a === 'plain' ? '' : a; const s0 = { ...d.pages?.stats }, t = performance.now(); frame(pose(i)); const c = performance.now(); mode = ''; await idle(); const e = performance.now(); check()
    const s = d.pages?.stats ?? {}, row = { ms: e - t, cpu: c - t, whole: s.whole - s0.whole, swap: s.pages - s0.pages, fill: s.fills - s0.fills, done: d.pages?.back?.camera ? d.pages.back.done : -1 }; if (a !== 'plain') row.gpu = await stamps(); if (i > 20) rows.push(row) } }
const q3 = a => { a = a.map(r => r.ms).sort((x, y) => x - y); return [a[a.length >> 1], a[Math.floor(a.length * .95)], a.at(-1)].map(Math.round) }
log(args.view, args.build, Object.entries(out.arms).map(([k, a]) => [k, q3(a)])); return out
