// Whole frames of a motion drawn from shells, then of the held camera, saved to compare two builds (diff.py).
const at = args.at ?? [2, 12, 40, 72, 96, 97, 98, 99], pg = d.pages, use = pg.frame, name = (k) => `frames-${args.view}-${args.tag}-${k}`
pg.frame = () => false; await settle(poseAt('move', 0)); await production(poseAt('move', 0), 16); await meter(poseAt('move', 0)); pg.frame = use; pg.reset()
const last = at.at(-1), read = () => ctx.getImageData(0, 0, W, H).data
for (let i = 0; i <= last; i++) { o.opticalFrame = null; frame(poseAt('move', i)); if (at.includes(i)) ctx.drawImage(canvas, 0, 0); await idle(); check(); if (at.includes(i)) { await png(name(i), read()); log(i, d.paged, { ...pg.stats }) } }
holding(true)
for (let k = 1; k <= 40; k++) { o.opticalFrame = null; frame(poseAt('move', last)); if (k === 1 || k === 6 || k === 40) ctx.drawImage(canvas, 0, 0); await idle(); check(); if (k === 1 || k === 6 || k === 40) { await png(name('held' + k), read()); log('held', k, d.paged, d.accFrames) } }
holding(false); return {}
