// How the cost of a shell's copy falls with fewer rays: each shell marched at shares of the full width and height, in short submissions through the shared guard.
// ms: the time from the first submission to the last being done, less what the guard's empty submissions take; only the ratios mean anything, and with other work on the chip only
// their middle. Counted beside it: steps and reads. args: radii (kpc), shares, rounds.
const U = 2.6 / .55, base = { ...d.closure }, radii = args.radii.map(r => r / U), shares = args.shares ?? [1, .7071, .5, .3536, .25, .125], N = radii.length
Object.assign(d.closure, base, { near: radii[0], shells: N, fullShells: N, twoCopies: N }); d.pages?.destroy(); d.pages = null; d.wantPages = ''; o.opticalFrame = null
d.pages && (d.pages.frame = () => false); await settle(A); await meter(A); frame(A); const pg = d.pages; pg.frame = () => false; pg.shells.forEach((s, j) => { s.radius = radii[j] })
const empty = async () => { const t = performance.now(); const e = dev.createCommandEncoder(); e.clearBuffer(b0); q.submit([e.finish()]); await idle(); return performance.now() - t }, b0 = dev.createBuffer({ size: 16, usage: 8 })
async function copy(j, share) { for (const s of pg.shells) s.back.camera = null; pg.start(j, A, 1, null, d.obsNow, pg.options.shellScale, share); pg.planned = false; await idle(); d.vt.resetStats()
  const sent = pace?.stats.sent ?? 0, t0 = performance.now(); const e = dev.createCommandEncoder(); pg.build(e, d.vt.bindGroup(), A, d.obsNow); q.submit([e.finish()]); await idle(); check(); const ms = performance.now() - t0, n = (pace?.stats.sent ?? 1) - sent
  pg.shells[j].back.camera = null; return { ms, n, stats: await d.vt.readStats() } }
const out = { view: args.view, radii: args.radii, shares, rows: [] }
for (let k = 0; k <= (args.rounds ?? 5); k++) for (let j = 0; j < N; j++) for (const share of k % 2 ? shares : [...shares].reverse()) { const pings = []; for (let i = 0; i < 3; i++) pings.push(await empty()); const wait = pings.sort((a, b) => a - b)[1], x = await copy(j, share); if (k) out.rows.push({ round: k, shell: j, share, ms: +x.ms.toFixed(2), sent: x.n, wait: +wait.toFixed(2), stats: x.stats }); await window.ccPart(JSON.stringify(out)) }
for (let j = 0; j < N; j++) { const own = share => { const a = out.rows.filter(r => r.shell === j && r.share === share).map(r => r.ms - r.sent * r.wait).sort((x, y) => x - y); return a[a.length >> 1] }, full = own(1); log('shell', j, shares.map(s => `${s}: ${(own(s) / full).toFixed(3)} (rays ${(s * s).toFixed(3)})`).join('  ')) }
Object.assign(d.closure, base); return out
