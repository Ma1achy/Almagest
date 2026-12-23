// Geometry check: the cached composition must match at age zero, stay close after a tiny move, and segments must hold the light where it is.
const S = newSet(), F = newSet(), M = newSet(8), out = { view: args.view, track: args.track }
await build(F, { n: 16 }); await merge(F, M, 2); out.steps = (await layerStats(F)).map(x => +(x / 16).toFixed(1))
await compose(anchorCam, F, M); out.meter = await meter(anchorCam); const f = await grab(anchorCam)
await compose(anchorCam, F, F, { G: 1, mask: 65535 }); out.zero16 = compare(f, await grab(anchorCam))
await compose(anchorCam, F, M, { mask: 255 }); out.zero8 = compare(f, await grab(anchorCam))
for (const n of args.d) { const p = poseAt(args.track, n); await settle(p); await build(S, { n: 16 }); await compose(p, S, M); await meter(p); const x = await grab(p)
  await compose(p, S, F, { G: 1, mask: 65535 }); out['k16_' + n] = compare(x, await grab(p)); const miss = await compose(p, S, M, { mask: 255 }); out['k8_' + n] = compare(x, await grab(p)); out['miss_' + n] = miss }
log(JSON.stringify(out, null, 1).replace(/\n\s+/g, ' ')); return out
