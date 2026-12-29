// Browser side of the frustum-rate study (run.mjs wraps it: args). Scene set-up follows tools/closure-cache/page.js on exp/closure-cache.
const v = window.__galaxyViewer, r = window.__galaxyRenderer
const o = r.resources ?? r, d = r.dustVolume ?? o.dustVolume
const dev = r.device, q = dev.queue, idle = () => q.onSubmittedWorkDone()
const log = (...a) => console.log('FR', ...a.map(x => typeof x === 'string' ? x : JSON.stringify(x)))
let gpuError; dev.addEventListener('uncapturederror', e => { gpuError ??= e.error.message; log('GPUERR ' + e.error.message.slice(0, 900)) })
const check = () => { if (gpuError) throw Error(gpuError) }
v.setGuiVisible?.(false)
const draw = r.render.bind(r); r.render = () => v.getState().lastTelemetry
const motion = await import('/fr-motion.js'), cam = await import('/fr-cam.js'), scen = await import('/fr-scenarios.js')
const W = 3024, H = 1890, w = W / 2, h = H / 2
const canvas = document.querySelector('#galaxy-canvas'), copy = document.createElement('canvas')
copy.width = W; copy.height = H
const ctx = copy.getContext('2d', { willReadFrequently: true })
const halton = (i, b) => { let f = 1, x = 0; for (let n = i; n > 0; n = Math.floor(n / b)) { f /= b; x += f * (n % b) } return x }

const VIEWS = { sun: ['sun', 26], arm: ['arm', 26], disc60: ['disc', 60], edge: ['edge', 26], face: ['face', 26], i60: ['i60', 26], close: ['close', 26], triple: ['triple', 26], antennae: ['antennae', 26], minor: ['minor', 26] }
const [sceneId, anchorPose] = VIEWS[args.view]
const def = scen.SCENES.find(s => s.id === sceneId)
v.setPreset(def.preset)
if (def.placements) v.setParams({ placements: motion.placements })
if (args.survey) v.setSurveyPreset(args.survey)
v.setObs({ freezeDetectorNoise: true, autoExposure: false, motionBlurStrength: 0 })
v.setCamera(motion.origin(def.path, v.getState().params))
const st = structuredClone({ params: v.getState().params, obs: v.getState().obs, camera: v.getState().camera })
st.obs.exposureProgram = 'Auto'
Object.assign(st.camera, { width: W, height: H })
const flight = motion.trajectory(def.path, st.camera).map(x => Object.assign(structuredClone(x.pose), { width: W, height: H }))
const A = flight[anchorPose], inside = A.mode === 'fly'
// A straight track at the script's peak speed.
const step = (() => {
  if (sceneId === 'sun' || sceneId === 'arm') return { pos: [0, .04 / 60, 0] }
  if (sceneId === 'disc') return { pos: flight[anchorPose + 1].flyPos.map((x, i) => x - flight[anchorPose].flyPos[i]) }
  return { az: 10 / 60, zoom: .16 / 60 }
})()
function poseAt(n) {
  const c = structuredClone(A)
  if (step.pos) c.flyPos = A.flyPos.map((x, i) => x + n * step.pos[i])
  else { c.azDeg += n * step.az; c.zoom *= 1 + n * step.zoom; if (c.focalLength_mm) c.focalLength_mm *= 1 + n * step.zoom }
  return c
}
const frame = pose => draw(st.params, pose, st.obs, false, false, false, undefined, undefined, false, null, true)
const f0 = o.frameCtx; let frozen = false, wantMeter = f0.runAutoExposure
Object.defineProperty(f0, 'runAutoExposure', { configurable: true, get: () => !frozen && wantMeter, set: x => { wantMeter = x } })
const units = d.encodeUnits
const refining = t => !t || t.hierarchy?.spawnsThisFrame > 0 || t.starfield?.budgetExhausted || t.starfield?.fadingIn
async function settle(pose, hold = false) { // tree, stars and lens for a pose, without its marches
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
async function grab(pose) { // draw what the raster's half-resolution planes hold now
  o.opticalFrame = null; const e = d.encode
  d.encode = () => ({ deposited: false, marched: false })
  try { frame(pose) } finally { d.encode = e }
  if (canvas.width !== W || canvas.height !== H) throw Error('canvas ' + canvas.width)
  ctx.drawImage(canvas, 0, 0)
  const x = ctx.getImageData(0, 0, W, H).data; await idle(); check(); return x
}
async function meter(pose) { // let exposure settle on the planes as they stand, then hold it
  frozen = false; let last, n = 0
  for (; n < 40; n++) { const x = await grab(pose); let s = 0; for (let i = 1; i < x.length; i += 64) s += x[i]; if (n > 3 && s === last) break; last = s }
  frozen = true; return n
}
async function production(pose, frames) {
  d.lastMarch = ''
  do { o.opticalFrame = null; d.stillFrames = 99; frame(pose); await idle(); check() } while (d.accFrames < frames)
}
const setAcc = (j, jit, wt, filter, scale) => q.writeBuffer(d.accBufs[j], 0, Float32Array.of(...jit, wt, filter, scale))
const jitter = i => [halton(i + 1, 5), halton(i + 1, 2), halton(i + 1, 3)]
const restore = () => { for (let j = 0; j < 16; j++) setAcc(j, jitter(j), 1 / (j + 1), j ? .03 : .12, 1) }
const post = (name, a) => fetch('/fr/' + name, { method: 'POST', body: a }).then(x => x.text()).then(x => { if (x !== 'ok') throw Error('post ' + name) })
const load = async name => { const x = await fetch('/fr/' + name); if (!x.ok) throw Error('no ' + name); return new Uint8Array(await x.arrayBuffer()) }
const pitch = Math.ceil(w * 16 / 256) * 256, rb = dev.createBuffer({ size: pitch * h, usage: 9 })
async function plane(tex) {
  const e = dev.createCommandEncoder(); e.copyTextureToBuffer({ texture: tex }, { buffer: rb, bytesPerRow: pitch }, [w, h]); q.submit([e.finish()])
  await rb.mapAsync(1); const a = new Float32Array(rb.getMappedRange()), out = new Float32Array(w * h * 4)
  for (let y = 0; y < h; y++) out.set(a.subarray(y * pitch / 4, y * pitch / 4 + w * 4), y * w * 4)
  rb.unmap(); check(); return out
}
const put = (tex, bytes) => q.writeTexture({ texture: tex }, bytes, { bytesPerRow: w * 16 }, [w, h])
const P3 = ['a', 'b', 't']
// Mean of 16 * rounds phases, column-weighted depths, through the ordinary march.
async function reference(pose, rounds) {
  const s = P3.map(() => new Float32Array(w * h * 4))
  for (let k = 0; k < rounds; k++) {
    for (let j = 0; j < 16; j++) setAcc(j, jitter(16 * k + j), 1 / (j + 1), .03, 1)
    await production(pose, 16)
    const x = []; for (const t of d.half) x.push(await plane(t))
    for (let i = 0; i < w * h; i++) { const m = x[2][4 * i]; for (let c = 0; c < 4; c++) { s[0][4 * i + c] += m * x[0][4 * i + c]; s[1][4 * i + c] += m * x[1][4 * i + c]; s[2][4 * i + c] += x[2][4 * i + c] } }
  }
  for (let i = 0; i < w * h; i++) { const m = Math.max(s[2][4 * i], 1e-30); for (let c = 0; c < 4; c++) { s[0][4 * i + c] /= m; s[1][4 * i + c] /= m; s[2][4 * i + c] /= rounds } }
  restore(); s.forEach((x, i) => put(d.half[i], x)); return s
}
async function single(pose, scale = 1) { // one moving frame: raw planes in d.mean, the tent in d.half
  setAcc(0, jitter(0), 1, .12, scale); await production(pose, 1); restore()
}
// The march without the dust walk (one dust sample a step, as on main), beside the build's own: await makePlain(), then usePlain(true or false).
let kernelsOwn, kernelsPlain
async function makePlain() {
  const code = d.marchCode.replace('const KS_WALK: bool = true;', 'const KS_WALK: bool = false;'); if (code === d.marchCode) throw Error('no walk to take out')
  const module = dev.createShaderModule({ code }), layout = dev.createPipelineLayout({ bindGroupLayouts: [d.marchLayout, d.vt.layout, d.ksBandLayout] }); kernelsOwn = d.ksPipes; kernelsPlain = { ...kernelsOwn }
  await Promise.all(['classify', 'tail', 'light', 'dense1', 'denseN', 'prim'].map(async k => { kernelsPlain[k] = await dev.createComputePipelineAsync({ layout, compute: { module, entryPoint: 'ks_' + k } }) })); check()
}
const usePlain = on => { if (kernelsPlain) d.ksPipes = on ? kernelsPlain : kernelsOwn; else if (on) throw Error('makePlain first') }
