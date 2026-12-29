// Where a moving frame's time goes. Arms, each from the same start: plain (nothing attached), timed (every GPU pass
// stamped, a Chrome trace beside it), rest (the same with no dust marched and no page read). Then the light grid's fill by cells.
const pose = i => poseAt('move', i), T0 = performance.timeOrigin, out = { view: args.view, arms: {} }
const Q = 256, qs = dev.createQuerySet({ type: 'timestamp', count: Q }), res = dev.createBuffer({ size: 8 * Q, usage: 516 }), rb = dev.createBuffer({ size: 8 * Q, usage: 9 })
let on = false, marks = [], bytes = 0, made = []
const E = GPUCommandEncoder.prototype, begin = {}
const site = () => new Error().stack.split('\n').slice(3).map(l => l.match(/at (?:async )?([\w$.]+) /)?.[1]?.split('.').at(-1)).filter(n => n && n !== 'encode' && n !== 'execute' && n !== 'render').slice(0, 2).join(' < ')
for (const k of ['beginComputePass', 'beginRenderPass']) { begin[k] = E[k]; E[k] = function (x) {
  if (!on || 2 * marks.length + 2 > Q || x?.timestampWrites) return begin[k].call(this, x)
  const m = { l: x?.label || site(), p: '' }, i = 2 * marks.length; marks.push(m)
  const p = begin[k].call(this, { ...x, timestampWrites: { querySet: qs, beginningOfPassWriteIndex: i, endOfPassWriteIndex: i + 1 } }), s = p.setPipeline
  p.setPipeline = function (y) { if (!m.p) m.p = y.label || '?'; return s.call(p, y) }; return p } }
for (const k of ['writeBuffer', 'writeTexture']) { const f = q[k].bind(q); q[k] = (...a) => { bytes += k === 'writeBuffer' ? (a[4] !== undefined ? a[4] * (a[2].BYTES_PER_ELEMENT ?? 1) : a[2].byteLength - (a[3] ?? 0) * (a[2].BYTES_PER_ELEMENT ?? 1)) : a[1].byteLength; return f(...a) } }
for (const k of ['createComputePipeline', 'createRenderPipeline', 'createComputePipelineAsync', 'createRenderPipelineAsync', 'createShaderModule', 'createBuffer', 'createTexture']) { const f = dev[k].bind(dev); dev[k] = x => { made.push(k.slice(6)); return f(x) } }
const stamps = async () => { const n = marks.length; if (!n) return []; const e = dev.createCommandEncoder(); e.resolveQuerySet(qs, 0, 2 * n, res, 0); e.copyBufferToBuffer(res, 0, rb, 0, 16 * n); submit([e.finish()]); await rb.mapAsync(1); const x = new BigUint64Array(rb.getMappedRange().slice(0)); rb.unmap()
  return marks.map((m, i) => [m.l + (m.p ? ' | ' + m.p : ''), Number(x[2 * i]) / 1e6, Number(x[2 * i + 1]) / 1e6]) }
async function arm(name, n, timed) {
  await settle(pose(0)); phase = name + ' hold'; let h = 0; do { frame(pose(0)); await idle(); check() } while (++h < 400 && (h < 24 || (name !== 'rest' && d.accumulating)))
  const rows = out.arms[name] = []; phase = name; if (timed) await window.ccTrace(1)
  const go = async () => { for (let i = 1; i <= n; i++) {
    marks = []; bytes = 0; made = []; on = timed; const heap = performance.memory.usedJSHeapSize; if (timed) performance.mark('f' + i)
    const t = performance.now(), tel = frame(pose(i)), c = performance.now(); on = false; await idle(); const e = performance.now(); check(); const b = d.pages?.back
    const row = { at: T0 + t, ms: e - t, cpu: c - t, stages: tel?.cpuStages, heap: heap - (rows.at(-1)?.h0 ?? heap), h0: heap, bytes, made, page: b && name !== 'rest' ? [d.pages.stats.whole, d.pages.stats.pages, b.camera ? b.done : -1, b.rows?.length ?? 0] : null, paged: d.paged }
    if (timed) row.gpu = await stamps(); rows.push(row) } }
  if (name === 'rest') { const f = d.pages?.frame; if (d.pages) d.pages.frame = () => false; try { await unmarched(go) } finally { if (d.pages) d.pages.frame = f } } else await go()
  if (timed) await window.ccTrace(0, `${args.view}-${args.tag}-${name}`)
}
const n = args.n ?? 100; await arm('plain', args.march ?? n, false); if (!args.only) { await arm('timed', args.march ?? n, true); await arm('rest', n, true) }
if (args.cells) { out.cells = {}; for (const c of [48, 96, 192]) {
  d.froxel.cells = c; d.halfW = 0; await settle(pose(0)); const t = []
  for (let i = 0; i < 9; i++) { marks = [{ l: 'fill', p: '' }]; const e = dev.createCommandEncoder(), p = begin.beginComputePass.call(e, { timestampWrites: { querySet: qs, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 } }); d.fillFroxel(p); p.end(); submit([e.finish()]); const [[, a, b]] = await stamps(); t.push(b - a) }
  const x = d.froxelTex; out.cells[c] = { ms: t, size: [x.width, x.height, x.depthOrArrayLayers] }; log(args.view, 'cells', c, out.cells[c].size, 'fill ms', t.map(y => y.toFixed(1)).join(' ')) } }
const q3 = a => { a = a.map(r => r.ms).sort((x, y) => x - y); return [a[a.length >> 1], a[Math.floor(a.length * .95)], a.at(-1)].map(Math.round) }
log(args.view, Object.entries(out.arms).map(([k, a]) => [k, q3(a)])); return out
