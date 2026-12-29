# galaxy-census

One galaxy record for every age: `src/photometric/census/` (TypeScript, the only copy of the law).

| File | What |
|---|---|
| `universe/census/galaxy.ts` | name + halo growth + time -> one galaxy, with its whole star formation history (`Past`) |
| `universe/census/population.ts` | haloes by number, satellites, `trueDraw`, `showcase`, wishes (age, mass, kind, surroundings) |
| `universe/census/cosmos.ts`, `chance.ts`, `starlight.ts` | time and haloes; seeded chance; light from the renderer's star tables |
| `census.py`, `bridge.mjs`, `hooks.mjs` | the same code from Python, through Node 22.15+, no install |

**For `cloud/early-universe`.** `census.record(ids, Mh, z, infall=...)` replaces `galaxies.record`. Give your own trees with `path=(times, logM)`; the last knot must reach the time asked for. `past=True` adds the history: `rate` (Msun/yr formed), `disc` (scale length of the stars formed then, kpc), `oxygen` (12+log O/H; `metals` of the record is the stars' total, log over solar), `centre` (share born in the bulge) and `brought` (Msun from mergers) on the ladder `census.times()`. Names of fields and meanings are settled; **values will still move while the law is being fitted**.

**For `cloud/nebula-census`.** Stars formed in step k lie as `rate[k] (1-centre[k]) exp(-R/disc[k]) / (2 pi disc[k]^2)`; gas metals at R are `oxygen + gradient (R - 1.678 discScale)`; gas is `hi`, `h2` with scale `gasScale`.
