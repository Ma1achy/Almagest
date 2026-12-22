// Browser side of the closure lifetime test (run.mjs wraps it: args, SRC).
const v = window.__galaxyViewer, r = window.__galaxyRenderer
const o = r.resources ?? r, d = r.dustVolume ?? o.dustVolume
const dev = r.device, q = dev.queue, idle = () => q.onSubmittedWorkDone()
const log = (...a) => console.log('CC', ...a.map(x => typeof x === 'string' ? x : JSON.stringify(x)))
let gpuError; dev.addEventListener('uncapturederror', e => { gpuError ??= e.error.message; log('GPUERR ' + e.error.message.slice(0, 900)) })
const check = () => { if (gpuError) throw Error(gpuError) }
v.setGuiVisible?.(false)
const draw = r.render.bind(r); r.render = () => v.getState().lastTelemetry
const motion = await import('/cc-motion.js'), cam = await import('/cc-cam.js'), scen = await import('/cc-scenarios.js')
const W = 3024, H = 1890, w = W / 2, h = H / 2
const canvas = document.querySelector('#galaxy-canvas'), copy = document.createElement('canvas')
copy.width = W; copy.height = H
const ctx = copy.getContext('2d', { willReadFrequently: true })
const halton = (i, b) => { let f = 1, x = 0; for (let n = i; n > 0; n = Math.floor(n / b)) { f /= b; x += f * (n % b) } return x }

// ------------------------------------------------------------ scene and cameras
const VIEWS = { sun: ['sun', 26], arm: ['arm', 26], disc: ['disc', 26], disc60: ['disc', 60], edge: ['edge', 26], face: ['face', 26], i60: ['i60', 26], triple: ['triple', 26] }
const [sceneId, anchorPose] = VIEWS[args.view]
const def = scen.SCENES.find(s => s.id === sceneId)
v.setPreset(def.preset)
if (def.placements) v.setParams({ placements: motion.placements })
v.setObs({ freezeDetectorNoise: true, autoExposure: false, motionBlurStrength: 0 })
v.setCamera(motion.origin(def.path, v.getState().params))
const st = structuredClone({ params: v.getState().params, obs: v.getState().obs, camera: v.getState().camera })
st.obs.exposureProgram = 'Auto'
Object.assign(st.camera, { width: W, height: H })
const flight = motion.trajectory(def.path, st.camera).map(x => Object.assign(structuredClone(x.pose), { width: W, height: H }))
const A = flight[anchorPose], inside = A.mode === 'fly'
// Straight tracks at the script's peak speed: the scripted paths turn round, so an old anchor would look fresh again.
const step = (() => {
  if (sceneId === 'sun' || sceneId === 'arm') return { pos: [0, .04 / 60, 0] }
  if (sceneId === 'disc') return { pos: flight[anchorPose + 1].flyPos.map((x, i) => x - flight[anchorPose].flyPos[i]) }
  return { az: 10 / 60, zoom: .16 / 60 }
})()
const flyA = inside ? A : cam.toUnifiedPinholeCamera(A)
function poseAt(track, n) {
  if (track === 'rot') { // about the camera's vertical axis, 7.8 px per frame: the WASD script's 0.003 rad at the Sun's lens
    const c = structuredClone(flyA), m = cam.cameraRotationMatrix(flyA), A1 = 7.8 * n / cam.cameraFocalPx(flyA), C = Math.cos(A1), S = Math.sin(A1), R = new Float64Array(9)
    for (let i = 0; i < 3; i++) { R[i] = C * m[i] + S * m[6 + i]; R[3 + i] = m[3 + i]; R[6 + i] = C * m[6 + i] - S * m[i] }
    c.flyQuat = cam.mat3ToQuat(R); return c
  }
  if (track === 'script') { const c = structuredClone(flight[anchorPose + n]); return c }
  const c = structuredClone(A)
  if (step.pos) c.flyPos = A.flyPos.map((x, i) => x + n * step.pos[i])
  else { c.azDeg += n * step.az; c.zoom *= 1 + n * step.zoom; if (c.focalLength_mm) c.focalLength_mm *= 1 + n * step.zoom }
  return c
}
const anchorCam = args.track === 'rot' ? flyA : A
const eyeA = cam.cameraEye(A), D = Math.hypot(...eyeA)
const originA = cam.cameraFrame(anchorCam).origin, normalA = [...cam.cameraRotationMatrix(anchorCam)].slice(6)
const camRow = c => { const m = cam.cameraRotationMatrix(c), f = cam.cameraFrame(c)
  return [m[0], m[1], m[2], d.obsNow[3], m[3], m[4], m[5], d.obsNow[7], m[6], m[7], m[8], cam.cameraFocalPx(c), ...f.origin.map((x, i) => x - originA[i]), f.shift] }

// Cuts: inside, distances in equal ratios (equal parallax spread per segment); outside, planes even across the discs.
const span = args.view === 'triple' ? 2 : 2.8
const radii = Array.from({ length: 15 }, (_, i) => inside ? .008 * (6 / .008) ** (i / 14) : span - 2 * span * i / 14)
const planeAt = inside ? 0 : normalA.reduce((a, x, i) => a + x * originA[i], 0) // plane offsets are from the scene origin
const LIM = inside ? [1e-5, 40] : [-60, 60]

// ------------------------------------------------------------ frames
const frame = pose => draw(st.params, pose, st.obs, false, false, false, undefined, undefined, false, null, true)
const f0 = o.frameCtx; let frozen = false, wantMeter = f0.runAutoExposure
Object.defineProperty(f0, 'runAutoExposure', { configurable: true, get: () => !frozen && wantMeter, set: x => { wantMeter = x } })
const units = d.encodeUnits
const refining = t => !t || t.hierarchy?.spawnsThisFrame > 0 || t.starfield?.budgetExhausted || t.starfield?.fadingIn
// Bring the tree, stars and lens up to date for a pose without paying for its marches.
async function settle(pose, hold = false) { // hold: keep the exposure
  if (!hold) frozen = false; d.encodeUnits = () => {}
  try {
    let calm = 0
    for (let i = 0; i < 200 && calm < 4; i++) {
      d.lastMarch = ''; o.opticalFrame = null
      const t = frame(pose); await idle(); await d.whenBuilt(); check()
      calm = refining(t) || !d.vt.settled || !d.tileReady ? 0 : calm + 1
    }
    if (calm < 4) throw Error('did not settle')
  } finally { d.encodeUnits = units }
  if (d.halfW !== w || d.halfH !== h) throw Error('grid ' + d.halfW)
}
// Draw what the raster's half-resolution planes hold now, and read the canvas.
function shot(pose) {
  o.opticalFrame = null; const e = d.encode
  if (d.pages) { const c = dev.createCommandEncoder(); d.publish(c); q.submit([c.finish()]) }
  d.encode = () => ({ deposited: false, marched: false })
  try { frame(pose) } finally { d.encode = e }
  if (canvas.width !== W || canvas.height !== H) throw Error('canvas ' + canvas.width)
  ctx.drawImage(canvas, 0, 0)
  return ctx.getImageData(0, 0, W, H).data
}
async function grab(pose) { const x = shot(pose); await idle(); check(); return x }
async function meter(pose) { // let exposure settle on the planes as they stand, then hold it
  frozen = false; let last, n = 0
  for (; n < 40; n++) { const x = await grab(pose); let s = 0; for (let i = 1; i < x.length; i += 64) s += x[i]; if (n > 3 && s === last) break; last = s }
  frozen = true; return n
}
async function production(pose, frames, split = true) {
  const k = d.kernelSplit; d.kernelSplit = split; d.lastMarch = ''
  let x
  try { do { o.opticalFrame = null; d.stillFrames = 99; frame(pose); ctx.drawImage(canvas, 0, 0); await idle(); check() } while (d.accFrames < frames) } finally { d.kernelSplit = k }
  return ctx.getImageData(0, 0, W, H).data
}
function compare(a, b, fail, idx) {
  const hist = new Uint32Array(256); let bias = 0
  for (let i = 0, p = 0; i < a.length; i += 4, p++) {
    const x = b[i] - a[i], y = b[i + 1] - a[i + 1], z = b[i + 2] - a[i + 2]
    const e = Math.max(x < 0 ? -x : x, y < 0 ? -y : y, z < 0 ? -z : z)
    hist[e]++; bias += x + y + z
    if (fail && e > 2 && fail[p] === 255) fail[p] = idx
  }
  const N = W * H, pct = f => { let n = 0; return hist.findIndex(c => (n += c) >= N * f) }
  const out = { med: pct(.5), p90: pct(.9), p99: pct(.99), p999: pct(.999), max: pct(1), over2: 1 - (hist[0] + hist[1] + hist[2]) / N, bias: bias / (3 * N) }
  if (fail) { let n = 0; for (let p = 0; p < N; p++) n += fail[p] === 255; out.alive = n / N }
  return out
}
async function png(name, x, box = [0, 0, W, H], gain) {
  const c = document.createElement('canvas'); c.width = box[2]; c.height = box[3]
  const im = new ImageData(new Uint8ClampedArray(x), W, H), g = c.getContext('2d'); g.putImageData(im, -box[0], -box[1])
  await window.ccSave(name + '.png', c.toDataURL().split(',')[1])
}
const diffImage = (a, b, gain) => { const y = new Uint8ClampedArray(a.length); for (let i = 0; i < a.length; i++) y[i] = i % 4 === 3 ? 255 : Math.abs(a[i] - b[i]) * gain; return y }

// ------------------------------------------------------------ GPU sets
async function pipeline(code, entryPoint, layout = 'auto') {
  const module = dev.createShaderModule({ code })
  for (const e of (await module.getCompilationInfo()).messages) if (e.type === 'error') throw Error(e.lineNum + ' ' + e.message + ' :: ' + code.split('\n')[e.lineNum - 1])
  return dev.createComputePipelineAsync({ layout, compute: { module, entryPoint } })
}
const V = GPUShaderStage.COMPUTE
const ub = (n, data) => { const b = dev.createBuffer({ size: n, usage: 72 }); if (data) q.writeBuffer(b, 0, data); return b }
const arr = (format, n, g = 1) => dev.createTexture({ size: [Math.ceil(w / g), Math.ceil(h / g), n], format, usage: 15 })
const newSet = (n = 16, g = 1) => ({ seg: arr('rgba32float', n, g), dist: arr('r32float', n, g), steps: n === 16 ? arr('r32uint', n, g) : null, n, g })
const storeA = (binding, format) => ({ binding, visibility: V, storageTexture: { access: 'write-only', format, viewDimension: '2d-array' } })
const bufE = (binding, type) => ({ binding, visibility: V, buffer: { type } })
const texE = (binding, sampleType, viewDimension) => ({ binding, visibility: V, texture: { sampleType, viewDimension } })
const smp = binding => ({ binding, visibility: V, sampler: { type: 'filtering' } })
const buildL = dev.createBindGroupLayout({ entries: [bufE(0, 'uniform'), bufE(1, 'uniform'), bufE(6, 'read-only-storage'), smp(9), bufE(10, 'read-only-storage'),
  storeA(12, 'r32float'), storeA(13, 'r32uint'), storeA(30, 'rgba32float'), texE(20, 'float', '2d-array'), smp(21), bufE(26, 'uniform'), bufE(31, 'uniform'), texE(32, 'float', '3d')] })
const bandL = dev.createBindGroupLayout({ entries: [bufE(0, 'uniform'), bufE(2, 'uniform')] })
await settle(anchorCam)
const buildP = await pipeline(d.marchCode + '\n' + SRC.build, 'cc_main', dev.createPipelineLayout({ bindGroupLayouts: [buildL, d.vt.layout, bandL] }))
const accB = ub(32, Float32Array.of(0, 0, 0, 1, .03, 1, d.froxel.tile, 0))
const bandB = Array.from({ length: Math.ceil(h / 2) }, (_, i) => ub(16, Uint32Array.of(i * 2, 0, 0, 0))) // one per tile row
const ccB = ub(16 + 64 + 16 + 1024)
const FULL = new Float32Array(16).fill(1e6)
async function build(set, { first = 0, n = 16, filter = .03, flags = 1, cuts = true, range = 0, time = false } = {}) {
  if (n > 64) throw Error('one dispatch holds 64')
  const rows = 2 * Math.max(1, Math.round(h / (16 + 2 * n) / 2)), BANDS = Math.ceil(h / rows)
  const f = new Float32Array(280), u = new Uint32Array(f.buffer)
  f.set([...(inside ? eyeA : normalA), filter]); f.set(cuts ? radii : inside ? FULL.subarray(0, 15) : FULL.map(x => -x).subarray(0, 15), 4); u.set([0, n, flags | (inside ? 0 : 8), range | set.g << 16], 20)
  for (let i = 0; i < n; i++) f.set([halton(first + i + 1, 5), halton(first + i + 1, 2), halton(first + i + 1, 3), 0], 24 + 4 * i)
  q.writeBuffer(ccB, 0, f)
  const view = t => t.createView({ dimension: '2d-array' })
  const bg = dev.createBindGroup({ layout: buildL, entries: [
    [0, { buffer: o.obsBuf }], [1, { buffer: d.clipBuf }], [6, { buffer: d.dustEmit }], [9, d.sampler], [10, { buffer: d.starPeak }],
    [12, view(set.dist)], [13, view(set.steps)], [30, view(set.seg)], [20, d.starMap.createView()], [21, d.mapSampler], [26, { buffer: accB }], [31, { buffer: d.blue }], [32, d.froxelTex.createView()],
  ].map(([binding, resource]) => ({ binding, resource })) })
  const t0 = performance.now()
  for (let b = 0; b < BANDS; b++) {
    const enc = dev.createCommandEncoder(), p = enc.beginComputePass()
    if (!b) { p.setPipeline(d.froxelPipe); p.setBindGroup(0, d.froxelBg); p.setBindGroup(1, d.vt.bindGroup()); p.dispatchWorkgroups(Math.ceil(d.froxelTex.width / 8), Math.ceil(d.froxelTex.height / 8), d.froxelTex.depthOrArrayLayers) }
    p.setPipeline(buildP); p.setBindGroup(0, bg); p.setBindGroup(1, d.vt.bindGroup())
    p.setBindGroup(2, dev.createBindGroup({ layout: bandL, entries: [{ binding: 0, resource: { buffer: bandB[b * rows / 2] } }, { binding: 2, resource: { buffer: ccB } }] }))
    p.dispatchWorkgroups(Math.ceil(w / 16), Math.ceil(Math.min(rows, h - b * rows) / 2)); p.end(); q.submit([enc.finish()]); await idle(); check()
  }
  return performance.now() - t0
}
const composeP = await pipeline(SRC.compose, 'main'), mergeP = await pipeline(SRC.merge, 'main')
const comB = ub(16 * 16), merB = ub(16)
const missB = dev.createBuffer({ size: 80, usage: 140 }), missR = dev.createBuffer({ size: 80, usage: 9 })
async function merge(src, dst, G) {
  q.writeBuffer(merB, 0, Float32Array.of(...d.obsNow.subarray(36, 39), G))
  const e = dev.createCommandEncoder(), p = e.beginComputePass(); p.setPipeline(mergeP)
  p.setBindGroup(0, dev.createBindGroup({ layout: mergeP.getBindGroupLayout(0), entries: [{ buffer: merB }, src.seg.createView(), src.dist.createView(), dst.seg.createView(), dst.dist.createView()].map((resource, binding) => ({ binding, resource })) }))
  p.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8)); p.end(); q.submit([e.finish()]); await idle(); check()
}
const DEPTH = 1, CUBIC = 2, FRESHKNOT = 4, NEAREST = 8
function camUniform(pose) {
  const u = new Float32Array(64); u.set(camRow(pose)); u.set(camRow(anchorCam), 16)
  u.set(inside ? radii : radii.map(x => x - planeAt), 32); u.set([...d.obsNow.subarray(36, 39), d.obsNow[29]], 48)
  u.set([...LIM, inside ? 1 : 0, 1], 56); u.set([...normalA, inside ? 0 : 1], 60); return u
}
async function compose(pose, now, old, { G = 2, mask = 0, flags = DEPTH, tent = false } = {}) {
  const u = camUniform(pose); u[59] = old.g; new Uint32Array(u.buffer).set([G, mask, flags, 0], 52)
  q.writeBuffer(comB, 0, u)
  const out = tent ? d.mean : d.half
  const e = dev.createCommandEncoder(); e.clearBuffer(missB)
  const p = e.beginComputePass(); p.setPipeline(composeP)
  p.setBindGroup(0, dev.createBindGroup({ layout: composeP.getBindGroupLayout(0), entries: [{ buffer: comB }, now.seg.createView(), now.dist.createView(), old.seg.createView({ dimension: '2d-array' }), old.dist.createView({ dimension: '2d-array' }), ...out.map(t => t.createView()), { buffer: missB }].map((resource, binding) => ({ binding, resource })) }))
  p.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8))
  if (tent) { p.setPipeline(d.spatialPipe); p.setBindGroup(0, d.tentBg); p.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8)) }
  p.end(); e.copyBufferToBuffer(missB, 0, missR, 0, 80); q.submit([e.finish()])
  await missR.mapAsync(1); const m = [...new Uint32Array(missR.getMappedRange())].slice(0, 16 / G).map(x => x / (w * h)); missR.unmap(); check()
  return m
}
async function image(pose, now, old, opt) { const miss = await compose(pose, now, old, opt); const x = await grab(pose); return { x, miss } }
async function layerStats(set) { // steps and light by segment
  const pitch = Math.ceil(w * 4 / 256) * 256, b = dev.createBuffer({ size: pitch * h * 16, usage: 9 }), e = dev.createCommandEncoder()
  e.copyTextureToBuffer({ texture: set.steps }, { buffer: b, bytesPerRow: pitch, rowsPerImage: h }, [w, h, 16]); q.submit([e.finish()])
  await b.mapAsync(1); const a = new Uint32Array(b.getMappedRange()), out = []
  for (let j = 0; j < 16; j++) { let s = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) s += a[(j * h + y) * pitch / 4 + x]; out.push(s / (w * h)) }
  b.unmap(); b.destroy(); return out
}
log('ready', args.view, { inside, D, step, radii: radii.map(x => +x.toPrecision(3)), eyeA, focal: cam.cameraFocalPx(A), near: d.obsNow[50], shift: d.obsNow[26] })
