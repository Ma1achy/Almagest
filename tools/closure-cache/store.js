// How many samples does a cached closure need? Error of sparse, few-sample stores against 64 other phases at age 0.
const R = newSet(), F = newSet(), out = { view: args.view, rows: [] }
await build(R, { first: 64, n: 64 }); await compose(A, R, F); out.meter = await meter(A)
const ref = await grab(A); out.base = compare(ref, await production(A, 1)); await production(A, 1); log('base', out.base)
const G2 = newSet(16, 2)
for (const [set, n] of [[G2, 1], [G2, 2], [F, 1], [G2, 4], [F, 2], [G2, 8], [F, 4], [G2, 16]]) for (const filter of n === 1 || n === 4 ? [.03, .12, .5, 1] : [.03, .12]) { // 1: the field averaged over the whole step
  await build(set, { n, filter })
  for (const tent of [false, true]) for (const cubic of set.g > 1 ? [0, CUBIC] : [0]) {
    await compose(A, R, set, { G: 1, mask: 65535, flags: DEPTH | cubic, tent }); const x = await grab(A), c = compare(ref, x)
    out.rows.push({ rays: 1 / set.g ** 2, n, samples: n / set.g ** 2, filter, tent, cubic: !!cubic, ...c })
    log(`rays ${1 / set.g ** 2} points ${n} samples/ray ${n / set.g ** 2} filter ${filter} tent ${+tent} cubic ${+!!cubic}: ${c.med}/${c.p99}/${(100 * c.over2).toFixed(2)} bias ${c.bias.toFixed(2)}`)
    if (tent && filter === .03 && !cubic && (n === 1 || n === 4)) await png(`store-${args.view}-${set.g}-${n}`, x, [1100, 500, 900, 560])
  }
}
return out
