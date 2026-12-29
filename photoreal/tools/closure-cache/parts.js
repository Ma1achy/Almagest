// GPU timestamps of a page frame's parts (exclusive lock): read, one build slice, the rays entering, the froxel.
const pg = d.pages, pose = i => poseAt('move', i * .5)
const qs = dev.createQuerySet({ type: 'timestamp', count: 2 }), res = dev.createBuffer({ size: 256, usage: 516 }), rb = dev.createBuffer({ size: 256, usage: 9 })
const T = { querySet: qs, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 }
async function time(rec) { const e = dev.createCommandEncoder(), p = e.beginComputePass({ timestampWrites: T }); rec(p); p.end(); e.resolveQuerySet(qs, 0, 2, res, 0); e.copyBufferToBuffer(res, 0, rb, 0, 16); q.submit([e.finish()]); await rb.mapAsync(1); const t = new BigUint64Array(rb.getMappedRange()), x = Number(t[1] - t[0]) / 1e6; rb.unmap(); check(); return x }
await settle(pose(0)); await meter(pose(0)); pg.reset()
for (let i = 0; i < 90; i++) { o.opticalFrame = null; frame(pose(i)); await idle() }
const vt = d.vt.bindGroup(), b = pg.back, key = pg.front.key, cam0 = pg.front.camera
const slice = (points, slices) => () => { if (!(b.points === points && b.slices === slices && b.done && b.done < slices)) { pg.start(b, cam0, key, points, slices, d.obsNow); b.done = 1 } pg.writePage(b, cam0, d.obsNow, b.done); return time(p => pg.build(p, b, vt)) }
const plain = await pipeline(pg.constructor && SRC.read.replace('let c = fetch(h, k, size);', 'let c = textureSampleLevel(t_seg, s_seg, (h + 0.5) / size, k, 0.0);').replace('fn fetch(', 'fn unused_fetch('), 'main')
const linear = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' }), arr2 = { dimension: '2d-array' }
const plainBg = dev.createBindGroup({ layout: plain.getBindGroupLayout(0), entries: [{ buffer: pg.front.u }, pg.front.seg.createView(arr2), pg.front.dist.createView(arr2), linear, ...pg.shown.map(t => t.createView())].map((resource, binding) => ({ binding, resource })) })
const arms = {
  read: () => time(p => { p.setPipeline(pg.readPipe); p.setBindGroup(0, pg.front.readBg); p.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8)) }),
  read_linear: () => time(p => { p.setPipeline(plain); p.setBindGroup(0, plainBg); p.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8)) }),
  fill: () => time(p => { p.setPipeline(pg.fillPipe); p.setBindGroup(0, d.closureFillBg); p.setBindGroup(1, vt); p.setBindGroup(2, pg.front.fillU); p.dispatchWorkgroups(Math.ceil(w / 16), Math.ceil(h / 2)) }),
  froxel: () => time(p => { p.setPipeline(d.froxelPipe); p.setBindGroup(0, d.froxelBg); p.setBindGroup(1, vt); p.dispatchWorkgroups(Math.ceil(d.froxelTex.width / 8), Math.ceil(d.froxelTex.height / 8), d.froxelTex.depthOrArrayLayers) }),
  whole_1: slice(1, 1), slice_1_64: slice(1, 64), slice_3_64: slice(3, 64), slice_1_24: slice(1, 24), slice_1_12: slice(1, 12),
}
const names = Object.keys(arms), rows = Object.fromEntries(names.map(n => [n, []]))
for (let i = -1; i < 8; i++) for (const n of i & 1 ? names : [...names].reverse()) for (let k = 0; k < 6; k++) { const x = await arms[n](); if (i >= 0) rows[n].push(x) }
const s = Object.fromEntries(names.map(n => { const a = rows[n].sort((x, y) => x - y); return [n, { lo: +a[0].toFixed(2), med: +a[a.length >> 1].toFixed(2), hi: +a.at(-1).toFixed(2) }] }))
log('parts ms', s); return { view: args.view, ms: s, bytes: pg.bytes }
