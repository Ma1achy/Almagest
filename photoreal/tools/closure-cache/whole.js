// Whole moving frames of a build as it ships, hand-over to GPU done, from a held camera on; then the memory it holds.
// Runs in any build (builds.mjs): nothing here needs pages.
const pose = i => poseAt('move', i), n = args.n ?? 60, out = { view: args.view, build: args.build, ms: [], stamp: [], cpu: [], page: [], sent: [] }
// What a frame sends: passes by label, and bytes written.
let sent = {}; const tally = (k, n = 1) => { sent[k] = (sent[k] ?? 0) + n }
{ const E = GPUCommandEncoder.prototype, Q = GPUQueue.prototype
  for (const k of ['beginComputePass', 'beginRenderPass']) { const f = E[k]; E[k] = function (x) { tally(x?.label || k); return f.call(this, x) } }
  const w = Q.writeBuffer; Q.writeBuffer = function (b, at, x, o, n) { tally('bytes', n ?? x.byteLength); return w.apply(this, arguments) }
  const t = Q.writeTexture; Q.writeTexture = function (a, x) { tally('texture bytes', x.byteLength); return t.apply(this, arguments) }
  const s = Q.submit; Q.submit = function (l) { tally('submits'); return s.call(this, l) } }
await settle(pose(0))
// Hold still until the picture and, with pages, the page for the next move are ready.
phase = 'hold'; let held = 0; do { frame(pose(0)); await idle(); check() } while (++held < 400 && (held < 24 || d.accumulating))
out.held = held; out.memoryHeld = window.__gpuBytes()
phase = 'move'
for (let i = 1; i <= n; i++) { sent = {}; const t = performance.now(); frame(pose(i)); const c = performance.now(); await idle(); const e = performance.now(); check(); out.ms.push(+(e - t).toFixed(1)); out.cpu.push(+(c - t).toFixed(1)); out.stamp.push(Date.now()); out.sent.push(sent); const b = d.pages?.back; out.page.push(b ? [d.pages.stats.whole, d.pages.stats.pages, b.camera ? b.done : -1, b.rows?.length ?? 0, b.points] : 0) }
out.stats = d.pages && { ...d.pages.stats }; out.paged = !!d.paged
if (args.none) await unmarched(async () => { out.none = []; for (let i = 0; i < args.none; i++) { const t = performance.now(); frame(pose(n + 1 + i)); await idle(); if (i) out.none.push(+(performance.now() - t).toFixed(1)) } })
out.memory = window.__gpuBytes()
const q3 = a => { a = [...a].sort((x, y) => x - y); return [a[a.length >> 1], a[Math.floor(a.length * .95)], a.at(-1)] }
log(args.build, args.view, q3(out.ms), 'held', held, 'MiB', Math.round(out.memory.total / 1048576), 'paged', out.paged); return out
