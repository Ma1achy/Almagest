// The settled still by the light grid's cells across the view (48 ships), against 192; and the still marched in half steps (needs CC_STEPS).
const pose0 = poseAt('move', 0), out = { view: args.view, rows: {} }, S = {}
const grid = c => { d.froxel.cells = c; d.halfW = 0; d.lastMarch = '' }
const cut = n => { for (const b of d.accBufs) q.writeBuffer(b, 20, Float32Array.of(1 / n)); d.lastMarch = '' }
await settle(pose0); await production(pose0, 16); await meter(pose0); log('exposure held')
const gridStill = async (c, n = 1) => { grid(c); await settle(pose0, true); cut(n); try { return await production(pose0, 16) } finally { cut(1) } }
for (const c of [48, 96, 192]) S[c] = await gridStill(c)
S.half = await gridStill(48, 2); S.again = await gridStill(48)
const row = (k, a, b) => { const c = compare(a, b), l = low(a, b); out.rows[k] = { p99: c.p99, over2: +(100 * c.over2).toFixed(3), bias: +c.bias.toFixed(3), patch: l.worst, patchOver1: l.over1, at: l.where }; log(args.view, k, out.rows[k]) }
row('48 vs 192', S[192], S[48]); row('96 vs 192', S[192], S[96]); row('48 vs half steps', S.half, S[48]); row('48 again', S[48], S.again)
for (const k of [48, 96, 192, 'half']) await png(`cells-${args.view}-${k}`, S[k])
return out
