// Every frame's time, submit to done, through a flight in legs, as the build draws it: for comparing two builds (exclusive lock, builds in both
// orders). args: view, legs [[name, frames, speed, turn px a frame]], rounds, opt: closure options.
if (args.opt) { Object.assign(d.closure, args.opt); d.pages?.destroy(); d.pages = null; d.wantPages = ''; await settle(A) }
const legs = args.legs ?? [['start', 40, 1], ['fast', 60, 1], ['slow', 40, .05], ['fast again', 40, 1], ['slow turn', 40, 1, 7.8], ['fast turn', 40, 1, 40], ['after the turn', 40, 1], ['held', 60, 0]], poses = []; let at = 0, turn = 0
const turned = c => { const m = cam.cameraRotationMatrix(c), t = turn / cam.cameraFocalPx(c), C = Math.cos(t), S = Math.sin(t), R = new Float64Array(9); for (let i = 0; i < 3; i++) { R[i] = C * m[i] + S * m[6 + i]; R[3 + i] = m[3 + i]; R[6 + i] = C * m[6 + i] - S * m[i] } c.flyQuat = cam.mat3ToQuat(R); return c }
for (const [, n, v, r = 0] of legs) for (let i = 0; i < n; i++) { const c = poseAt('move', at); poses.push(turn ? turned(c) : c); at += v; turn += r }
await settle(poses[0]); await meter(poses[0]); holding(true)
const pct = (a, f) => +[...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * f))].toFixed(1), out = { view: args.view, tag: args.tag, legs, times: [] }; let unit = 0
for (let r = 0; r < (args.rounds ?? 2); r++) { d.pages?.reset?.(); d.lastMarch = ''; const t = []
  for (const p of poses) { o.opticalFrame = null; const s = performance.now(); frame(p); await idle(); t.push(+(performance.now() - s).toFixed(1)); check(); if (d.pages?.unitMs) unit = d.pages.unitMs }
  out.times.push(t); let k = 0; log(args.view, args.tag, 'round', r, legs.map(([n, c]) => { const a = t.slice(k, k += c); return `${n} ${pct(a, .5)} [${pct(a, .95)}]` }).join(', '), 'ms a unit', +unit.toFixed(2)) }
return out
