// Is the instrument right? Nothing here measures lifetime.
const out = { view: args.view, eyeA, radii, D }
const N1 = newSet(), F = newSet(), M8 = newSet(8)
out.build1 = await build(N1, { n: 1, filter: .12, cuts: false })
await compose(A, N1, M8, { tent: true }); out.meter = await meter(A)
// 1. One phase, no cuts, against the production march (both kernels) at the same phase.
const base1 = await production(A, 1), mono1 = await production(A, 1, false)
out.ks_vs_mono = compare(mono1, base1); out.base_again = compare(base1, await production(A, 1))
await compose(A, N1, M8, { tent: true }); const one = await grab(A)
out.one_vs_mono = compare(mono1, one); log('one', out.one_vs_mono, 'ks/mono', out.ks_vs_mono, 'again', out.base_again)
// 2. Cuts on: samples after a cut move, so this differs by one frame's noise.
await build(N1, { n: 1, filter: .12 }); await compose(A, N1, M8, { tent: true }); const cut1 = await grab(A)
out.cut_vs_mono = compare(mono1, cut1)
// 3. Sixteen-phase means against the production held frame.
const held = await production(A, 16)
out.moving_vs_held = compare(held, base1)
out.build16 = await build(F, { n: 16, flags: 0 }); await compose(A, F, M8); let f16 = await grab(A); out.mean16_vs_held = compare(held, f16)
out.steps = (await layerStats(F)).map(x => x / 16)
const G = newSet()
await build(G, { n: 16 }); await compose(A, G, M8); const t16 = await grab(A); out.trans16_vs_held = compare(held, t16)
out.single16 = null
await build(G, { n: 16, cuts: false, flags: 0 }); await compose(A, G, M8); out.nocut16_vs_held = compare(held, await grab(A))
await build(F, { n: 16 }); await compose(A, F, M8); f16 = await grab(A)
// 4. Rebuild: same samples again.
await build(G, { n: 16 }); await compose(A, G, M8); out.rebuild = compare(f16, await grab(A))
// 5. Cached composition at age zero.
await compose(A, G, F, { G: 1, mask: 65535 }); out.age0_k16 = compare(f16, await grab(A))
await merge(F, M8, 2); out.age0_miss = await compose(A, G, M8, { G: 2, mask: 255 }); out.age0_k8 = compare(f16, await grab(A))
await merge(F, M8, 4); await compose(A, G, M8, { G: 4, mask: 15 }); out.age0_k4 = compare(f16, await grab(A))
// 6. Independent samples: the noise left in a 16-phase set, and in production's moving frame.
await build(G, { first: 16, n: 16 }); await compose(A, G, M8); const g16 = await grab(A); out.floor16 = compare(f16, g16)
await build(G, { n: 4 }); await compose(A, G, M8); const g4 = await grab(A); await build(G, { first: 4, n: 4 }); await compose(A, G, M8); out.floor4 = compare(g4, await grab(A)); out.four_vs_16 = compare(f16, g4)
await build(G, { first: 16, n: 1, filter: .12 }); await compose(A, G, M8, { tent: true }); out.floor1 = compare(cut1, await grab(A)); out.one_vs_16 = compare(f16, cut1)
// 7. What a longer mean leaves, and what the 3 x 3 tent does to it.
const tent = async s => { await compose(A, s, M8, { tent: true }); return grab(A) }
out.build64 = await build(F, { n: 64 }); await compose(A, F, M8); const f64 = await grab(A), f64t = await tent(F)
await build(G, { first: 64, n: 64 }); await compose(A, G, M8); const g64 = await grab(A); out.floor64 = compare(f64, g64); out.floor64_tent = compare(f64t, await tent(G))
out.tent_blur = compare(f64, f64t); out.f16_vs_64 = compare(g64, f16); out.held_vs_64 = compare(g64, held); out.moving_vs_64 = compare(g64, base1)
await build(G, { n: 16 }); out.f16tent_vs_64 = compare(g64, await tent(G)); await build(G, { n: 4 }); out.f4tent_vs_64 = compare(g64, await tent(G))
for (const [n, x] of [['mean64', f64], ['held', held], ['moving', base1], ['mean16', f16]]) await png(`check-${args.view}-${n}`, x)
for (const k in out) if (out[k]?.p99 !== undefined) log(k.padEnd(18), out[k])
return out
