// What bands of a page's rows cost, by GPU timestamp, beside closure.ts's estimate; and its light.
const pg = d.pages, cam0 = poseAt('move', 0), N = args.bands ?? 40
const qs = dev.createQuerySet({ type: 'timestamp', count: 2 }), res = dev.createBuffer({ size: 256, usage: 516 }), rb = dev.createBuffer({ size: 256, usage: 9 })
pg.frame = () => false; await settle(cam0); await production(cam0, 1)
const p = pg.front, V2 = d.vt.bindGroup(), out = { view: args.view, discs: pg.discs, bands: [] }
const time = async run => { const e = dev.createCommandEncoder(), c = e.beginComputePass({ timestampWrites: { querySet: qs, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 } }); run(c); c.end(); e.resolveQuerySet(qs, 0, 2, res, 0); e.copyBufferToBuffer(res, 0, rb, 0, 16); q.submit([e.finish()]); await rb.mapAsync(1); const x = new BigUint64Array(rb.getMappedRange()), ms = Number(x[1] - x[0]) / 1e6; rb.unmap(); check(); return ms }
pg.start(p, structuredClone(cam0), d.closureKey, 1, 16, d.obsNow)
out.light = []; for (let i = 0; i < 4; i++) out.light.push(await time(c => { c.setPipeline(pg.froxelPipe); c.setBindGroup(0, p.froxelBg); c.setBindGroup(1, V2); dev.queue.writeBuffer(p.acc, 28, new Float32Array(1)); c.dispatchWorkgroups(Math.ceil(p.froxel.width / 8), Math.ceil(p.froxel.height / 8), p.froxel.depthOrArrayLayers) }))
const cost = pg.rowCosts(cam0, 1, 0, p.pairs), write = dev.queue.writeBuffer.bind(dev.queue)
for (let r = 0; r < 3; r++) for (let b = 0; b < N; b++) {
  const a = Math.round(b * p.pairs / N), z = Math.round((b + 1) * p.pairs / N); pg.writePage(p, cam0, d.obsNow, p); write(p.u, 208, Uint32Array.of(a, p.pairs, 1, 1))
  const ms = await time(c => { c.setPipeline(pg.buildPipe); c.setBindGroup(0, p.buildBg); c.setBindGroup(1, V2); c.setBindGroup(2, p.buildU); c.dispatchWorkgroups(Math.ceil(pg.pw / 16), z - a) })
  if (!r) out.bands.push({ a, z, est: cost.slice(a, z).reduce((x, y) => x + y, 0), chord: 0, ms: [] }); out.bands[b].ms.push(ms)
}
pg.reset(); log(args.view, 'light', out.light.map(x => +x.toFixed(1)), 'bands', out.bands.map(b => [+Math.min(...b.ms).toFixed(1), +b.est.toFixed(0)])); return out
