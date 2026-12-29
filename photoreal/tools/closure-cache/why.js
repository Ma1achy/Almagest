// Where the copies lose detail: a held camera drawn from its own copies has no parallax, and at shellScale 1 no resampling either.
// args: view, tag, at: frame of the track, arms {name: closure options}, ref.
const p = poseAt('move', args.at ?? 45), snap = () => { ctx.drawImage(canvas, 0, 0); return ctx.getImageData(0, 0, W, H).data }, box = args.box ?? [1160, 860, 640, 480]
const base = { ...d.closure }, base0 = d.pages.frame; d.pages.frame = () => false; await settle(p); await production(p, 16); await meter(p); const today = await production(p, 1)
const ref = await fine(p, args.ref ?? 4, 1 / 16), out = { view: args.view, arms: {} }, name = n => `why-${args.view}-${args.tag}-${n}`
const tell = async (n, x) => { const c = compare(ref, x), r = detail(ref, { d: x }).d; out.arms[n] = { rms: 0, p99: c.p99, bias: +c.bias.toFixed(2), detail: r }; log(args.view, n, 'p99', c.p99, 'bias', c.bias.toFixed(2), Object.entries(r).map(([k, v]) => `${k} ${v.right} (${v.kept}/${v.energy})`).join(' ')); await png(name(n), x, box); await window.ccPart(JSON.stringify(out)) }
await png(name('ref'), ref, box); await tell('today', today)
for (const [n, opt] of Object.entries(args.arms)) { Object.assign(d.closure, base, opt); d.pages?.destroy(); d.pages = null; d.wantPages = ''; o.opticalFrame = null; frame(p); await idle(); check(); const pg = d.pages; holding(true); pg.reset(); d.lastMarch = ''
  let x, i = 0; for (; i < 80; i++) { o.opticalFrame = null; frame(p); if (i > 36 && d.paged) x = snap(); await idle(); check(); if (x) break } if (!x) { x = snap(); log('never drawn from shells') }
  holding(false); await tell(n, x) }
Object.assign(d.closure, base); return out
