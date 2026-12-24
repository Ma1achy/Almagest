// Two builds against each other: whole frames moving and still, and pictures of both. Runs in any build (builds.mjs).
const pose = i => poseAt('move', i), out = { view: args.view, build: args.build, move: [], still: [], whole: [], stamp: [] }
const px = () => ctx.getImageData(0, 0, W, H).data, name = `dark-${args.view}-${args.build}`
// Contrast raised 30 times about the mean of 33 x 33 pixels.
const high = x => { const y = new Uint8ClampedArray(x.length), R = 16
  for (let c = 0; c < 3; c++) { const S = new Float64Array((W + 1) * (H + 1))
    for (let j = 0; j < H; j++) { let r = 0; for (let i = 0; i < W; i++) { r += x[4 * (j * W + i) + c]; S[(j + 1) * (W + 1) + i + 1] = S[j * (W + 1) + i + 1] + r } }
    for (let j = 0; j < H; j++) { const a = Math.max(0, j - R), b = Math.min(H, j + R + 1); for (let i = 0; i < W; i++) { const l = Math.max(0, i - R), r = Math.min(W, i + R + 1), k = 4 * (j * W + i) + c
      y[k] = 128 + 30 * (x[k] - (S[b * (W + 1) + r] - S[a * (W + 1) + r] - S[b * (W + 1) + l] + S[a * (W + 1) + l]) / ((b - a) * (r - l))) } } }
  for (let k = 3; k < y.length; k += 4) y[k] = 255; return y }
phase = 'settle'; await settle(pose(0)); await production(pose(0), 16); await meter(pose(0))
if (args.time) {
  phase = 'move'; for (let i = 1; i <= args.time; i++) { const t = performance.now(); frame(pose(i)); await idle(); check(); out.move.push(+(performance.now() - t).toFixed(1)); out.stamp.push(Date.now()) }
  phase = 'still'; for (let r = 0; r < (args.stills ?? 2); r++) { d.lastMarch = ''; const t0 = performance.now(); let k = 0
    do { const t = performance.now(), n = d.accFrames; frame(pose(args.time)); await idle(); check(); if (d.accFrames !== n) out.still.push(+(performance.now() - t).toFixed(1)) } while (++k < 60 && (k < 4 || d.accFrames < 16)); out.whole.push(Math.round(performance.now() - t0)) }
}
if (args.save) { phase = 'save'; const p = pose(0)
  for (const [k, n] of [['moving', 1], ['still', 16]]) { const x = await production(p, n); await png(`${name}-${k}`, x); await png(`${name}-${k}-x30`, high(x)) } }
if (args.clip) { phase = 'clip'; for (let i = 0; i < args.clip; i++) { o.opticalFrame = null; frame(pose(i)); ctx.drawImage(canvas, 0, 0); await idle(); check(); await png(`${name}-clip-${String(i).padStart(2, '0')}`, px(), args.box ?? [900, 500, 1200, 750]) } }
const q3 = a => { a = [...a].sort((x, y) => x - y); return [a[a.length >> 1], a[Math.floor(a.length * .95)], a.at(-1)] }
if (args.time) log(args.view, args.build, 'moving', q3(out.move), 'still', q3(out.still), 'whole still', out.whole); return out
