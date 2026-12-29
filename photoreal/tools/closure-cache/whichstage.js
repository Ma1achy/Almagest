// Where a flown frame departs from the same frame drawn at rest: raw planes (light, transmittance) and picture, for pages and for today's march flown the same way.
const pg = d.pages, use = pg.frame, v0 = args.v ?? 10, at = args.at ?? 68, pose = i => poseAt(args.track ?? 'rot', i * v0), half = args.from ?? 0
async function plane(t) { const P = Math.ceil(w * 16 / 256) * 256, b = dev.createBuffer({ size: P * h, usage: 9 }), e = dev.createCommandEncoder(); e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: P }, [w, h]); q.submit([e.finish()]); await b.mapAsync(1); const a = new Float32Array(b.getMappedRange()); let s = [0, 0, 0, 0]; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * P / 4 + 4 * x; for (let c = 0; c < 4; c++) s[c] += a[i + c] / (w * h) } b.unmap(); b.destroy(); return s }
const mean = x => { const s = [0, 0, 0]; for (let i = 0; i < x.length; i += 4) for (let c = 0; c < 3; c++) s[c] += x[i + c]; return s.map(y => +(4 * y / x.length).toFixed(2)) }
const pic = () => { ctx.drawImage(canvas, 0, 0); return ctx.getImageData(0, 0, W, H).data }
pg.frame = () => false; await settle(pose(half)); await production(pose(half), 16); await meter(pose(half)); const out = {}
for (const arm of ['pages', 'today', 'pages2']) { pg.frame = arm === 'today' ? () => false : use; pg.reset(); let x; const trace = []
  for (let i = half; i <= at; i++) { o.opticalFrame = null; frame(pose(i)); x = pic(); await idle(); check(); if (i % 8 === 0) trace.push(mean(x)[1]) }
  const r = out[arm] = { picture: mean(x), paged: d.paged, stats: { ...pg.stats }, trace }
  r.shown = await plane(pg.shown[2]); r.half = await plane(d.half[2])
  // The same planes drawn again with the rest of the frame settled.
  if (arm !== 'today') { await settle(pose(at), true); r.shells = pg.shells.map(s => ({ R: +s.radius.toFixed(3), scale: +s.front.scale.toFixed(2), age: +(s.front.camera ? pg.age(s.front, pose(at), s.radius) : -1).toFixed(2) })) ; const f = pg.frame; pg.frame = (e, c, ob, k, v2) => { pg.draw(e, c, ob, v2, pg.stats.first); return true }; d.lastMarch = ''; o.opticalFrame = null; frame(pose(at)); r.redrawn = mean(pic()); await idle(); r.shown2 = await plane(pg.shown[2]); pg.frame = f }
  log(arm, r) }
pg.frame = () => false; const ref = await still(pose(at)); out.still = { picture: mean(ref), half: await plane(d.half[2]) }; log('still', out.still)
const now = await production(pose(at), 1); out.one = { picture: mean(now), half: await plane(d.half[2]) }; log('one point, at rest', out.one)
return out
