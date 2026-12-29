// Is the segmented mean the right reference? Against whole-ray means, which average each ray's finished light as production's hold does.
const S = newSet(), U = newSet(), F = newSet(), out = { view: args.view }, full = { n: 64, cuts: false, flags: 0 }
await build(S, { n: 64 }); await compose(A, S, F); await meter(A)
const see = async (s, tent) => { await compose(A, s, F, { tent }); return grab(A) }
const sg = await see(S), sgt = await see(S, true)
await build(U, full); const a = await see(U), at = await see(U, true)
await build(U, { ...full, first: 64 }); const b = await see(U), bt = await see(U, true)
out.whole_vs_whole = compare(a, b); out.seg_vs_whole = compare(b, sg); out.whole_vs_whole_tent = compare(at, bt); out.seg_vs_whole_tent = compare(bt, sgt)
await build(U, { ...full, cuts: true, flags: 16 }); out.cut_whole_vs_whole = compare(b, await see(U)); await build(U, { ...full, cuts: true, flags: 0 }); out.seg_meantau_vs_whole = compare(b, await see(U)); await build(U, { ...full, first: 64 });
out.production_vs_whole = compare(b, await production(A, 1)); out.production_vs_seg = compare(sg, await production(A, 1)); out.held_vs_whole = compare(b, await production(A, 16)); out.held_vs_seg = compare(sg, await production(A, 16))
for (const k in out) if (out[k].p99 !== undefined) log(k.padEnd(22), [out[k].med, out[k].p99, (100 * out[k].over2).toFixed(2), 'bias ' + out[k].bias.toFixed(3)].join(' / '))
return out
