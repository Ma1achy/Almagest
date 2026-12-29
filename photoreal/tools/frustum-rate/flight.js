// Whole frames, submit to GPU done, through a flight that starts from nothing, moves on, stops, starts again and turns (exclusive lock).
// Runs on a build of this branch or of exp/inside-shells (its pages are then on). args: view, tag, arms {name: farRays}, legs [[name, frames, speed, turn in px a frame]], rounds.
const legs = args.legs ?? [['start', 6, 1], ['steady', 20, 1], ['stop', 8, 0], ['restart', 6, 1], ['turn', 20, 0, 7.8], ['fast turn', 8, 0, 78]], poses = [], kinds = []; let at = 0, turn = 0
const turned = c => { const m = cam.cameraRotationMatrix(c), t = turn / cam.cameraFocalPx(c), C = Math.cos(t), S = Math.sin(t), R = new Float64Array(9); for (let i = 0; i < 3; i++) { R[i] = C * m[i] + S * m[6 + i]; R[3 + i] = m[3 + i]; R[6 + i] = C * m[6 + i] - S * m[i] } c.flyQuat = cam.mat3ToQuat(R); return c }
for (const [k, n, s, r = 0] of legs) for (let i = 0; i < n; i++) { poses.push(turn ? turned(poseAt(at)) : poseAt(at)); kinds.push(k); at += s; turn += r }
d.clock.marchMs = () => 1000 // settling marches nothing, so the clock would think a march is free and put 15 in one submit
if (Object.values(args.arms ?? {}).some(a => a.plain)) await makePlain()
const arms = args.arms ?? { build: { cuts: [] } }, out = { legs, kinds, times: {}, whole: {} }, N = Object.keys(arms)
d.farRays = { cuts: [] }; await settle(poses[0]); await production(poses[0], 1); await meter(poses[0])
for (let r = 0; r < (args.rounds ?? 2); r++) for (const n of r % 2 ? [...N].reverse() : N) {
  { const { plain, ...cfg } = arms[n]; d.farRays = cfg; usePlain(!!plain) }
  await settle(poses[0], true); d.pages?.reset?.(); d.lastMarch = ''; const t = [], w0 = d.pages?.stats?.whole ?? 0
  for (const p of poses) { o.opticalFrame = null; const s = performance.now(); frame(p); await idle(); t.push(performance.now() - s); check() }
  (out.times[n] ??= []).push(t); (out.whole[n] ??= []).push((d.pages?.stats?.whole ?? 0) - w0)
}
const pct = (a, f) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * f))].toFixed(0)
for (const n of N) log(args.view, n, 'whole marches', out.whole[n], legs.map(([k]) => { const a = out.times[n].flatMap(t => t.filter((_, i) => kinds[i] === k)); return `${k}: first ${out.times[n].map(t => t[kinds.indexOf(k)].toFixed(0)).join('/')} med ${pct(a, .5)} p95 ${pct(a, .95)}` }).join(' | '))
return out
