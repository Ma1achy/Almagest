// Browser side of the closure lifetime test (run.mjs wraps it: args, SRC).
const v = window.__galaxyViewer, r = window.__galaxyRenderer
const o = r.resources ?? r, d = r.dustVolume ?? o.dustVolume
const dev = r.device, q = dev.queue, idle = () => q.onSubmittedWorkDone()
const log = (...a) => console.log('CC', ...a.map(x => typeof x === 'string' ? x : JSON.stringify(x)))
let gpuError; dev.addEventListener('uncapturederror', e => { gpuError ??= e.error.message; log('GPUERR ' + e.error.message.slice(0, 900)) })
const appError = () => { const seen = new Set(), look = (x, n) => { if (!x || typeof x !== 'object' || seen.has(x) || n > 3) return; seen.add(x); if (typeof x.lastLoss === 'string' && x.lastLoss) return x.lastLoss; for (const k of Object.keys(x)) { let y; try { y = look(x[k], n + 1) } catch { } if (y) return y } }; return look(r, 0) ?? look(v, 0) }
dev.lost.then(i => { gpuError ??= 'device lost: ' + i.message; log('LOST ' + i.reason + ' ' + i.message, 'app: ' + appError()) })
const check = () => { if (gpuError) throw Error(gpuError) }
// Every submit's time from hand-over to done, with what the test was doing: a lost GPU process names its last ones.
let phase = 'start'; const slow = [], open = new Map(), submit = q.submit.bind(q); let serial = 0
q.submit = x => { const id = serial++, t = performance.now(), at = phase; submit(x); open.set(id, [at, t]); q.onSubmittedWorkDone().then(() => { const ms = performance.now() - t; open.delete(id); if (ms > 700) { slow.push([at, Math.round(ms)]); log('slow submit', at, Math.round(ms), 'ms, open', open.size) } }, () => {}) }
dev.lost.then(() => log('open at loss', [...open.values()].slice(0, 12).map(([at, t]) => [at, Math.round(performance.now() - t)])))
v.setGuiVisible?.(false)
const draw = r.render.bind(r); r.render = () => v.getState().lastTelemetry
const motion = await import('/cc-motion.js'), cam = await import('/cc-cam.js'), scen = await import('/cc-scenarios.js')
const W = args.size?.[0] ?? 3024, H = args.size?.[1] ?? 1890, w = W / 2, h = H / 2
const canvas = document.querySelector('#galaxy-canvas'), copy = document.createElement('canvas')
copy.width = W; copy.height = H
const ctx = copy.getContext('2d', { willReadFrequently: true })
const halton = (i, b) => { let f = 1, x = 0; for (let n = i; n > 0; n = Math.floor(n / b)) { f /= b; x += f * (n % b) } return x }

// ------------------------------------------------------------ scene and cameras
const VIEWS = { close: ['close', 26], sun: ['sun', 26], arm: ['arm', 26], disc: ['disc', 26], disc60: ['disc', 60], edge: ['edge', 26], face: ['face', 26], i60: ['i60', 26], triple: ['triple', 26], antennae: ['antennae', 26], minor: ['minor', 26] }
const [sceneId, anchorPose] = VIEWS[args.view]
const def = scen.SCENES.find(s => s.id === sceneId)
v.setPreset(def.preset)
if (args.survey) v.setSurveyPreset(args.survey)
if (def.placements) v.setParams({ placements: motion.placements })
v.setObs({ freezeDetectorNoise: true, autoExposure: false, motionBlurStrength: 0 })
v.setCamera(motion.origin(def.path, v.getState().params))
const st = structuredClone({ params: v.getState().params, obs: v.getState().obs, camera: v.getState().camera })
st.obs.exposureProgram = 'Auto'
Object.assign(st.camera, { width: W, height: H })
const flight = motion.trajectory(def.path, st.camera).map(x => Object.assign(structuredClone(x.pose), { width: W, height: H }))
const A = flight[anchorPose], inside = A.mode === 'fly'
if (args.focal) for (const c of flight) c.fovYDeg = 360 / Math.PI * Math.atan(H / 2 / args.focal) // a small canvas as a cut-out of the whole picture, at its scale
if (args.nearPc) for (const c of flight) c.nearClip = args.nearPc / 4727.27 // the near plane, in pc
// Straight tracks at the script's peak speed: the scripted paths turn round, so an old anchor would look fresh again.
const step = (() => {
  if (args.ahead && inside) { const m = cam.cameraRotationMatrix(A); return { pos: [6, 7, 8].map(i => -m[i] * .04 / 60) } } // the way the camera looks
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
  if (track === 'in') { // straight at the middle of the scene with an ordinary lens: pages stop where the camera frame starts to shift, 12 units out
    const c = structuredClone(flyA), m = cam.cameraRotationMatrix(flyA), t = (args.from ?? 14) - (args.rate ?? .04) * n
    c.flyPos = [0, 1, 2].map(i => m[6 + i] * t); c.fovYDeg = args.fov ?? 20; delete c.focalLength_mm; delete c.sensorShortMm; c.nearClip = .01
    return c
  }
  if (track === 'script') { const c = structuredClone(flight[anchorPose + n]); return c }
  const c = structuredClone(A)
  if (step.pos) c.flyPos = A.flyPos.map((x, i) => x + n * step.pos[i])
  else if (args.only) { const m = Math.max(0, n - (args.at ?? 0)), b = Math.min(n, args.at ?? 0), za = b + (args.only === 'az' ? 0 : m); c.azDeg += (b + (args.only === 'az' ? m : 0)) * step.az; c.zoom *= 1 + za * step.zoom; if (c.focalLength_mm) c.focalLength_mm *= 1 + za * step.zoom } // past `at`, only the turn or only the zoom
  else { c.azDeg += n * step.az; c.zoom *= 1 + n * step.zoom; if (c.focalLength_mm) c.focalLength_mm *= 1 + n * step.zoom }
  return c
}
const anchorCam = args.track === 'rot' ? flyA : args.track === 'in' ? poseAt('in', 0) : A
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
// tools/gpu-safe: the march in stripes that keep a submission short, each frame drawn before the next. heavy: how much dearer a row is made (finer steps).
const pace = globalThis.paced?.on ? globalThis.paced : null; let heavy = 1
if (pace) { // cut when sent (paced.march): the page tables are those of now
  const whole = d.ksMarch, keys = new WeakMap(), keyOf = (bg, kind) => { let k = keys.get(bg); if (!k) keys.set(bg, k = {}); return k[kind] ??= {} }
  d.ksMarch = (p, bg, y0, rows, width, pipes) => { const vt = d.vt.bindGroup(), kind = pipes && Object.keys(pipes).length ? 'walk' : 'plain'
    pace.march(p, keyOf(bg, kind), heavy, y0, rows, (pass, y, n) => { const own = Object.hasOwn(d.vt, 'bindGroup') ? d.vt.bindGroup : null; d.vt.bindGroup = () => vt
      try { whole.call(d, pass, bg, y, n, width, pipes) } finally { if (own) d.vt.bindGroup = own; else delete d.vt.bindGroup } }) }
}
/** The canvas as drawn now, also put on `copy`. */
async function look() { if (pace) ctx.putImageData(new ImageData(await pace.pixels(canvas), W, H), 0, 0); else ctx.drawImage(canvas, 0, 0); return ctx.getImageData(0, 0, W, H).data }
/** Rays since the last call that met a cap in the march and so ended early. */
async function cutShort() { await idle(); const { walkCut, stepCut } = await d.vt.readStats(), n = walkCut + stepCut; d.vt.resetStats(); return n }
const units = d.encodeUnits
// settle() marches nothing, so the clock thinks a march is free and puts 15 in one submit: at the Sun that is seconds long and the GPU process is killed.
d.clock.marchMs = () => 1000
const refining = t => !t || t.hierarchy?.spawnsThisFrame > 0 || t.starfield?.budgetExhausted || t.starfield?.fadingIn
// Frames whose marches are left out must not teach the submit clock that a march is free: it would put a
// whole still, seconds of work, in one submit, and macOS then ends the GPU process.
async function unmarched(run) {
  const c = d.clock, keep = [c.msPerPixel, [...c.exact], c.probe]
  d.encodeUnits = () => {}
  try { return await run() } finally { await idle().catch(() => {}); await new Promise(f => setTimeout(f)); d.encodeUnits = units; [c.msPerPixel, c.exact, c.probe] = keep }
}
// Bring the tree, stars and lens up to date for a pose without paying for its marches.
async function settle(pose, hold = false) { // hold: keep the exposure
  phase = 'settle'
  if (!hold) frozen = false
  await unmarched(async () => {
    let calm = 0
    for (let i = 0; i < 200 && calm < 4; i++) {
      d.lastMarch = ''; o.opticalFrame = null
      const t = frame(pose); await idle(); await d.whenBuilt(); check()
      calm = refining(t) || !d.vt.settled || !d.tileReady ? 0 : calm + 1
    }
    if (calm < 4) throw Error('did not settle')
  })
  if (d.halfW !== w || d.halfH !== h) throw Error('grid ' + d.halfW)
}
// Draw what the raster's half-resolution planes hold now, and read the canvas.
async function shot(pose) {
  o.opticalFrame = null; const e = d.encode
  if (d.pages) { const c = dev.createCommandEncoder(); d.publish(c); q.submit([c.finish()]) }
  d.encode = () => ({ deposited: false, marched: false })
  try { frame(pose) } finally { d.encode = e }
  if (canvas.width !== W || canvas.height !== H) throw Error('canvas ' + canvas.width)
  return look()
}
async function grab(pose) { const x = await shot(pose); await idle(); check(); return x }
// The still image at a pose: today's 16-point mean. Needs no textures of its own, unlike a 64-point set.
async function still(pose) { const f = d.pages?.frame; if (d.pages) d.pages.frame = () => false; try { await settle(pose, true); return await production(pose, 16) } finally { if (d.pages) d.pages.frame = f } }
// Mean of n points with the moving frame's own field filter: what is left is what the pages lose.
async function fine(p, n, step = 1, filter = .12) { // step: length of a march step against today's
  const f = d.pages.frame; d.pages.frame = () => false
  try {
    await settle(p, true); heavy = 1 / step; d.lastMarch = ''; d.stillFrames = 0; frame(p); await cutShort(); const B = step < 1 ? Math.floor(h / 4) : 4; d.ensureBands(B); d.lastFrame = -1
    const set = (j, i) => q.writeBuffer(d.accBufs[j], 0, Float32Array.of(halton(i + 1, 5), halton(i + 1, 2), halton(i + 1, 3), 1 / (i + 1), filter, step))
    for (let i = 0; i < n; i++) { const j = Math.min(i, 2); set(j, i); for (let b = 0; b < B; b++) { const e = dev.createCommandEncoder(); units.call(d, e, [[j, b]]); q.submit([e.finish()]); await idle(); check() } }
    for (let j = 0; j < 3; j++) q.writeBuffer(d.accBufs[j], 0, Float32Array.of(halton(j + 1, 5), halton(j + 1, 2), halton(j + 1, 3), 1 / (j + 1), j ? .03 : .12, 1))
    const cut = await cutShort(); log('reference: rays cut short', cut, 'of', w * h * n); if (cut) throw Error('no reference: ' + cut + ' rays were cut short')
    return await grab(p)
  } finally { heavy = 1; d.pages.frame = f; d.lastMarch = '' }
}
async function meter(pose) { // let exposure settle on the planes as they stand, then hold it
  frozen = false; let last, n = 0
  for (; n < 40; n++) { const x = await grab(pose); let s = 0; for (let i = 1; i < x.length; i += 64) s += x[i]; if (n > 3 && s === last) break; last = s }
  frozen = true; return n
}
async function production(pose, frames, split = true) {
  const k = d.kernelSplit; d.kernelSplit = split; d.lastMarch = ''; phase = 'march ' + frames + (split ? '' : ' whole')
  let x
  try { do { o.opticalFrame = null; d.stillFrames = 99; frame(pose); await look(); await idle(); check() } while (d.accFrames < frames) } finally { d.kernelSplit = k }
  return ctx.getImageData(0, 0, W, H).data
}
// The finest detail the half-size planes can hold: luminance in 2 x 2 native px less its 3 x 3 tent, above, at and below the horizon.
// right: correlation, so detail out of place counts against it. kept: how much of the reference's is there, in its place (noise does not count); energy: rms against it (noise does). Stars, the same in both, are left out.
function detail(ref, xs) {
  const X = W >> 1, Y = H >> 1, high = x => { const l = new Float32Array(X * Y), f = new Float32Array(X * Y)
    for (let y = 0; y < Y; y++) for (let i = 0; i < X; i++) { const k = 4 * (2 * y * W + 2 * i), m = k + 4 * W; let s = 0; for (let c = 0; c < 3; c++) s += x[k + c] + x[k + 4 + c] + x[m + c] + x[m + 4 + c]; l[y * X + i] = s / 12 }
    for (let y = 1; y < Y - 1; y++) for (let i = 1; i < X - 1; i++) { const k = y * X + i; f[k] = .75 * l[k] - (l[k - 1] + l[k + 1] + l[k - X] + l[k + X]) / 8 - (l[k - X - 1] + l[k - X + 1] + l[k + X - 1] + l[k + X + 1]) / 16 }
    return f }
  const r = high(ref), names = ['above', 'horizon', 'below'], cut = [0, .44, .56, 1].map(q => Math.round(q * Y)), LIMIT = 1.5
  return Object.fromEntries(Object.entries(xs).map(([n, x]) => { const f = high(x); return [n, Object.fromEntries(names.map((m, j) => { let ab = 0, aa = 0, bb = 0; for (let k = cut[j] * X; k < cut[j + 1] * X; k++) { if (Math.abs(r[k]) > LIMIT || Math.abs(f[k]) > LIMIT) continue; ab += r[k] * f[k]; aa += f[k] * f[k]; bb += r[k] * r[k] } return [m, { right: +(ab / Math.sqrt(aa * bb)).toFixed(2), kept: +(ab / bb).toFixed(2), energy: +Math.sqrt(aa / bb).toFixed(2) }] }))] }))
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
// Displacement of image b against a in pixels, by region: least squares of the smoothed difference on a's gradient.
// r: blur; fine: subtract a blur of 2 * r + 7 texels first, which leaves lanes and clumps.
function shiftFit(a, b, nx = 6, ny = 4, r = 2, fine = false) {
  const N = W * H, A = new Float32Array(N), D = new Float32Array(N), t = new Float32Array(N)
  let s2 = 0, lo2 = 0
  for (let p = 0, i = 0; p < N; p++, i += 4) { A[p] = .2126 * a[i] + .7152 * a[i + 1] + .0722 * a[i + 2]; D[p] = .2126 * b[i] + .7152 * b[i + 1] + .0722 * b[i + 2] - A[p]; s2 += D[p] * D[p] }
  const blur = (x, r) => { const n = 2 * r + 1
    for (let y = 0; y < H; y++) { let s = 0; for (let k = 0; k < n; k++) s += x[y * W + k]; for (let i = r; i < W - r; i++) { t[y * W + i] = s / n; s += (x[y * W + i + r + 1] ?? 0) - x[y * W + i - r] } }
    for (let i = r; i < W - r; i++) { let s = 0; for (let k = 0; k < n; k++) s += t[k * W + i]; for (let y = r; y < H - r; y++) { x[y * W + i] = s / n; s += (t[(y + r + 1) * W + i] ?? 0) - t[(y - r) * W + i] } }
  }
  if (fine) for (const x of [A, D]) { const y = x.slice(); blur(y, r + 6); blur(y, r + 6); for (let p = 0; p < N; p++) x[p] -= y[p] }
  blur(A, r); blur(D, r); const S = Array.from({ length: nx * ny + 1 }, () => new Float64Array(5)), m = fine ? 40 : r + 2
  for (let y = m; y < H - m; y++) for (let x = m; x < W - m; x++) {
    const p = y * W + x, gx = .5 * (A[p + 1] - A[p - 1]), gy = .5 * (A[p + W] - A[p - W]), e = D[p]; lo2 += e * e
    if (gx * gx + gy * gy > 100) continue // point stars and the frame's edge
    for (const q of [S[nx * ny], S[Math.floor(y * ny / H) * nx + Math.floor(x * nx / W)]]) { q[0] += gx * gx; q[1] += gx * gy; q[2] += gy * gy; q[3] -= gx * e; q[4] -= gy * e }
  }
  const solve = q => { const g = q[0] * q[2] - q[1] * q[1]; return g > 1e-3 * (q[0] + q[2]) ** 2 && q[0] + q[2] > 2e3 ? [(q[2] * q[3] - q[1] * q[4]) / g, (q[0] * q[4] - q[1] * q[3]) / g].map(x => +x.toFixed(2)) : null }
  const regions = S.slice(0, nx * ny).map(solve), len = regions.filter(Boolean).map(x => Math.hypot(...x))
  return { all: solve(S[nx * ny]), worst: len.length ? +Math.max(...len).toFixed(2) : 0, rms: +Math.sqrt(s2 / N).toFixed(3), low: +Math.sqrt(lo2 / N).toFixed(3), regions }
}
// Lanes and clumps, then smooth light: [shift, worst region, rms]
const shifts = (a, b) => { const f = shiftFit(a, b, 6, 4, 1, true), s = shiftFit(a, b, 6, 4, 12); return { fine: [f.all, f.worst, f.low], smooth: [s.all, s.worst, s.low], fineRegions: f.regions } }
// Soft patches: the error's mean over 24 px cells; the worst, and the % of cells over 1 level.
const low = (a, b) => { const s = 24, nx = W / s, ny = Math.floor(H / s), g = new Float64Array(nx * ny * 3); let worst = [0, 0, 0], big = 0, m = 0
  for (let y = 0; y < ny * s; y++) for (let x = 0; x < W; x++) for (let c = 0, i = 4 * (y * W + x), k = 3 * (Math.floor(y / s) * nx + Math.floor(x / s)); c < 3; c++) g[k + c] += Math.max(-12, Math.min(12, b[i + c] - a[i + c])) / s / s
  let where; for (let k = 0; k < g.length; k += 3) { const v = Math.max(Math.abs(g[k]), Math.abs(g[k + 1]), Math.abs(g[k + 2])); big += v > 1; if (v > m) { m = v; worst = [g[k], g[k + 1], g[k + 2]].map(z => +z.toFixed(2)); where = [(k / 3 % nx) * s, Math.floor(k / 3 / nx) * s] } }
  return { worst, where, over1: +(300 * big / g.length).toFixed(2) } }
// Steps or edges over the whole frame: largest change between neighbouring 8-texel means of the error, down the rows and along the columns.
function seams(a, b) {
  const row = new Float64Array(H), col = new Float64Array(W)
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) { const e = (b[i] + b[i + 1] + b[i + 2] - a[i] - a[i + 1] - a[i + 2]) / 3; row[y] += e / W; col[x] += e / H }
  const step = v => { let m = 0, at = 0; for (let i = 8; i + 8 <= v.length; i++) { let s = 0; for (let k = 0; k < 8; k++) s += (v[i + k] - v[i - 1 - k]) / 8; if (Math.abs(s) > Math.abs(m)) { m = s; at = i } } return [+m.toFixed(3), at] }
  return { rows: step(row), cols: step(col), rowMeans: [...row].map(x => +x.toFixed(3)), colMeans: [...col].map(x => +x.toFixed(3)) }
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
// The lifetime study's own copy of the march, compiled only for the scripts that build sets.
let buildP; const buildPipe = async () => buildP ??= await pipeline(d.marchCode + '\n' + SRC.build, 'cc_main', dev.createPipelineLayout({ bindGroupLayouts: [buildL, d.vt.layout, bandL] }))
// last matched to arch/octree 2679326b
const accB = ub(64, Float32Array.of(0, 0, 0, 1, .03, 1, d.froxel.tile, 0))
const bandB = Array.from({ length: Math.ceil(h / 2) }, (_, i) => ub(16, Uint32Array.of(i * 2, 0, 0, 0))) // one per tile row
const ccB = ub(16 + 64 + 16 + 1024)
const FULL = new Float32Array(16).fill(1e6)
async function build(set, { first = 0, n = 16, filter = .03, flags = 1, cuts = true, range = 0, time = false } = {}) {
  if (n > 64) throw Error('one dispatch holds 64')
  await buildPipe()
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
    p.setPipeline(await buildPipe()); p.setBindGroup(0, bg); p.setBindGroup(1, d.vt.bindGroup())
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
if (d.closure?.on && !d.pages) await settle(args.track === 'in' ? poseAt('in', 0) : A) // pages are made for the first camera that uses them
// References and today's march need the running mean; a held camera's own shells take its place in the app (shells.ts hold).
const heldProto = d.pages && Object.getPrototypeOf(d.pages), realHold = heldProto?.hold
function holding(on) { if (realHold) heldProto.hold = on ? realHold : () => false }
holding(false)
// A page marched at once for the scene and camera d.obsNow holds: a submit a slice, as the renderer does.
async function wholePage(p, points = 1) { while (p.done < p.rows.length) { pg_write(p); const e = dev.createCommandEncoder(), c = e.beginComputePass(); d.pages.build(c, p, d.vt.bindGroup()); c.end(); q.submit([e.finish()]); await idle() } check() }
const pg_write = p => d.pages.writePage(p, p.camera, d.obsNow, p)
