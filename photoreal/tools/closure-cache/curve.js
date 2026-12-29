// Error against time for shell settings (exclusive lock). Every arm flies the same track with its own schedule; the frames scored are
// compared with a march at 1/16 of today's steps (mean of `ref` points). arms: {name: closure options}. Times: whole frames, submit to done.
const track = args.track ?? 'move', v0 = args.v ?? 1, warm = args.warm ?? 66, n = args.n ?? 4, dl = args.fine ?? 1 / 16, pose = i => poseAt(track, i * v0), box = args.box ?? [1060, 660, 900, 560]
const base = { ...d.closure }, base0 = d.pages.frame
d.pages.frame = () => false; await settle(pose(0)); await production(pose(0), 16); await meter(pose(0))
// Luminance in 4 x 4 blocks less its mean over 9 x 9 of them, limited so that stars, the same in both, count little: how much of the fine structure is there.
function fineParts(x) { const X = W >> 2, Y = H >> 2, a = new Float32Array(X * Y); for (let y = 0; y < Y; y++) for (let i = 0; i < X; i++) { let s = 0; for (let b = 0; b < 4; b++) for (let c = 0; c < 4; c++) { const k = 4 * ((4 * y + b) * W + 4 * i + c); s += x[k] + x[k + 1] + x[k + 2] } a[y * X + i] = s / 48 }
  const S = new Float64Array((X + 1) * (Y + 1)); for (let y = 0; y < Y; y++) { let r = 0; for (let i = 0; i < X; i++) { r += a[y * X + i]; S[(y + 1) * (X + 1) + i + 1] = S[y * (X + 1) + i + 1] + r } }
  const f = new Float32Array(X * Y); for (let y = 4; y < Y - 4; y++) for (let i = 4; i < X - 4; i++) { const A = y - 4, B = y + 5, C = i - 4, D = i + 5, m = (S[B * (X + 1) + D] - S[A * (X + 1) + D] - S[B * (X + 1) + C] + S[A * (X + 1) + C]) / 81; f[y * X + i] = Math.max(-8, Math.min(8, a[y * X + i] - m)) } return f }
const like = (a, b) => { let ab = 0, aa = 0, bb = 0; for (let i = 0; i < a.length; i++) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i] } return { alike: +(ab / Math.sqrt(aa * bb)).toFixed(3), amount: +Math.sqrt(aa / bb).toFixed(3) } }
const diffRms = (a, b, c, e) => { let s = 0, m = 0; for (let i = 0; i < a.length; i += 4) for (let k = 0; k < 3; k++) { const x = c ? (a[i + k] - b[i + k]) - (c[i + k] - e[i + k]) : a[i + k] - b[i + k]; s += x * x; m++ } return Math.sqrt(s / m) }
const refs = [], refFine = []; for (let i = 0; i < n; i++) { refs.push(await fine(pose(warm + i), args.ref ?? 4, dl)); refFine.push(fineParts(refs[i])); log('reference', i) }
if (args.check) { const x = await fine(pose(warm), args.ref ?? 4, dl / 2); log('reference against half its steps', like(fineParts(x), refFine[0]), compare(x, refs[0])) }
await png(`curve-${args.view}-${track}-${args.tag ?? 'a'}-ref`, refs[1]); await png(`curve-${args.view}-${track}-${args.tag ?? 'a'}-ref-crop`, refs[1], box)
const out = { view: args.view, track, v: v0, points: args.ref ?? 4, step: dl, arms: {} }
async function finish(name, got, ms, more = {}) { const c = got.map((x, i) => compare(refs[i], x)), mean = f => c.reduce((s, x) => s + f(x), 0) / c.length, s = shifts(refs[1], got[1]); let fl = 0; for (let i = 1; i < got.length; i++) fl += diffRms(got[i], refs[i], got[i - 1], refs[i - 1]) / (got.length - 1)
  const t = [...ms].sort((a, b) => a - b), r = { ms: +(ms.reduce((a, b) => a + b, 0) / ms.length).toFixed(1), msMed: +t[t.length >> 1].toFixed(1), msMax: +t[Math.floor(.95 * t.length)].toFixed(1), rms: +(got.reduce((a, x, i) => a + diffRms(x, refs[i]), 0) / got.length).toFixed(2), p99: +mean(x => x.p99).toFixed(1), over2: +(100 * mean(x => x.over2)).toFixed(1), bias: +mean(x => x.bias).toFixed(2), flicker: +fl.toFixed(2), shift: s.fine[0], fine: like(fineParts(got[1]), refFine[1]), detail: detail(refs[1], { d: got[1] }).d, ...more }
  out.arms[name] = r; log(args.view, track, name, r); await png(`curve-${args.view}-${track}-${args.tag ?? 'a'}-${name}`, got[1]); await png(`curve-${args.view}-${track}-${args.tag ?? 'a'}-${name}-crop`, got[1], box); await window.ccPart(JSON.stringify(out)) }
const snap = () => { ctx.drawImage(canvas, 0, 0); return ctx.getImageData(0, 0, W, H).data }
// Today's march, whole each frame, at its own and at finer steps.
for (const k of args.whole ?? [1, .5, .25]) { const got = [], ms = []; for (let i = 0; i < n; i++) got.push(await fine(pose(warm + i), 1, k))
  d.lastMarch = ''; await finish('whole' + 1 / k, got, [0]) }
// Finest steps last: the longest submits, should one lose the GPU process.
const finest = x => Math.min(...(x.shellSteps ?? base.shellSteps))
for (const [name, opt] of Object.entries(args.arms).sort((a, b) => finest(b[1]) - finest(a[1]))) {
  Object.assign(d.closure, base, opt); d.pages?.destroy(); d.pages = null; d.wantPages = ''; o.opticalFrame = null; frame(pose(0)); await idle(); check()
  const pg = d.pages, got = [], ms = [], jumps = [], still = []; pg.reset(); let last = null
  for (let i = 0; i < warm + n; i++) { const t = performance.now(); o.opticalFrame = null; frame(pose(i)); let x = null; if (i >= warm) { x = snap(); got.push(x) } await idle(); check(); if (i >= (args.from ?? 30) && i < warm) ms.push(performance.now() - t) }
  // Frame to frame change with and without a page change.
  for (let i = warm + n; i < warm + n + (args.jump ?? 20); i++) { const b = pg.stats.pages; o.opticalFrame = null; frame(pose(i)); const x = snap(); await idle(); check(); if (last) (pg.stats.pages > last.p ? jumps : still).push(diffRms(x, last.x)); last = { x, p: pg.stats.pages } }
  const av = a => a.length ? +(a.reduce((s, x) => s + x, 0) / a.length).toFixed(2) : null
  await finish(name, got, ms, { opt, life: pg.stats.slices, first: pg.stats.first, whole: pg.stats.whole, fills: pg.stats.fills, MB: Math.round(pg.bytes / 1e6), change: av(still), changeAtSwap: av(jumps) })
}
Object.assign(d.closure, base); return out
