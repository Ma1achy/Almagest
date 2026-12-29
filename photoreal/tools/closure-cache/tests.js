// Clouds and clusters tested per ray, in a build whose march writes the counts where its column goes: x tests, y cells asked, z the tile's list.
d.pages.frame = () => false; await settle(A); await production(A, 1)
const say = a => { const s = Float32Array.from(a).sort(); return [s.reduce((t, x) => t + x, 0) / s.length, s[Math.floor(.95 * s.length)], s.at(-1)].map(x => +x.toFixed(1)) }
for (const [n, t] of [['mean', d.mean[2]], ['half', d.half[2]]]) { const row = Math.ceil(t.width * 16 / 256) * 256, b = dev.createBuffer({ size: row * t.height, usage: 9 }), e = dev.createCommandEncoder(); e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: row }, [t.width, t.height, 1]); q.submit([e.finish()]); await b.mapAsync(1)
  const m = b.getMappedRange(), v = [[], [], []]; let prim = 0; for (let y = 0; y < t.height; y += 2) { const r = new Float32Array(m, y * row, 4 * t.width); for (let x = 0; x < t.width; x += 2) if (r[4 * x + 3] === 1) { if (r[4 * x + 1] > 0) prim++; for (let k = 0; k < 3; k++) v[k].push(r[4 * x + k]) } }
  log(args.view, args.tag, n, 'rays counted', v[0].length, 'of them asking', prim, 'tests, cells, list: mean p95 most', JSON.stringify(v.map(x => x.length ? say(x) : 0))) }
return {}
