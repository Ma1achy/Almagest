// Depth-resolved marches of real frames: 16 segments per ray, light and column of each, and its steps.
// One jitter phase as a moving frame draws it, and the reference: 16 phases at 1/16 of the step.
// args: view, survey, crop [x, y, w, h], from, n, radii (kpc), fine (step fraction), phases.
const V = GPUShaderStage.COMPUTE, K = 16, V0 = args.view
const bufE = (binding, type) => ({ binding, visibility: V, buffer: { type } }), texE = (binding, sampleType, viewDimension) => ({ binding, visibility: V, texture: { sampleType, viewDimension } })
const smp = binding => ({ binding, visibility: V, sampler: { type: 'filtering' } }), stoE = (binding, format) => ({ binding, visibility: V, storageTexture: { access: 'write-only', format, viewDimension: '2d-array' } })
const buildL = dev.createBindGroupLayout({ entries: [bufE(0, 'uniform'), bufE(1, 'uniform'), bufE(6, 'read-only-storage'), smp(9), bufE(10, 'read-only-storage'),
  stoE(12, 'r32float'), stoE(13, 'r32uint'), stoE(30, 'rgba32float'), texE(20, 'float', '2d-array'), smp(21), bufE(26, 'uniform'), bufE(31, 'uniform'), texE(32, 'float', '3d')] })
const bandL = dev.createBindGroupLayout({ entries: [bufE(0, 'uniform'), bufE(2, 'uniform')] })
const ub = (n, data) => { const b = dev.createBuffer({ size: n, usage: 72 }); if (data) q.writeBuffer(b, 0, data); return b }
const box = args.crop ?? [0, 0, w, h], arr = f => dev.createTexture({ size: [box[2], box[3], K], format: f, usage: 15 }), set = { seg: arr('rgba32float'), dist: arr('r32float'), steps: arr('r32uint') }
await settle(poseAt(0)); await single(poseAt(0)); const out = { view: V0, inside, meter: await meter(poseAt(0)), camera: [], times: [], crop: box, phases: args.phases ?? 16, fine: args.fine ?? 1 / 16 }
await production(poseAt(0), 1); const c0 = cam.cameraEye(A), m0 = [...cam.cameraRotationMatrix(A)].slice(6)
const module = dev.createShaderModule({ code: d.marchCode.replace('const DV_MAX_STEPS: u32 = 1024u;', 'const DV_MAX_STEPS: u32 = 131072u;') + '\n' + SEG })
for (const e of (await module.getCompilationInfo()).messages) if (e.type === 'error') throw Error(e.lineNum + ' ' + e.message)
const pipe = await dev.createComputePipelineAsync({ layout: dev.createPipelineLayout({ bindGroupLayouts: [buildL, d.vt.layout, bandL] }), compute: { module, entryPoint: 'cc_main' } })
const KPC = 4.727272727272727, span = V0 === 'triple' ? 2 : 2.8
const radii = inside ? (args.radii ?? [.25, .5, .75, 1, 1.3, 1.7, 2.2, 2.9, 3.7, 4.8, 6.2, 8, 10.5, 14, 20]).map(x => x / KPC) : Array.from({ length: 15 }, (_, i) => span - 2 * span * i / 14)
out.radii = radii
const accB = ub(32), ccB = ub(16 + 64 + 16 + 1024), bandB = []
async function segments(pose, n, filter, mean, scale) {
  const c = inside ? cam.cameraEye(pose) : [...cam.cameraRotationMatrix(pose)].slice(6), [x0, y0, ww, hh] = box
  const rows = 2 * Math.max(1, Math.round(h * w / ww / (16 + 2 * n / scale) / 2)), BANDS = Math.ceil(hh / rows), f = new Float32Array(280), u = new Uint32Array(f.buffer)
  f.set([...c, filter]); f.set(radii, 4); u.set([0, n, (mean ? 1 : 0) | (inside ? 0 : 8), 0], 20)
  for (let i = 0; i < n; i++) f.set([...jitter(i), 0], 24 + 4 * i)
  q.writeBuffer(ccB, 0, f); q.writeBuffer(accB, 0, Float32Array.of(0, 0, 0, 1, filter, scale, d.froxel.tile, 0))
  const view = t => t.createView({ dimension: '2d-array' })
  const bg = dev.createBindGroup({ layout: buildL, entries: [[0, { buffer: o.obsBuf }], [1, { buffer: d.clipBuf }], [6, { buffer: d.dustEmit }], [9, d.sampler], [10, { buffer: d.starPeak }], [12, view(set.dist)], [13, view(set.steps)], [30, view(set.seg)],
    [20, d.starMap.createView()], [21, d.mapSampler], [26, { buffer: accB }], [31, { buffer: d.blue }], [32, d.froxelTex.createView()]].map(([binding, resource]) => ({ binding, resource })) })
  const t0 = performance.now()
  for (let b = 0; b < BANDS; b++) {
    const enc = dev.createCommandEncoder(), p = enc.beginComputePass()
    if (!b) { p.setPipeline(d.froxelPipe); p.setBindGroup(0, d.froxelBg); p.setBindGroup(1, d.vt.bindGroup()); p.dispatchWorkgroups(Math.ceil(d.froxelTex.width / 8), Math.ceil(d.froxelTex.height / 8), d.froxelTex.depthOrArrayLayers) }
    bandB[b] ??= ub(16); q.writeBuffer(bandB[b], 0, Uint32Array.of(b * rows, x0, y0, 0))
    p.setPipeline(pipe); p.setBindGroup(0, bg); p.setBindGroup(1, d.vt.bindGroup())
    p.setBindGroup(2, dev.createBindGroup({ layout: bandL, entries: [{ binding: 0, resource: { buffer: bandB[b] } }, { binding: 2, resource: { buffer: ccB } }] }))
    p.dispatchWorkgroups(Math.ceil(ww / 16), Math.ceil(Math.min(rows, hh - b * rows) / 2)); p.end(); q.submit([enc.finish()]); await idle(); check()
  }
  return Math.round(performance.now() - t0)
}
async function save(name, tex, ch) { // layer by layer: a whole set at once has crashed the page
  const [, , ww, hh] = box, bpr = Math.ceil(ww * ch * 4 / 256) * 256, b = dev.createBuffer({ size: bpr * hh, usage: 9 }), one = new Float32Array(ww * hh * ch)
  for (let j = 0; j < K; j++) {
    const e = dev.createCommandEncoder(); e.copyTextureToBuffer({ texture: tex, origin: [0, 0, j] }, { buffer: b, bytesPerRow: bpr }, [ww, hh, 1]); q.submit([e.finish()])
    await b.mapAsync(1); const m = b.getMappedRange(), a = ch === 1 ? new Uint32Array(m) : new Float32Array(m)
    for (let y = 0; y < hh; y++) one.set(a.subarray(y * bpr / 4, y * bpr / 4 + ww * ch), y * ww * ch)
    b.unmap(); await post(name + (j ? '?append' : ''), one)
  }
  b.destroy(); check()
}
const id = [V0, args.survey, args.tag].filter(Boolean).join('_')
for (let k = args.from ?? 0; k < (args.from ?? 0) + (args.n ?? 1); k++) {
  const p = poseAt(k); if (k) { await settle(p, true); await production(p, 1) }
  const m = cam.cameraRotationMatrix(p), f = cam.cameraFrame(p)
  out.camera[k] = { eye: cam.cameraEye(p), m: [...m], focal: cam.cameraFocalPx(p), cx: d.obsNow[3], cy: d.obsNow[7], origin: f.origin, shift: f.shift, near: d.obsNow[50], kext: [...d.obsNow.subarray(36, 40)], area: d.obsNow[29] }
  await post(`${id}-${k}-one.rgba`, await grab(p))
  const t = [await segments(p, 1, .12, false, 1)]; await save(`${id}-${k}-seg1.f32`, set.seg, 4); await save(`${id}-${k}-steps.f32`, set.steps, 1)
  for (const x of [2, 4]) { t.push(await segments(p, 1, .12, false, 1 / x)); await save(`${id}-${k}-step${x}.f32`, set.seg, 4) } // one phase, shorter steps
  t.push(await segments(p, out.phases, .12, true, out.fine)); await save(`${id}-${k}-exact.f32`, set.seg, 4)
  out.times.push(t); log(id, 'segments', k, t); await post(`segs-${id}.json`, JSON.stringify(out))
}
return out
