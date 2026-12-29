// Straight in from outside to inside and out again with the app's own schedule: which pages draw, device errors, and the longest frames.
const out = { rows: [], errors: 0 }, from = args.from ?? 14, to = args.to ?? 1.2, m = cam.cameraRotationMatrix(flyA), n = args.n ?? 80; holding(true); let was = '', prior = null
const at = t => { const c = structuredClone(flyA); c.flyPos = [0, 1, 2].map(i => m[6 + i] * t); c.nearClip = .01; return c }
for (let i = 0; i < 2 * n; i++) { const u = i < n ? i / (n - 1) : (2 * n - 1 - i) / (n - 1), t = from * (to / from) ** u, c = at(t); o.opticalFrame = null; const s = performance.now(); frame(c); await idle(); const ms = performance.now() - s; check()
  const kind = (d.paged ? 'read ' : 'march ') + (d.pages?.constructor.name ?? 'none') + ' ' + d.wantPages, f = cam.cameraFrame(c), now = kind + (f.shift === 0 ? ' in' : f.shift === f.axial ? ' out' : ' between')
  if (now !== was) { out.rows.push([i, +t.toFixed(2), now, Math.round(ms)]); log(...out.rows.at(-1)) } else if (ms > 700) log('long', i, +t.toFixed(2), Math.round(ms)); was = now }
return out
