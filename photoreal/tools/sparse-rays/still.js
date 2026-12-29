// One held pose: named reconstructions, each held for `frames`, saved as <view>-<tag>-<arm>-0; compared with the first arm.
const p = poseAt(args.track ?? 'move', args.at ?? 40), T = [args.view, args.tag ?? 'still'].join('-'), out = { rows: {} }; let first
await settle(p); await meter(p)
if (args.base !== 0) { const x = await plain(p); await save(`${T}-base-0`, x) }
for (const [arm, a] of Object.entries(args.arms)) {
  const { frames = 96, foot = .5, ...more } = a, t = performance.now(), x = await nativeReference(p, frames, foot, more)
  await save(`${T}-${arm}-0`, x); first ??= x; out.rows[arm] = compare(first, x); log(arm, out.rows[arm], { ms: Math.round((performance.now() - t) / frames), nodes: d.vt.scene?.res?.count })
}
return out
