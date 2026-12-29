// The ordinary build with no query flag: are the shells what a flight and a stop are drawn from? Bytes, and the picture.
const pg = d.pages, out = { kind: pg?.constructor.name, shells: pg?.shells?.length, options: pg?.options, query: location.search }; holding(true)
await settle(poseAt('move', 0)); let drawn = 0, i = 0; for (; i < 60; i++) { o.opticalFrame = null; frame(poseAt('move', i)); await idle(); check(); drawn += d.paged }
out.drawn = drawn; out.stats = { ...pg.stats }; ctx.drawImage(canvas, 0, 0); await png(`plain-${args.view}-move`, ctx.getImageData(0, 0, W, H).data)
let k = 0; for (; k < 80; k++) { o.opticalFrame = null; frame(poseAt('move', i - 1)); await idle(); check(); if (pg.ready(poseAt('move', i - 1), d.closureKey) && k > 4) break }
out.heldFrames = k; out.pagedAfter = d.paged; out.accumulating = d.accumulating; ctx.drawImage(canvas, 0, 0); await png(`plain-${args.view}-held`, ctx.getImageData(0, 0, W, H).data)
out.MB = { all: pg.bytes / 1e6, stores: pg.tex.map(t => 4 * t.width * t.height * t.depthOrArrayLayers / 1e6), planes: 48 * w * h / 1e6, buffers: pg.shells.reduce((s, x) => s + x.words.size, 0) / 1e6, froxels: pg.shells.reduce((s, x) => s + 8 * x.froxel.width * x.froxel.height * x.froxel.depthOrArrayLayers, 0) / 1e6 }
log(out); return out
