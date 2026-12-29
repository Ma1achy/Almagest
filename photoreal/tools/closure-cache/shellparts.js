// GPU time of the parts of a frame with shell pages: near march (and its kernels), tent, read, entering rays, and each shell marched whole.
const qs = dev.createQuerySet({ type: 'timestamp', count: 2 }), res = dev.createBuffer({ size: 256, usage: 516 }), rb = dev.createBuffer({ size: 256, usage: 9 })
const T = { querySet: qs, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 }
async function time(rec) { const e = dev.createCommandEncoder(), p = e.beginComputePass({ timestampWrites: T }); rec(p); p.end(); e.resolveQuerySet(qs, 0, 2, res, 0); e.copyBufferToBuffer(res, 0, rb, 0, 16); q.submit([e.finish()]); await rb.mapAsync(1); const t = new BigUint64Array(rb.getMappedRange()), x = Number(t[1] - t[0]) / 1e6; rb.unmap(); check(); return x }
Object.assign(d.closure, args.opt ?? {}); d.pages?.destroy(); d.pages = null; d.wantPages = ''; o.opticalFrame = null
await settle(A); await meter(A)
const pg = d.pages; pg.reset(); if (args.soft !== undefined) for (const x of pg.shells) q.writeBuffer(x.acc, 16, Float32Array.of(args.soft)); // the noise's filter as a share of the distance between samples
const run = async f => { const e = dev.createCommandEncoder(); f(e); q.submit([e.finish()]); await idle(); check() }
for (let i = 0; i < 16; i++) await run(e => pg.whole(e, A, d.obsNow, d.closureKey || 'x', d.vt.bindGroup(), 16))
await run(e => pg.draw(e, A, d.obsNow, d.vt.bindGroup()))
const wn = pg.options.walkNear.length > 0, wf = pg.options.walkFill.length > 0 // the near part and the copies may use the fine dust walk, a separate set of pipelines
const kp = { ...d.ksPipes, ...(wn ? d.walkPipes() : {}) }, sBg = d.ksStripeBg(0, h, w), vt = d.vt.bindGroup(), gx = Math.ceil(w / 16), gy = Math.ceil(h / 2), ind = d.ksIndirectBuf
const group = (p, bg) => { p.setBindGroup(0, bg); p.setBindGroup(1, vt); p.setBindGroup(2, sBg) }
// Its queues must be this march's own.
const queues = bg => run(e => { const p = e.beginComputePass(); pg.host.march(p, bg, 0, h, w, wn); p.end() })
const kernel = (bg, n, at) => async () => { await queues(bg); return time(p => { p.setPipeline(kp[n]); group(p, bg); p.dispatchWorkgroupsIndirect(ind, at) }) }
const N = args.n ?? 5, arms = {
  near: () => time(p => pg.host.march(p, pg.nearBg, 0, h, w, wn)),
  near_classify: () => time(p => { p.setPipeline(kp.classify); group(p, pg.nearBg); p.dispatchWorkgroups(Math.ceil(gx / 8), gy) }),
  near_tail: () => time(p => { p.setPipeline(kp.tail); group(p, pg.nearBg); p.dispatchWorkgroups(Math.ceil(gx / 8), Math.ceil(gy / 16)) }),
  near_light: kernel(pg.nearBg, 'light', 0), near_dense1: kernel(pg.nearBg, 'dense1', 16), near_denseN: kernel(pg.nearBg, 'denseN', 32), near_prim: kernel(pg.nearBg, 'prim', 48),
  tent: () => time(p => pg.tent(p)),
  read: () => time(p => { p.setPipeline(pg.readPipe); p.setBindGroup(0, pg.readBg0); p.setBindGroup(1, pg.readBg1); p.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8)) }),
  fill_none: () => time(p => { p.setPipeline(pg.coverPipe); pg.coverBg.forEach((g, i) => p.setBindGroup(i, g)); p.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8)); pg.host.march(p, pg.fillBg, 0, h, w, wn) }),
  // The same march with no way to go: what is left is setting it up.
  ...(args.zero ? { zero0: async () => { const x = pg.shells[0], e = cam.cameraFrame(A).eye, R = pg.shells[1].radius; q.writeBuffer(x.acc, 32, Float32Array.of(...e, -x.radius, ...e, x.radius)); const t = await time(p => pg.host.march(p, x.march, 0, x.h, x.w, wf)); q.writeBuffer(x.acc, 32, Float32Array.of(...e, -x.radius, ...e, R)); return t } } : {}),
  ...Object.fromEntries(pg.shells.map((x, j) => ['shell' + j, () => time(p => pg.host.march(p, x.march, 0, x.h, x.w, wf))])),
}
const names = Object.keys(arms), rows = Object.fromEntries(names.map(n => [n, []]))
for (let i = -1; i < N; i++) { for (const n of names) { const x = await arms[n](); if (i >= 0) rows[n].push(x) } }
const ms = Object.fromEntries(names.map(n => { const a = rows[n].sort((x, y) => x - y); return [n, +a[a.length >> 1].toFixed(1)] }))
log(args.view, 'radii', pg.shells.map(({ radius: x }) => +(x * 2.6 / .55).toFixed(2)), 'kpc; MB', Math.round(pg.bytes / 1e6), 'walk near/fill', wn, wf, 'ms', ms); return { view: args.view, walk: { near: wn, fill: wf }, opt: args.opt, radii: pg.shells.map(x => x.radius), bytes: pg.bytes, ms, rows }
