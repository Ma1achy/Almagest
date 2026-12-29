// Planes of real frames for the CPU study: raw one-phase marches (step scales 1, 2, 4), a many-phase reference, displayed frames.
const out = { view: args.view, n: args.n ?? 12, step, camera: [], phases: args.rounds ?? 4 }, V = args.view, raw = async (n, t) => post(V + '-' + n + '.f32', await plane(t))
const T = { t0: performance.now() }
await settle(poseAt(0)); await single(poseAt(0)); out.meter = await meter(poseAt(0))
for (let k = 0; k < out.n; k++) {
  const p = poseAt(k); if (k) await settle(p, true)
  const m = cam.cameraRotationMatrix(p), f = cam.cameraFrame(p)
  out.camera.push({ eye: cam.cameraEye(p), m: [...m], focal: cam.cameraFocalPx(p), origin: f.origin, shift: f.shift, obs: [...d.obsNow.subarray(0, 40)], near: d.obsNow[50] })
  for (const s of k ? [2, 1] : [4, 2, 1]) {
    await single(p, s); await raw(`${k}-s${s}-t`, d.mean[2]); await raw(`${k}-s${s}-d`, d.depth)
    if (s === 1) { await raw(`${k}-s1-a`, d.mean[0]); await raw(`${k}-s1-b`, d.mean[1]) }
  }
  await post(`${V}-${k}-s1.rgba`, await grab(p))
  const ref = await reference(p, k ? args.clipRounds ?? 2 : out.phases)
  for (let i = 0; i < 3; i++) if (!k || i === 2) await post(`${V}-${k}-ref-${P3[i]}.f32`, ref[i])
  await post(`${V}-${k}-ref.rgba`, await grab(p)); log(V, 'frame', k, ((performance.now() - T.t0) / 1000).toFixed(0) + ' s')
}
return out
