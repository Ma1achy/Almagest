// The deep field while the view turns faster and faster and stops again: frames for a film at native size, and the sky's mean level in each.
// Speeds in image widths a frame that the sky crosses; the same path in every build.
const wide = args.widths ?? 5, N = 100, speed = i => i < 5 ? 0 : i < 60 ? .02 * (wide / .02) ** ((i - 5) / 54) : i < 70 ? wide : i < 85 ? wide * (.02 / wide) ** ((i - 70) / 14) : 0
const c0 = poseAt('move', 0), perWidth = W / cam.cameraFocalPx(c0) * 180 / Math.PI, out = { view: args.view, frames: [] }; let az = 0
const at = a => { const c = structuredClone(c0); c.azDeg += a; return c }
await settle(c0); await production(c0, 16); await meter(c0); await settle(c0, true)
for (let i = 0; i < N; i++) { az += speed(i) * perWidth; const cpu = performance.now(); frame(at(az)); const ms = performance.now() - cpu; ctx.drawImage(canvas, 0, 0); await idle(); check()
  // A strip of plain sky: the frame's upper and lower eighths.
  const x = ctx.getImageData(0, 0, W, H / 8 | 0).data; let s = 0, top = 0; for (let k = 1; k < x.length; k += 4) { s += x[k]; top = Math.max(top, x[k]) }
  out.frames.push({ i, widths: +speed(i).toFixed(3), sky: +(s / (x.length / 4)).toFixed(3), top, share: r.sky?.share ?? o.sky?.share ?? 1, cpu: +ms.toFixed(2) })
  await window.ccSave(`film/${args.view}-${args.tag}-${String(i).padStart(3, '0')}.jpg`, copy.toDataURL('image/jpeg', .95).split(',')[1]) }
for (const f of out.frames) if (f.i % 5 === 0) log(args.view, args.tag, f); return out
