// Does a moving camera gain from step phases that advance, averaged through a reprojected history? Prototype: marches on the GPU, history here.
// args: view, survey, turn, speed, frames, warm, crop, keep (most frames in the mean). The history is the tented light at half resolution. Each pixel's past is
// looked up at the mean depth of its light (the march's own emission centroid) and clamped to the mean +- `clamp` deviations of the current 5 x 5 texels.
const id = 'hist_' + [args.view, args.survey, args.turn ? 'turn' : 'move'].filter(Boolean).join('_'), N = args.frames ?? 12, warm = args.warm ?? 12, [cx, cy, cw, ch] = args.crop ?? [900, 500, 1000, 800], keep = args.keep ?? 12, sig = args.clamp ?? 1.5
const walk = [64, .012, 1, 2], fine = { scale: 1 / 16, bands: 12 }
const layout = dev.createPipelineLayout({ bindGroupLayouts: [d.marchLayout, d.vt.layout, d.ksBandLayout] }), pipes = {}
for (const [n, on] of [['plain', 'false'], ['walk', 'true']]) {
  const m = dev.createShaderModule({ code: d.marchCode.replace(/KS_WALK: bool = \w+/, 'KS_WALK: bool = ' + on) }); pipes[n] = { ...d.ksPipes }
  await Promise.all(['classify', 'light', 'dense1', 'denseN', 'prim', 'tail'].map(async k => { pipes[n][k] = await dev.createComputePipelineAsync({ layout, compute: { module: m, entryPoint: 'ks_' + k } }) }))
}
const turned = (p, deg) => { const c = structuredClone(p), a = deg * Math.PI / 360, z = Math.sin(a), k = Math.cos(a), [x, y, zz, w0] = p.flyQuat; c.flyQuat = [k * x - z * y, k * y + z * x, k * zz + z * w0, k * w0 - z * zz]; return c }
const at = n => args.turn ? turned(A, n * args.turn) : poseAt(n * (args.speed ?? 1))
const or = dev.createBuffer({ size: 128, usage: 9 })
async function camera() { const e = dev.createCommandEncoder(); e.copyBufferToBuffer(d.obsBuffer, 0, or, 0, 128); q.submit([e.finish()]); await or.mapAsync(1); const a = Array.from(new Float32Array(or.getMappedRange())); or.unmap(); return { a, focal: null } }
const fb = dev.createBuffer({ size: 256, usage: 9 })
async function focal() { const n = Math.min(d.obsBuffer.size, 256), e = dev.createCommandEncoder(); e.copyBufferToBuffer(d.obsBuffer, 0, fb, 0, n); q.submit([e.finish()]); await fb.mapAsync(1); const a = new Float32Array(fb.getMappedRange()); const f = a[4 * 12 + 1]; fb.unmap(); return f }
async function march(c, j) {
  setAcc(0, jitter(j), 1, .12, c.scale ?? 1); q.writeBuffer(d.accBufs[0], 32, Float32Array.of(...(c.walk ?? [0, 0, 0, 0]))); d.ksPipes = pipes[c.walk ? 'walk' : 'plain']; d.froxelDirty = true; d.ensureBands(c.bands ?? 1); d.timedFrame = -1; d.lastFrame = 0
  for (let b = 0; b < d.bandCount; b++) { const e = dev.createCommandEncoder(); d.encodeUnits(e, [[0, b]]); q.submit([e.finish()]); await idle() }
}
// past: light, count of frames, and its camera. Returns the new mean.
function blend(cur, dep, cam, past) {
  const out = new Float32Array(w * h * 4), cnt = new Float32Array(w * h); out.set(cur)
  if (!past) return { x: out, n: cnt.fill(1), cam }
  const [C, B, f] = [cam.a, past.cam.a, cam.f]
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, u = dep[4 * i], X = (2 * x + 1 - C[3]) / f, Y = (2 * y + 1 - C[7]) / f, z = u > 0 ? u : 1e6; cnt[i] = 1
    // world point relative to this eye, then in the past camera (rows 0-2: R, rows 3-5: its transpose and the origin; the shift is zero inside)
    const v = [X * z, Y * z, -z], P = [0, 1, 2].map(r => C[12 + 4 * r] * v[0] + C[13 + 4 * r] * v[1] + C[14 + 4 * r] * v[2] + C[15 + 4 * r] - B[15 + 4 * r])
    const V = [0, 1, 2].map(c => B[12 + c] * P[0] + B[16 + c] * P[1] + B[20 + c] * P[2]); if (V[2] >= 0) continue
    const px = ((B[3] - f * V[0] / V[2]) - 1) / 2, py = ((B[7] - f * V[1] / V[2]) - 1) / 2, x0 = Math.floor(px), y0 = Math.floor(py); if (x0 < 0 || y0 < 0 || x0 >= w - 1 || y0 >= h - 1) continue
    const fx = px - x0, fy = py - y0, k = y0 * w + x0, W4 = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy], K = [k, k + 1, k + w, k + w + 1]
    let n = 0; for (let t = 0; t < 4; t++) n += W4[t] * past.n[K[t]]; n = Math.min(n + 1, keep); cnt[i] = n
    for (let c = 1; c < 4; c++) {
      let p = 0, m = 0, s = 0, q0 = 0; for (let t = 0; t < 4; t++) p += W4[t] * past.x[4 * K[t] + c]
      for (let b = -2; b <= 2; b++) { const yy = Math.min(h - 1, Math.max(0, y + b)) * w; for (let a = -2; a <= 2; a++) { const g = cur[4 * (yy + Math.min(w - 1, Math.max(0, x + a))) + c]; m += g; s += g * g; q0++ } }
      m /= q0; const r = sig * Math.sqrt(Math.max(s / q0 - m * m, 0)); p = Math.min(m + r, Math.max(m - r, p)); out[4 * i + c] = p + (cur[4 * i + c] - p) / n
    }
  }
  return { x: out, n: cnt, cam }
}
const arms = { walk: [{ walk }, 0, 0], walk_adv: [{ walk }, 1, 0], walk_hist: [{ walk }, 1, 1], today: [{}, 0, 0], today_hist: [{}, 1, 1], fine: [fine, 0, 0] }, past = {}, out = Object.fromEntries(Object.keys(arms).map(n => [n, new Uint8Array(N * cw * ch * 3)]))
await settle(at(-warm)); await production(at(-warm), 1); await meter(at(-warm))
for (let k = -warm; k < N; k++) {
  await settle(at(k), true); const cam = await camera(); cam.f = await focal()
  if (k === -warm) log(id, 'shift', cam.a[26], 'focal', cam.f)
  for (const [n, [c, adv, his]] of Object.entries(arms)) {
    if (k < 0 && !his) continue
    await march(c, adv ? (k + 64) % 16 : 0)
    if (his) { past[n] = blend(await plane(d.half[2]), await plane(d.depth), cam, past[n]); put(d.half[2], past[n].x) }
    if (k < 0) continue
    const x = await grab(at(k)), o = out[n]; let i = k * cw * ch * 3; for (let y = cy; y < cy + ch; y++) for (let X = cx; X < cx + cw; X++) { const s = (y * W + X) * 4; o[i++] = x[s]; o[i++] = x[s + 1]; o[i++] = x[s + 2] }
  }
}
for (const n in out) await post(`clip-${id}-${n}.rgb`, out[n])
await post(`clip-${id}.json`, JSON.stringify({ arms: Object.keys(arms), frames: N, crop: [cx, cy, cw, ch] })); restore(); log(id, 'saved'); return { id }
