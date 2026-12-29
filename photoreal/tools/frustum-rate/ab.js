// One branch of a comparison of exp/inside-shells builds: whole marches, and the part nearer than each distance (args.near, kpc). args: view, tag, reps, save.
const pose = poseAt(0), KPC = .55 / 2.6, eye = cam.cameraFrame(pose).eye
const qs = dev.createQuerySet({ type: 'timestamp', count: 2 }), qb = dev.createBuffer({ size: 16, usage: 0x200 | 4 }), qr = dev.createBuffer({ size: 16, usage: 9 })
await settle(pose); await settle(pose)
async function march(R) {
  setAcc(0, jitter(0), 1, .12, 1); q.writeBuffer(d.accBufs[0], 32, Float32Array.of(...eye, R * KPC)); d.froxelDirty = true; d.ensureBands(1); d.timedFrame = d.lastFrame = 0
  const e = dev.createCommandEncoder(); units.call(d, e, [[0, 0]], { querySet: qs, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 }); d.publish(e)
  e.resolveQuerySet(qs, 0, 2, qb, 0); e.copyBufferToBuffer(qb, 0, qr, 0, 16); q.submit([e.finish()])
  await qr.mapAsync(1); const t = new BigUint64Array(qr.getMappedRange().slice(0)); qr.unmap(); check(); return Number(t[1] - t[0]) / 1e6
}
const arms = { whole: 0, ...Object.fromEntries((args.near ?? [.1, 1]).map(R => ['near' + R, R])) }, L = Object.entries(arms), ms = {}
await march(0); await meter(pose); await settle(pose, true)
for (const [, R] of L) await march(R)
for (let i = 0; i < (args.reps ?? 8); i++) for (const [n, R] of i % 2 ? [...L].reverse() : L) (ms[n] ??= []).push(await march(R))
for (const n in ms) { const x = [...ms[n]].sort((a, b) => a - b); log(args.view, args.tag, n, 'median ms', x[x.length >> 1].toFixed(2), 'min', x[0].toFixed(2)) }
if (args.save) for (const [n, R] of L) { await march(R); const id = `ab-${args.view}-${args.tag}-${n}`; await post(id + '.f32', await plane(d.half[2])); await post(id + '.rgba', await grab(pose)) }
return { ms }
