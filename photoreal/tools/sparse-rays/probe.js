r.lease ??= null; const st0 = async (n, f) => { try { await f(); await idle(); check(); log('ok', n) } catch (e) { log('bad', n, String(e.stack).slice(0, 900)); await new Promise(z => setTimeout(z, 1500)); throw e } }
await st0('settle', () => settle(A)); await st0('meter', () => meter(A)); await st0('plain', () => plain(A)); await st0('ref', () => reference(A, 1))
for (const density of [.25, .5, 1]) { d.rays = { ...PLAIN, density, history: true }; await st0('d' + density, async () => { for (let i = 0; i < 3; i++) { frame(poseAt('move', i)); await idle() } }) }
return 1
