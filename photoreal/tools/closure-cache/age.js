// How a shell's copy ages. Every shell is read at `f` of its inner radius from where it was made, all at once: the worst frame of its life.
// f may be a list, one for each shell.
// args: radii (kpc from the eye), arms: [[name, f, layers]] - layers 2: each shell is stored as two halves (split at equal ratio) made from the same place, each with its own
// depth, as one march could write them. film: {n, v, arms}: n frames along the track with every shell on its own schedule, no cross-fade, replaced when it has gone 2 f r.
const U = 2.6 / .55, base = { ...d.closure }, ref4 = args.ref ?? 4; let radii1 = args.radii.map(r => r / U); const ratio = radii1[1] / radii1[0]
// An arm's options may hold `patch`: [[text, text in its place]] in the shells' shader, to take one step out without a build, its own `radii`, and `jitter`: which set of offsets its samples use, `from`: the nearest shell read, the live part running on to it, and `soft`: the noise's filter as a share of the distance between samples.
let patch = []; { const make = dev.createShaderModule.bind(dev); dev.createShaderModule = m => { let c = m.code; if (c.includes('fn sh_behind(')) for (const [a, b] of patch) { if (c.split(a).length !== 2) throw Error('not once: ' + a); c = c.replace(a, () => b) } return make({ ...m, code: c }) } }
const snap = look
// layers: 2, or [2, 3] for two layers in the nearest three only, or a number for each shell. Each stored shell's parent, the one that sets its life and place.
const parts = n => radii1.map((_, k) => Array.isArray(n) ? n.length > 2 ? n[k] : k < n[1] ? n[0] : 1 : n), parents = n => parts(n).flatMap((m, k) => Array(m).fill(k))
const lay = n => parts(n).flatMap((m, k) => Array.from({ length: m }, (_, i) => radii1[k] * ratio ** (i / m)))
// `march` in an arm's options: the same for the walk's shader, by pipelines made from the renderer's own descriptions.
// `plainMarch`: the same for the march without the walk, which the live part uses.
const walks = d.walkPipes, plains = d.ksPipes, marched = {}
async function variant(changes, walk) { const k = JSON.stringify([changes, walk]); if (marched[k]) return marched[k]
  if (walk) walks(); const made = ['dense1', 'denseN', 'prim'].map(n => [n, window.__ks.find(z => !!z.x.compute.constants.KS_WALK === walk && z.x.compute.entryPoint === 'ks_' + n)]); let c = made[2][1].code
  for (const [a, b] of changes) { if (c.split(a).length !== 2) throw Error('not once: ' + a); c = c.replace(a, () => b) }
  const module = dev.createShaderModule({ code: c }); return marched[k] = Object.fromEntries(await Promise.all(made.map(async ([n, z]) => [n, await dev.createComputePipelineAsync({ ...z.x, compute: { ...z.x.compute, module } })]))) }
async function walk(march, plain) { const m = march && { ...(await variant(march, true)), tail: null }; d.walkPipes = m ? () => m : walks; d.ksPipes = plain ? { ...plains, ...(await variant(plain, false)) } : plains }
const make = n => { const N = lay(n).length; const { detail: _d, along, ahead, patch: with_, radii: _, from: _f, parts: _p, jitter, soft, march, plainMarch, ...opt } = args.opt ?? {}; patch = [...(with_ ?? []), ...(along ? [ALONG] : []), ...(ahead ? [AHEAD] : [])]; Object.assign(d.closure, base, { near: radii1[0], shells: N, fullShells: N, twoCopies: N }, opt); d.pages?.destroy(); d.pages = null; d.wantPages = ''; o.opticalFrame = null; frame(P0); if (jitter) for (const x of d.pages.shells) q.writeBuffer(x.acc, 0, Float32Array.of(...d.pages.host.jitter(jitter))); if (soft !== undefined) for (const x of d.pages.shells) q.writeBuffer(x.acc, 16, Float32Array.of(soft)); return lay(n) }
const eye = c => cam.cameraFrame(c).eye, dist = (a, b) => Math.hypot(...eye(a).map((x, i) => x - eye(b)[i]))
const P0 = poseAt('move', 0), unit = dist(P0, poseAt('move', 1)), out = { view: args.view, radii: args.radii, stepPc: unit * U * 1000, arms: {}, film: {} }
// An arm's `detail` with `along`: coarser only along the motion, which is along the rows here. The copy is marched whole and its texels are averaged along the rows as so much
// longer ones would be, with the same tent: it shows the look, not the cost. The width comes in first.w of the packing's own uniform, which it does not use.
const ALONG = [`  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let q = clamp(c + vec2i(i, j), vec2i(0), vec2i(dims) - 1);
    let w = f32(2 - abs(i)) * f32(2 - abs(j)) / 16.0;`, `  let reach = 2.0 * max(bitcast<f32>(sh.first.w), 1.0); let far_ = i32(ceil(reach)) - 1; var tent = 0.0;
  for (var i = -far_; i <= far_; i++) { tent += 1.0 - f32(abs(i)) / reach; }
  for (var j = -1; j <= 1; j++) { for (var i = -far_; i <= far_; i++) {
    let q = clamp(c + vec2i(i, j), vec2i(0), vec2i(dims) - 1);
    let w = (1.0 - f32(abs(i)) / reach) / tent * f32(2 - abs(j)) / 4.0;`]
// The same for flying ahead (`ahead`): there content moves away from the middle of the picture, the more the farther out, so every texel has a width of its own, the same both ways.
const AHEAD = [ALONG[0], `  let half_ = 0.5 * vec2f(dims); let off_ = (vec2f(c) + 0.5 - half_) / (0.5 * sh.shells[sh.rows.z].cam.r2.w);
  let raw_ = clamp(bitcast<f32>(sh.first.w) * length(off_) * sqrt(1.0 + dot(off_, off_)), 1.0, 8.0);
  let reach = 2.0 * exp2(floor(2.0 * log2(raw_)) / 2.0); let far_ = i32(ceil(reach)) - 1; var tent = 0.0;
  for (var i = -far_; i <= far_; i++) { tent += 1.0 - f32(abs(i)) / reach; }
  for (var j = -far_; j <= far_; j++) { for (var i = -far_; i <= far_; i++) {
    let q = clamp(c + vec2i(i, j), vec2i(0), vec2i(dims) - 1);
    let w = (1.0 - f32(abs(i)) / reach) * (1.0 - f32(abs(j)) / reach) / (tent * tent);`]
let stretch = null
let part = null // film.detail: a shell's size by how far its content moves on the screen while the shutter is open
// March copies of the shells in `which` (all, farthest first, so that each ends where the one behind it begins) for the cameras given.
async function copies(pg, radii, which, camera) {
  for (const s of pg.shells) s.back.camera = null
  const set = pg.shells.map((_, j) => which(j)); pg.shells.forEach((s, j) => { s.radius = radii[j] })
  for (let j = radii.length - 1; j >= 0; j--) if (set[j]) { const next = pg.shells[j + 1]; pg.start(j, camera(j), args.slices ?? 8, next ? set[j + 1] ? next.back : next.front : null, d.obsNow, pg.options.shellScale, args.opt?.parts?.[j] ?? part?.(j) ?? 1) }
  pg.planned = false; while (pg.shells.some((s, j) => set[j] && s.at < s.high)) { const e = dev.createCommandEncoder(); pg.build(e, d.vt.bindGroup(), A, d.obsNow); if (stretch) pg.shells.forEach((s, j) => q.writeBuffer(s.packU, 92, Float32Array.of(stretch(j)))); q.submit([e.finish()]); await idle(); check() }
  pg.shells.forEach((s, j) => { if (set[j]) pg.swap(s) }); pg.changed.clear(); pg.fading = 0; pg.base = 0
}
// The picture at a pose drawn from the copies as they stand: the renderer's own frame with the shells' schedule replaced.
async function drawn(pg, pose) { const f = pg.frame; pg.frame = () => false; await settle(pose, true); if (d.pages !== pg) throw Error('pages changed'); pg.frame = (enc, c, obs, key, vt) => { pg.draw(enc, c, obs, vt, args.opt?.from ?? 0); return true }
  try { d.lastMarch = ''; d.stillFrames = 0; o.opticalFrame = null; frame(pose); const x = await snap(); await idle(); check(); return x } finally { pg.frame = f } }
d.pages.frame = () => false; await settle(P0); const lean = args.lean === true; await production(P0, lean ? 1 : 16); await meter(P0); const today = lean ? null : await production(P0, 1) // lean: only the arms, no reference and no picture of today's march, for drawing by the processor
const name = n => `age-${args.view}-${args.tag ?? 'a'}-${n}`
if (args.arms) { const ref = lean ? null : await fine(P0, ref4, 1 / 16); if (ref) { await png(name('ref'), ref); await png(name('today'), today) }
  if (args.floor) { const x = await fine(P0, 1, 1 / 16); await png(name('floor'), x); out.arms.floor = { detail: detail(ref, { d: x }).d }; log('one point of the reference against its mean', out.arms.floor) }
  for (const [n, f, layers = 1, opt] of args.arms) { args.opt = opt; await walk(opt?.march, opt?.plainMarch); radii1 = (opt?.radii ?? args.radii).map(r => r / U); const radii = make(layers), pg = d.pages; await idle()
    await cutShort(); await copies(pg, radii, () => true, j => poseAt('move', -(Array.isArray(f) ? f[parents(layers)[j]] : f) * radii1[parents(layers)[j]] / unit)) // straight behind the frame, a share of the parent shell's radius
    const x = await drawn(pg, P0); await png(name(n), x); out.arms[n] = { f, layers, cutShort: await cutShort(), ...(ref && { detail: detail(ref, { d: x }).d, compare: compare(ref, x) }), MB: Math.round(pg.bytes / 1e6) }; log(args.view, n, out.arms[n]); await window.ccPart(JSON.stringify(out)) } 
  if (ref) { out.today = { detail: detail(ref, { d: today }).d, compare: compare(ref, today) }; log('today', out.today) } }
if (args.film) { const every = args.film.every ?? 1, keep = i => i % every === 0, boxes = Object.entries(args.film.boxes ?? { all: undefined }), clip = async (n, x) => { for (const [b, box] of boxes) await png(name(n) + (box ? '-' + b : ''), x, box) }
  const { n, v = 1, arms, ref = 1 } = args.film
  // shutter: [frames within one, share of the frame it is open]: each picture is then the mean of that many, as a camera's would be.
  const [subs, open_] = args.film.shutter ?? [1, 0], mean = async f => { if (subs < 2) return f(0); let s; for (let k = 0; k < subs; k++) { const x = await f((k + .5) / subs * open_ - open_ / 2); s ??= new Float32Array(x.length); for (let i = 0; i < x.length; i++) s[i] += x[i] ** 2.2 } const y = new Uint8ClampedArray(s.length); for (let i = 0; i < s.length; i++) y[i] = Math.round((s[i] / subs) ** (1 / 2.2)); return y }
  const both = async (n, f) => { const x = await f(0); await clip(n, x); if (subs > 1) await clip(n + '-smear', await mean(f)) }
  // Renewals fall together: the first shell every L frames, each farther one every 2^k L, as its distance allows. blend: the last copies fade out over up to
  // that many frames; the reader moves both to the frame's eye by their stored depths.
  const where = []; { let y = 0; for (let i = 0; i < n + 600; i++) { where.push(y); y += v * (args.film.speed?.[i] ?? args.film.speed?.at(-1) ?? 1) } }
  const at = i => { const c = poseAt('move', i < 0 ? i * v : where[Math.floor(i)] + (i % 1) * (where[Math.floor(i) + 1] - where[Math.floor(i)])), p = args.film.plane; if (p) c.nearClip = (p[Math.max(0, Math.min(p.length - 1, Math.floor(i)))]) / 4727.27; return c }
  const missing = async m => { for (let i = args.film.from ?? 0; i < n; i++) for (const e of subs > 1 ? ['', '-smear'] : ['']) if (keep(i) && !await window.ccHas(name(`film-${m}-${String(i).padStart(3, '0')}${e}`) + (boxes[0][1] ? '-' + boxes[0][0] : '') + '.png')) return i; return n }
  for (const [m, f, layers = 1, blend = 0, opt] of arms) { args.opt = opt; await walk(opt?.march, opt?.plainMarch); radii1 = (opt?.radii ?? args.radii).map(r => r / U); const radii = make(layers), pg = d.pages; await cutShort(); const rows = [], L = Math.max(1, Math.round(2 * f * radii1[0] / (v * unit)))
    const life = radii1.map(r => L * 2 ** Math.floor(Math.log2(r / radii1[0] * 1.001))), F = Math.min(blend, L - 1), own = parents(layers), parent = j => own[j]; let fading = 0
    // An arm's `detail`: a texel of a new copy is at most 1/detail of the way its content moves while a shutter open half the frame is open, in steps of 1.41, at most 8 times as coarse as today.
    const focal = cam.cameraFocalPx(P0), moved = (j, i) => .5 * (where[i + 1] - where[i]) * unit / (1.4 * radii[j]) * focal, size = (j, i) => { const px = moved(j, i); return 2 ** -(Math.floor(2 * Math.log2(Math.min(8, Math.max(1, px / opt.detail / 2)))) / 2) }, sizes = []
    const first = await missing(m) // a film that was cut goes on where it stopped, with the copies of then made again
    for (let i = first; i < n; i++) { const last = j => i - i % life[parent(j)], due = j => i === first || i % life[parent(j)] === 0
      part = opt?.detail && !opt.along && !opt.ahead ? j => size(j, last(j)) : null; stretch = opt?.along ? j => 1 / size(j, last(j)) : opt?.ahead ? j => moved(j, last(j)) / opt.detail / 2 : null; if (part || stretch) sizes.push(radii.map((_, j) => +size(j, last(j)).toFixed(2)))
      const any = radii1.map((_, j) => i === first || i % life[j] === 0)
      if (any.some(Boolean)) { await copies(pg, radii, due, j => at(last(j) + (life[parent(j)] - 1) / 2)); fading = i > first ? F : 0; pg.changed = new Set(pg.shells.filter((_, j) => due(j))) } else if (fading) fading--
      pg.base = 0; pg.fading = fading; pg.faded = F + 1
      rows.push(any.filter(Boolean).length); if (keep(i)) await both(`film-${m}-${String(i).padStart(3, '0')}`, e => drawn(pg, at(i + e))) }
    out.film[m] = { f, layers, cutShort: await cutShort(), blend: F, L, life, renewed: rows, sizes }; part = stretch = null; log('film', m, out.film[m]); await window.ccPart(JSON.stringify(out)) }
  if (ref) { make(1); await idle(); for (let i = await missing('ref'); i < n; i++) if (keep(i)) await both(`film-ref-${String(i).padStart(3, '0')}`, e => fine(at(i + e), ref, args.film.fineStep ?? 1 / 16)) } }
Object.assign(d.closure, base); return out
