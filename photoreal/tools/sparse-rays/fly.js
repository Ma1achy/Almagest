// Consecutive moving frames of every arm (history warm), today's frame, a second one with other noise, and a many-phase reference of each pose. Then a stop.
const n = args.n ?? 4, warm = args.warm ?? 40, speed = args.v ?? 1, track = args.track ?? 'move', pose = i => poseAt(track, i * speed)
const T = [args.view, args.tag ?? track + speed].join('-'), out = { view: args.view, track, speed, n, warm, arms: args.arms, rows: {} }
await settle(pose(warm)); await meter(pose(warm))
for (let i = 0; i < warm + n; i += 4) { d.rays = PLAIN; d.encodeUnits = () => {}; d.lastMarch = ''; frame(pose(i)); await idle() } d.encodeUnits = units
const refs = []
if (args.ref !== 0) for (let k = 0; k < n; k++) { const p = pose(warm + k); if (!args.native) await settle(p, true); const x = args.native ? await nativeReference(p, args.native) : await reference(p, args.rounds ?? 4); refs.push(x); await save(`${T}-ref-${k}`, x); log('ref', k) }
if (args.selfref) { const p = pose(warm); await settle(p, true); const x = await reference(p, args.rounds ?? 4, 17 + 16 * (args.rounds ?? 4)); out.selfref = compare(refs[0], x); log('reference against itself', out.selfref) }
const note = (arm, k, x) => { if (refs[k]) { (out.rows[arm] ??= []).push(compare(refs[k], x)); log(arm, k, out.rows[arm].at(-1)) } }
for (const [arm, alt, filter] of [['base', 0, .12], ['base2', 1, .12], ['base03', 0, .03]]) for (let k = 0; k < n; k++) { const p = pose(warm + k); if (!k) await settle(p, true); const x = await plain(p, alt, filter); await save(`${T}-${arm}-${k}`, x); note(arm, k, x) }
for (const [arm, rays] of Object.entries(args.arms ?? {})) {
  await settle(pose(0), true, rays.foot ?? 1)
  d.rays = { ...PLAIN, density: .25, history: true, ...rays }; d.histObs = null; const r0 = d.rayResets
  for (let i = 0; i < warm + n; i++) {
    frame(pose(i)); let x; if (i >= warm) x = read(); await idle(); check()
    if (x) { await save(`${T}-${arm}-${i - warm}`, x); note(arm, i - warm, x) }
  }
  log(arm, 'resets', d.rayResets - r0)
  if (args.stop) { // hold the last pose
    const last = pose(warm + n - 1); let k = 0, x
    for (; k < 100 && (k < 2 || d.accFrames < 16); k++) { frame(last); if (args.stop.includes(k)) { x = read(); await idle(); await save(`${T}-${arm}-stop${k}`, x); if (refs[n - 1]) { (out.stops ??= {})[arm + k] = compare(refs[n - 1], x); log(arm, 'stop', k, out.stops[arm + k]) } } else await idle() }
    frame(last); x = read(); await idle(); await save(`${T}-${arm}-end`, x); if (refs[n - 1]) { (out.stops ??= {})[arm + 'end'] = compare(refs[n - 1], x); log(arm, 'end', k, out.stops[arm + 'end']) }
  }
}
return out
