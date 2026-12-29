// Browser side (run.mjs wraps it: args). Scenes, cameras, frames, references.
const v = window.__galaxyViewer, r = window.__galaxyRenderer
const o = r.resources ?? r, d = r.dustVolume ?? o.dustVolume
const dev = r.device, q = dev.queue, idle = () => q.onSubmittedWorkDone()
const log = (...a) => console.log('SR', ...a.map(x => typeof x === 'string' ? x : JSON.stringify(x)))
let gpuError; dev.addEventListener('uncapturederror', e => { gpuError ??= e.error.message; log('GPUERR ' + e.error.message.slice(0, 900)) })
const check = () => { if (gpuError) throw Error(gpuError) }
v.setGuiVisible?.(false)
const draw = r.render.bind(r); r.render = () => v.getState().lastTelemetry
const motion = await import('/sr-motion.js'), cam = await import('/sr-cam.js'), scen = await import('/sr-scenarios.js')
const W = 3024, H = 1890, w = W / 2, h = H / 2
const canvas = document.querySelector('#galaxy-canvas'), copy = document.createElement('canvas')
copy.width = W; copy.height = H
const ctx = copy.getContext('2d', { willReadFrequently: true })
const halton = (i, b) => { let f = 1, x = 0; for (let n = i; n > 0; n = Math.floor(n / b)) { f /= b; x += f * (n % b) } return x }

const VIEWS = { sun: ['sun', 26], arm: ['arm', 26], disc: ['disc', 26], disc60: ['disc', 60], edge: ['edge', 26], face: ['face', 26], i60: ['i60', 26], triple: ['triple', 26], close: ['close', 26] }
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
// Straight tracks at the script's peak speed. Outside orbits also zoom; `orbit` only turns.
const flyStep = inside ? flight[anchorPose + 1].flyPos.map((x, i) => x - flight[anchorPose].flyPos[i]) : null
if (['sun', 'arm'].includes(sceneId)) flyStep.splice(0, 3, 0, .04 / 60, 0)
const flyA = inside ? A : cam.toUnifiedPinholeCamera(A)
function poseAt(track, n) {
  if (track === 'still') return structuredClone(A)
  if (track === 'rot') {
    const c = structuredClone(flyA), m = cam.cameraRotationMatrix(flyA), A1 = 7.8 * n / cam.cameraFocalPx(flyA), C = Math.cos(A1), S = Math.sin(A1), R = new Float64Array(9)
    for (let i = 0; i < 3; i++) { R[i] = C * m[i] + S * m[6 + i]; R[3 + i] = m[3 + i]; R[6 + i] = C * m[6 + i] - S * m[i] }
    c.flyQuat = cam.mat3ToQuat(R); return c
  }
  if (track === 'script') return structuredClone(flight[anchorPose + Math.round(n)])
  const c = structuredClone(A)
  if (inside) c.flyPos = A.flyPos.map((x, i) => x + n * flyStep[i])
  else { c.azDeg += n * 10 / 60; const z = track === 'orbit' ? 1 : 1 + n * .16 / 60; c.zoom *= z; if (c.focalLength_mm) c.focalLength_mm *= z }
  return c
}

const frame = pose => { o.opticalFrame = null; o.opticalView = ''; return draw(st.params, pose, st.obs, false, false, false, undefined, undefined, false, null, true) }
const f0 = o.frameCtx; let frozen = false, wantMeter = f0.runAutoExposure
Object.defineProperty(f0, 'runAutoExposure', { configurable: true, get: () => !frozen && wantMeter, set: x => { wantMeter = x } })
const units = d.encodeUnits, PLAIN = { ...d.rays, density: 1, history: false }
const refining = t => !t || t.hierarchy?.spawnsThisFrame > 0 || t.starfield?.budgetExhausted || t.starfield?.fadingIn
// Bring the tree, stars and lens up to date for a pose without paying for its marches.
async function settle(pose, hold = false, foot = 1) {
  if (!hold) frozen = false
  const was = d.rays; d.rays = { ...PLAIN, foot, fine: foot !== 1 }; d.encodeUnits = () => {}
  try {
    let calm = 0
    for (let i = 0; i < 200 && calm < 4; i++) {
      d.lastMarch = ''
      const t = frame(pose); await idle(); await d.whenBuilt(); check()
      calm = refining(t) || !d.vt.settled || !d.tileReady ? 0 : calm + 1
    }
    if (calm < 4) throw Error('did not settle')
  } finally { d.encodeUnits = units; d.rays = was }
  if (d.halfW !== w || d.halfH !== h) throw Error('grid ' + d.halfW)
}
function read() {
  if (canvas.width !== W || canvas.height !== H) throw Error('canvas ' + canvas.width)
  ctx.drawImage(canvas, 0, 0)
  return ctx.getImageData(0, 0, W, H).data
}
async function meter(pose) { // let exposure settle, then hold it for every arm
  frozen = false; d.rays = PLAIN; let last, n = 0
  for (; n < 40; n++) { d.lastMarch = ''; frame(pose); const x = read(); await idle(); let s = 0; for (let i = 1; i < x.length; i += 64) s += x[i]; if (n > 3 && Math.abs(s - last) < x.length / 64 * .002) break; last = s }
  frozen = true; return n
}
// Today's march for one pose. `alt` = another point of the jitter sequence: the same frame with different noise.
const FP = [halton(1, 5), halton(1, 2), halton(1, 3)]
async function plain(pose, alt = 0, filter = .12) {
  d.rays = PLAIN; d.lastMarch = ''
  const j = alt ? [halton(200 + alt, 5), halton(200 + alt, 2), halton(200 + alt, 3)] : FP
  q.writeBuffer(d.accBufs[0], 0, Float32Array.of(...j, 1, filter))
  frame(pose); const x = read(); await idle(); check()
  q.writeBuffer(d.accBufs[0], 0, Float32Array.of(...FP, 1, .12)); return x
}
// Mean of 16 * rounds plain marches (jitter points no arm uses), averaged in the march planes and shown by the same raster.
let copyPipe
async function reference(pose, rounds = 4, first = 17) {
  copyPipe ??= dev.createComputePipeline({ layout: 'auto', compute: { entryPoint: 'main', module: dev.createShaderModule({ code: `
@group(0) @binding(0) var a: texture_2d<f32>; @group(0) @binding(1) var b: texture_2d<f32>; @group(0) @binding(2) var t: texture_2d<f32>;
@group(0) @binding(3) var x: texture_storage_2d<rgba32float, write>; @group(0) @binding(4) var y: texture_storage_2d<rgba32float, write>; @group(0) @binding(5) var z: texture_storage_2d<rgba32float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) { let p = vec2i(g.xy); textureStore(x, p, textureLoad(a, p, 0)); textureStore(y, p, textureLoad(b, p, 0)); textureStore(z, p, textureLoad(t, p, 0)); }` }) } })
  const tent = d.spatialPipe; d.spatialPipe = copyPipe; d.rays = PLAIN; d.invalidate(); o.invalidateBindGroups(); let x
  try {
    for (let k = 0; k < rounds; k++) {
      for (let j = 0; j < 16; j++) { const i = first + 16 * k + j; q.writeBuffer(d.accBufs[j], 0, Float32Array.of(halton(i, 5), halton(i, 2), halton(i, 3), 1 / (16 * k + j + 1), .03)) }
      if (k) d.accFrames = 0; else d.lastMarch = ''
      let n = 0
      do { d.stillFrames = 99; frame(pose); x = read(); await idle(); check(); if (++n > 40) throw Error('reference stuck ' + d.accFrames) } while (d.accFrames < 16)
    }
  } finally {
    for (let j = 0; j < 16; j++) q.writeBuffer(d.accBufs[j], 0, Float32Array.of(halton(j + 1, 5), halton(j + 1, 2), halton(j + 1, 3), 1 / (j + 1), j ? .03 : .12))
    d.spatialPipe = tent; d.invalidate(); o.invalidateBindGroups(); d.lastMarch = ''
  }
  return x
}
// Output-resolution reference: every texel marched, a one-pixel kernel, `n` frames of a held view. `foot` as RayOptions.
async function nativeReference(pose, n = 96, foot = .5, more = {}) {
  await settle(pose, true, foot)
  d.rays = { ...PLAIN, history: true, fine: true, fineTent: .5, foot, ...more }; d.histObs = null; d.lastMarch = ''; let x
  for (let i = 0; i < n; i++) { d.rayStill = 1; frame(pose); if (i === n - 1) x = read(); await idle(); check() }
  return x
}
const save = async (name, x) => { const y = await (await fetch('/sr-write/' + name + '.rgba', { method: 'POST', body: x })).text(); if (y !== 'ok') throw Error('save ' + name) }
function compare(a, b) {
  const hist = new Uint32Array(256); let bias = 0
  for (let i = 0; i < a.length; i += 4) {
    const x = b[i] - a[i], y = b[i + 1] - a[i + 1], z = b[i + 2] - a[i + 2]
    hist[Math.max(x < 0 ? -x : x, y < 0 ? -y : y, z < 0 ? -z : z)]++; bias += x + y + z
  }
  const N = W * H, pct = f => { let n = 0; return hist.findIndex(c => (n += c) >= N * f) }
  return { med: pct(.5), p99: pct(.99), max: pct(1), over2: +(100 * (1 - (hist[0] + hist[1] + hist[2]) / N)).toFixed(3), bias: +(bias / (3 * N)).toFixed(3) }
}
log('ready', args.view, { inside, focal: cam.cameraFocalPx(A) })
