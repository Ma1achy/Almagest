// Native crop of consecutive frames, moving then stopped, today's march and one arm. One raw file per side; clip.py makes the video.
const n = args.n ?? 40, held = args.held ?? 24, warm = args.warm ?? 16, speed = args.v ?? 1, track = args.track ?? 'move', pose = i => poseAt(track, i * speed)
const [x, y, cw, ch] = args.box, T = [args.view, args.tag ?? track + speed].join('-')
await settle(pose(warm)); await meter(pose(warm))
for (const [side, rays] of [['old', PLAIN], ['new', { ...PLAIN, density: .25, history: true, ...args.rays }]]) {
  await settle(pose(0), true); d.rays = rays; d.histObs = null; const all = new Uint8Array((n + held) * cw * ch * 4)
  for (let i = 0; i < warm + n + held; i++) {
    frame(pose(Math.min(i, warm + n - 1)))
    if (i >= warm) { ctx.drawImage(canvas, 0, 0); all.set(ctx.getImageData(x, y, cw, ch).data, (i - warm) * cw * ch * 4) }
    await idle(); check()
  }
  await save(`clip-${T}-${side}`, all)
}
return { box: args.box, n, held, T }
