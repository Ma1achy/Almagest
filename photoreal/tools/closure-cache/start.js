// Every frame's time through a flight that starts from nothing, holds, moves on, slows down and turns, and how the first pictures look
// against a fine march of the same frame (exclusive lock). args: view, legs [[frames, speed, turn]], look: frames scored.
const legs = args.legs ?? [[40, 1], [40, 0], [40, 1], [40, .05], [40, 1], [40, 1, 7.8], [40, 1], [40, 0]], poses = [], kinds = []; let at = 0, turn = 0
// A leg's third number: turn about the camera's vertical axis, pixels a frame.
const turned = c => { const m = cam.cameraRotationMatrix(c), t = turn / cam.cameraFocalPx(c), C = Math.cos(t), S = Math.sin(t), R = new Float64Array(9); for (let i = 0; i < 3; i++) { R[i] = C * m[i] + S * m[6 + i]; R[3 + i] = m[3 + i]; R[6 + i] = C * m[6 + i] - S * m[i] } c.flyQuat = cam.mat3ToQuat(R); return c }
for (const [n, v, r = 0] of legs) for (let i = 0; i < n; i++) { const c = poseAt('move', at); poses.push(turn ? turned(c) : c); kinds.push(v); at += v; turn += r }
const look = args.look ?? [0, 4, 9, 16, 30], box = args.box ?? [1060, 660, 900, 560], snap = () => { ctx.drawImage(canvas, 0, 0); return ctx.getImageData(0, 0, W, H).data }
if (args.opt) { Object.assign(d.closure, args.opt); d.pages?.destroy(); d.pages = null; d.wantPages = ''; await settle(A) }
const pg = d.pages, base0 = pg.frame, out = { view: args.view, legs, times: [], look: {} }
pg.frame = () => false; await settle(poses[0]); await meter(poses[0]); const refs = {}, today = {}
for (const i of look) { refs[i] = await fine(poses[i], 4, 1 / 16); today[i] = compare(refs[i], await fine(poses[i], 1, 1)) }
pg.frame = base0; holding(true); await settle(poses[0], true)
const pct = (a, f) => a.length === 0 ? null : +[...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * f))].toFixed(1)
// What a frame marched, and at every tenth frame each part marched again alone: near part, copies, entering rays.
const march0 = pg.host.march; let calls = []; pg.host.march = (p, bg, ...a) => { calls.push([bg, ...a]); return march0(p, bg, ...a) }
const alone = async list => { if (!list.length) return 0; let least = 1e9; for (let k = 0; k < 2; k++) { const s = performance.now(), e = dev.createCommandEncoder(), p = e.beginComputePass(); for (const c of list) march0(p, ...c); p.end(); q.submit([e.finish()]); await idle(); least = Math.min(least, performance.now() - s) } return +least.toFixed(1) }
const kind = bg => bg === pg.nearBg ? 'near' : bg === pg.fillBg ? 'entering' : 'copies'
for (let r = 0; r < (args.rounds ?? 3); r++) {
  const did = []
  pg.reset(); d.lastMarch = ''; const t = [], whole = pg.stats.whole
  for (let i = 0; i < poses.length; i++) { o.opticalFrame = null; calls = []; const was = { ...pg.stats }, s = performance.now(); frame(poses[i]); did.push({ fill: pg.stats.fills - was.fills, texels: +(calls.reduce((s, c) => s + (kind(c[0]) === 'copies' ? c[2] * c[3] : 0), 0) / w / h).toFixed(2), first: pg.stats.first, life: pg.stats.slices }); let x; if (r === 0 && look.includes(i)) x = snap(); await idle(); t.push(+(performance.now() - s).toFixed(1)); check()
    if (i % 10 === 5) for (const n of ['near', 'copies', 'entering']) did.at(-1)[n] = await alone(calls.filter(c => kind(c[0]) === n))
    if (x) { const c = compare(refs[i], x); out.look[i] = { shells: [c.p99, +(100 * c.over2).toFixed(1), +c.bias.toFixed(2)], today: [today[i].p99, +(100 * today[i].over2).toFixed(1), +today[i].bias.toFixed(2)] }; t[t.length - 1] = null; for (const [n, y] of [['ref', refs[i]], ['shells', x]]) await png(`start-${args.view}-${i}-${n}`, y) } }
  out.times.push(t); let k = 0
  ;(out.did ??= []).push(did)
  // Today's march at every tenth of the same frames, straight after: the machine's load is the same for both.
  pg.frame = () => false; const now = []; for (let i = 5; i < poses.length; i += 10) { o.opticalFrame = null; const s = performance.now(); frame(poses[i]); await idle(); now.push([i, +(performance.now() - s).toFixed(1)]); check() } pg.frame = base0
  out.today = [...out.today ?? [], now]
  log(args.view, 'round', r, 'whole marches', pg.stats.whole - whole); legs.map(([n, v, turn]) => { const a = t.slice(k, k += n).filter(x => x !== null); const y = now.filter(([i]) => i >= k - n && i < k).map(z => z[1]), base = pct(y, .5), D = did.slice(k - n, k).map((z, i) => ({ i, ms: t[k - n + i], ...z })).filter(z => z.ms !== null), med = f => pct(D.map(f), .5), top = D.reduce((p, z) => z.ms > p.ms ? z : p); return { ...Object.fromEntries(['near', 'copies', 'entering'].map(n => [n, pct(D.filter(z => z[n] !== undefined).map(z => z[n]), .5)])), filled: D.filter(z => z.fill).length, top, v, turn, first: a.slice(0, 3), med: pct(a, .5), p95: pct(a, .95), worst: pct(a, 1), today: base, ratio: +(pct(a, .5) / base).toFixed(2), worstRatio: +(pct(a, 1) / base).toFixed(2) } }).forEach((x, i) => log('leg', r, i, x))
}
log(args.view, 'look: [p99, over2 %, bias]', out.look); return out
