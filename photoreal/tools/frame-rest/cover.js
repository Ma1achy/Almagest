// The first frames of a move: what the page shown holds, what the frame needs, and the rays missing.
const pose = i => poseAt('move', i), P = d.pages, out = { view: args.view, frames: [] }
await settle(pose(0)); await production(pose(0), 16); check()
if (args.held) { d.stillFrames = 99; for (let k = 0; k < 40 && !P.ready(d.camera, d.closureKey); k++) { frame(pose(0)); await idle() } } log('ready', P.ready(d.camera, d.closureKey), P.front.camera?.zoom)
for (let i = 1; i <= 60; i++) { const s = { ...P.stats }; frame(pose(i)); await idle(); const f = P.front, b = P.bounds(d.camera, f.camera, f.scale), n = f.need, short = Math.max(0, n[0] + 1 - b[0], n[1] + 1 - b[1], b[2] - n[2] + 2, b[3] - n[3] + 2)
  const texels = Math.max(0, n[0] + 1 - b[0]) * h + Math.max(0, b[2] - n[2] + 2) * h + Math.max(0, n[1] + 1 - b[1]) * w + Math.max(0, b[3] - n[3] + 2) * w
  out.frames.push([i, P.stats.fills - s.fills, +short.toFixed(1), Math.round(texels), P.stats.pages - s.pages, P.stats.whole - s.whole, P.back.camera ? P.back.done : -1, P.back.rows.length]) }
check(); log(args.view, args.held ? 'held' : 'cold', args.build ?? 'now', 'fills in 60:', out.frames.reduce((a, f) => a + f[1], 0), 'frame, fill, texels short, about rays missing, swap, whole, done, of', out.frames.filter(f => f[1] || f[4] || f[5]).slice(0, 14)); return out
