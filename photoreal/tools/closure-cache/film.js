// A film still with a long, hand-set shutter, as a build ships it. From 14 units out, where a camera lens frames the galaxy, under a dark sky.
const P = poseAt('in', 0)
Object.assign(st.obs, { freezeDetectorNoise: true, filmDevice: args.film ?? 'portra', filmAutomatic: false, filmTracking: true, filmSkyMag: 26, filmSeconds: args.seconds ?? 600 })
let k = 0, last; do { frame(P); await idle(); await d.whenBuilt(); check() } while (++k < 400 && (k < 60 || d.accumulating))
for (let i = 0; i < 6; i++) { frame(P); ctx.drawImage(canvas, 0, 0); await idle(); check() }
const x = ctx.getImageData(0, 0, W, H).data, hist = new Uint32Array(256); for (let i = 1; i < x.length; i += 4) hist[x[i]]++
let c = 0; const pct = f => { c = 0; return hist.findIndex(y => (c += y) >= f * W * H) }
await png(`film-${args.build}-${args.view}-${args.seconds ?? 600}`, x)
const out = { build: args.build, frames: k, size: [canvas.width, canvas.height], levels: [.01, .5, .9, .99, .999].map(pct) }; log(out); return out
