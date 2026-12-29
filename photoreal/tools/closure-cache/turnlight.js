// Shell copies made for one camera and read from others turned about the same eye: raw light by column of the frame against a march at each camera.
const pg = d.pages, use = pg.frame, v0 = args.v ?? 10, mid = args.at ?? 60, pose = i => poseAt('rot', i * v0), out = { rows: [] }
async function cols(t) { const P = Math.ceil(w * 16 / 256) * 256, b = dev.createBuffer({ size: P * h, usage: 9 }), e = dev.createCommandEncoder(); e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: P }, [w, h]); q.submit([e.finish()]); await b.mapAsync(1); const a = new Float32Array(b.getMappedRange()), s = Array.from({ length: 8 }, () => [0, 0]); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * P / 4 + 4 * x, c = s[Math.min(7, x * 8 / w | 0)]; c[0] += a[i + 1]; c[1] += Math.exp(-a[i]) } b.unmap(); b.destroy(); return s.map(c => c.map(z => z * 8 / w / h)) }
pg.frame = () => false; await settle(pose(0)); await production(pose(0), 16); await meter(pose(0)); let obs0 = null
const run = async f => { const e = dev.createCommandEncoder(); f(e); q.submit([e.finish()]); await idle(); check() }
// The summed starlight of each population as the camera turns: it should not change.
{ const rb2 = dev.createBuffer({ size: 128, usage: 9 }); out.spectra = []
  for (const i of [0, 15, 30, 45, 52, 60, 68]) { await settle(pose(i), true); await production(pose(i), 1); await run(e => e.copyBufferToBuffer(d.starPeak, 0, rb2, 0, 128)); await rb2.mapAsync(1); const x = new Float32Array(rb2.getMappedRange().slice(0)); rb2.unmap(); let s = 0; for (let j = 0; j < d.lodCount; j++) s += d.lodCopy[j]
    out.spectra.push({ i, green: Array.from({ length: 8 }, (_, k) => +x[9 + 3 * k].toPrecision(4)), weights: +s.toFixed(1), count: d.lodCount }); log('spectra', out.spectra.at(-1)) } }
for (const k of [.9, .62]) { pg.options.shellScale = k; await settle(pose(mid), true); pg.reset(); const n = 8; for (let i = 0; i < n; i++) await run(e => pg.whole(e, pose(mid), d.obsNow, 'x', d.vt.bindGroup(), n))
  for (const a of [-8, -4, 0, 4, 8]) { await settle(pose(mid + a), true); const o1 = [...d.obsNow]; if (obs0) { const c = o1.flatMap((x, i) => x !== obs0[i] ? [i] : []); out.changed = [...new Set([...(out.changed ?? []), ...c])] } obs0 = o1
    await production(pose(mid + a), 1); const today = await cols(d.half[2]); await run(e => pg.draw(e, pose(mid + a), d.obsNow, d.vt.bindGroup())); const got = await cols(pg.shown[2])
    const row = { k, a, light: got.map((c, i) => +(c[0] / today[i][0]).toFixed(3)), T: got.map((c, i) => +(c[1] - today[i][1]).toFixed(3)) }; out.rows.push(row); log(row) } }
log('obs words that change', out.changed, 'area', obs0[29]); return out
