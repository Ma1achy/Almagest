// Frames of a slow flight or turn as the renderer draws them in motion: one march a frame, always phase 0 of the jitter.
// args: view, survey, turn (degrees a frame), frames, crop [x, y, w, h] in native pixels, arms (as walk.js). Saves raw RGB crops, one file an arm.

const id = [args.view, args.survey, args.turn ? 'turn' : 'move'].filter(Boolean).join('_'), N = args.frames ?? 12, [cx, cy, cw, ch] = args.crop ?? [900, 500, 1000, 800]
const arms = Object.entries(args.arms ?? { today: {}, half: { scale: .5 }, w2_012: { walk: [64, .012, 1, 2] }, w3_012: { walk: [64, .012, 1, 3] }, fine: { scale: 1 / 16, bands: 12 } })
const layout = dev.createPipelineLayout({ bindGroupLayouts: [d.marchLayout, d.vt.layout, d.ksBandLayout] }), pipes = {}
for (const [n, on] of [['plain', 'false'], ['walk', 'true']]) {
  const m = dev.createShaderModule({ code: d.marchCode.replace(/KS_WALK: bool = \w+/, 'KS_WALK: bool = ' + on) }); pipes[n] = { ...d.ksPipes }
  await Promise.all(['classify', 'light', 'dense1', 'denseN', 'prim', 'tail'].map(async k => { pipes[n][k] = await dev.createComputePipelineAsync({ layout, compute: { module: m, entryPoint: 'ks_' + k } }) }))
}
// A turn about the disc's axis: flyQuat is x, y, z, w.
const turned = (p, deg) => { const c = structuredClone(p), a = deg * Math.PI / 360, z = Math.sin(a), k = Math.cos(a), [x, y, zz, w0] = p.flyQuat; c.flyQuat = [k * x - z * y, k * y + z * x, k * zz + z * w0, k * w0 - z * zz]; return c }
const at = n => args.turn ? turned(A, n * args.turn) : poseAt(n * (args.speed ?? 1))
await settle(at(0)); await production(at(0), 1); await meter(at(0))
const out = Object.fromEntries(arms.map(([n]) => [n, new Uint8Array(N * cw * ch * 3)]))
for (let k = 0; k < N; k++) {
  await settle(at(k), true)
  for (const [n, c] of arms) {
    setAcc(0, jitter(0), 1, .12, c.scale ?? 1); q.writeBuffer(d.accBufs[0], 32, Float32Array.of(...(c.walk ?? [0, 0, 0, 0]))); d.ksPipes = pipes[c.walk ? 'walk' : 'plain']; d.froxelDirty = true; d.ensureBands(c.bands ?? 1); d.timedFrame = -1; d.lastFrame = 0
    for (let b = 0; b < d.bandCount; b++) { const e = dev.createCommandEncoder(); d.encodeUnits(e, [[0, b]]); q.submit([e.finish()]); await idle() }
    const x = await grab(at(k)), o = out[n]; let i = k * cw * ch * 3; for (let y = cy; y < cy + ch; y++) for (let X = cx; X < cx + cw; X++) { const s = (y * W + X) * 4; o[i++] = x[s]; o[i++] = x[s + 1]; o[i++] = x[s + 2] }
  }
}
for (const n in out) await post(`clip-${id}-${n}.rgb`, out[n])
await post(`clip-${id}.json`, JSON.stringify({ arms: arms.map(a => a[0]), frames: N, crop: [cx, cy, cw, ch] })); restore(); log(id, 'saved'); return { id }
