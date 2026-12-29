// March time by distance (exclusive lock): the production kernels on the whole ray, on the part within R of the eye, and on the rest.
// The far part starts with nothing in front, as a stored shell must, so near + far is more than the whole.
const KPC = 0.55 / 2.6 // scene units: thinDisc.scaleLengthKpc over SCENE_RD (physics/units.ts); logged against the scene below
const qs = dev.createQuerySet({ type: 'timestamp', count: 2 }), res = dev.createBuffer({ size: 256, usage: 516 }), rb = dev.createBuffer({ size: 256, usage: 9 })
const T = { querySet: qs, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 }
async function gpu(rec) { const e = dev.createCommandEncoder(); rec(e); e.resolveQuerySet(qs, 0, 2, res, 0); e.copyBufferToBuffer(res, 0, rb, 0, 16); q.submit([e.finish()]); await rb.mapAsync(1); const t = new BigUint64Array(rb.getMappedRange()), x = Number(t[1] - t[0]) / 1e6; rb.unmap(); check(); return x }
const pose = args.pose === undefined ? A : poseAt('move', args.pose)
await settle(pose); await meter(pose)
const eye = cam.cameraFrame(pose).eye
d.ensureBands(1)
const range = w => q.writeBuffer(d.accBufs[0], 32, Float32Array.of(eye[0], eye[1], eye[2], w))
const march = (w, split = true) => async () => { range(w); d.froxelDirty = false; d.kernelSplit = split; const x = await gpu(e => units.call(d, e, [[0, 0]], T)); d.kernelSplit = true; range(0); return x }
const Rs = args.R ?? [.1, .3, 1, 3]
const froxel = () => gpu(e => { const p = e.beginComputePass({ timestampWrites: T }); p.setPipeline(d.froxelPipe); p.setBindGroup(0, d.froxelBg); p.setBindGroup(1, d.vt.bindGroup()); p.dispatchWorkgroups(Math.ceil(d.froxelTex.width / 8), Math.ceil(d.froxelTex.height / 8), d.froxelTex.depthOrArrayLayers); p.end() })
const tent = () => gpu(e => { const p = e.beginComputePass({ timestampWrites: T }); p.setPipeline(d.spatialPipe); p.setBindGroup(0, d.tentBg); p.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8)); p.end() })
const armsT = { froxel, tent, whole: march(0), mono: march(0, false), ...Object.fromEntries(Rs.flatMap(R => [['near' + R, march(R * KPC)], ['far' + R, march(-R * KPC)]])) }
const names = Object.keys(armsT), rows = Object.fromEntries(names.map(n => [n, []])), N = args.n ?? 6
await froxel()
for (let i = -1; i < N; i++) for (const n of i & 1 ? names : [...names].reverse()) { const x = await armsT[n](); if (i >= 0) rows[n].push(x) }
const ms = Object.fromEntries(names.map(n => { const a = [...rows[n]].sort((x, y) => x - y); return [n, { lo: +a[0].toFixed(1), med: +((a[(N - 1) >> 1] + a[N >> 1]) / 2).toFixed(1), hi: +a.at(-1).toFixed(1) }] }))
log(args.view, 'ms', Object.fromEntries(Object.entries(ms).map(([k, x]) => [k, x.med])))
// Light carried over: near + transmittance x far against the whole ray, block means of the emission plane, per band.
const pitch = Math.ceil(w * 16 / 256) * 256
async function plane(t) { const b = dev.createBuffer({ size: pitch * h, usage: 9 }), e = dev.createCommandEncoder(); e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: pitch }, [w, h]); q.submit([e.finish()]); await b.mapAsync(1); const a = new Float32Array(b.getMappedRange()), o2 = new Float32Array(w * h * 4); for (let y = 0; y < h; y++) o2.set(a.subarray(y * pitch / 4, y * pitch / 4 + 4 * w), y * w * 4); b.unmap(); b.destroy(); return o2 }
const k = [...d.obsNow.subarray(36, 39)], flux = {}
async function mean(w0, n) { const s = new Float32Array(w * h * 4); for (let j = 0; j < n; j++) { q.writeBuffer(d.accBufs[0], 0, Float32Array.of(halton(j + 1, 5), halton(j + 1, 2), halton(j + 1, 3), 1, .12)); await march(w0)(); const x = await plane(d.mean[2]); for (let i = 0; i < x.length; i += 4) { s[i] += Math.exp(-(k[0] + k[1] + k[2]) / 3 * x[i]) / n; for (let c = 1; c < 4; c++) s[i + c] += x[i + c] / n } } return s }
const block = (a, b, B) => { const X = Math.floor(w / B), Y = Math.floor(h / B), out = []; for (let v = 0; v < Y; v++) for (let u = 0; u < X; u++) { let s = 0, t = 0; for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) for (let c = 1; c < 4; c++) { const i = 4 * ((v * B + y) * w + u * B + x) + c; s += a[i]; t += b[i] } out.push(s / Math.max(t, 1e-30) - 1) } const z = out.map(Math.abs).sort((p, q) => p - q); return { med: +(100 * z[z.length >> 1]).toFixed(2), p99: +(100 * z[Math.floor(z.length * .99)]).toFixed(2), bias: +(100 * out.reduce((p, q) => p + q, 0) / out.length).toFixed(2) } }
if (args.flux) {
  const n = args.flux, whole = await mean(0, n), sum = a => { let s = 0; for (let i = 0; i < a.length; i += 4) s += a[i + 1] + a[i + 2] + a[i + 3]; return s }
  for (const R of Rs) {
    // One sample at a time: mean of a product, not a product of means.
    const c = new Float32Array(w * h * 4); let near = 0
    for (let j = 0; j < n; j++) { q.writeBuffer(d.accBufs[0], 0, Float32Array.of(halton(j + 1, 5), halton(j + 1, 2), halton(j + 1, 3), 1, .12)); await march(R * KPC)(); const a = await plane(d.mean[2]); await march(-R * KPC)(); const b = await plane(d.mean[2]); near += sum(a) / n
      for (let i = 0; i < c.length; i += 4) for (let m = 0; m < 3; m++) c[i + 1 + m] += (a[i + 1 + m] + Math.exp(-k[m] * a[i]) * b[i + 1 + m]) / n }
    flux[R] = { nearShare: +(near / sum(whole)).toFixed(3), ...Object.fromEntries([4, 16, 64].map(B => ['px' + 2 * B, block(c, whole, B)])) }
  }
  log(args.view, 'flux % near+T*far against whole', flux)
}
return { view: args.view, pose: args.pose ?? 'anchor', eye, kpcPerUnit: 1 / KPC, bands: k, ms, rows, flux }
