// Fingerprints of today's moving and held frames, to compare builds and the parameter's two states.
const out = { view: args.view, pages: !!d.pages }
const sha = async x => [...new Uint8Array(await crypto.subtle.digest('SHA-256', x))].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('')
await settle(poseAt('move', 0)); await production(poseAt('move', 0), 1); await meter(poseAt('move', 0))
for (const n of [1, 16]) { const x = await production(poseAt('move', 0), n), y = await production(poseAt('move', 0), n); out['frames' + n] = [await sha(x), await sha(y)] }
// The unsplit march, which closure pages share.
for (const n of [1, 16]) out['whole' + n] = await sha(await production(poseAt('move', 0), n, false))
log(out); return out
