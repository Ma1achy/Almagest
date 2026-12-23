// Whole moving frames of a build as it ships, hand-over to GPU done, from a held camera on; then the memory it holds.
// Runs in any build (builds.mjs): nothing here needs pages.
const pose = i => poseAt('move', i), n = args.n ?? 60, out = { view: args.view, build: args.build, ms: [], stamp: [], cpu: [] }
await settle(pose(0))
// Hold still until the picture and, with pages, the page for the next move are ready.
phase = 'hold'; let held = 0; do { frame(pose(0)); await idle(); check() } while (++held < 400 && (held < 24 || d.accumulating))
out.held = held; out.memoryHeld = window.__gpuBytes()
phase = 'move'
for (let i = 1; i <= n; i++) { const t = performance.now(); frame(pose(i)); const c = performance.now(); await idle(); const e = performance.now(); check(); out.ms.push(+(e - t).toFixed(1)); out.cpu.push(+(c - t).toFixed(1)); out.stamp.push(Date.now()) }
out.stats = d.pages && { ...d.pages.stats }; out.paged = !!d.paged
if (args.none) await unmarched(async () => { out.none = []; for (let i = 0; i < args.none; i++) { const t = performance.now(); frame(pose(n + 1 + i)); await idle(); if (i) out.none.push(+(performance.now() - t).toFixed(1)) } })
out.memory = window.__gpuBytes()
const q3 = a => { a = [...a].sort((x, y) => x - y); return [a[a.length >> 1], a[Math.floor(a.length * .95)], a.at(-1)] }
log(args.build, args.view, q3(out.ms), 'held', held, 'MiB', Math.round(out.memory.total / 1048576), 'paged', out.paged); return out
