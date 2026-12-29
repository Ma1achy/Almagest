# universe

- `clock.ts`: the one clock. Everything that moves is a function of seed and time.
- `interface.ts`, `catalogue.ts`: what may be asked of the universe and what comes back. `web.ts`, `field.ts`, `peaks.ts`, `hosts.ts`, `members.ts`, `light.ts` go from the starting noise to galaxies; `pool.ts` and `worker.ts` run it off the main thread.
- `det.ts`: exp, log, sin and cos with the same bits on every machine.
- `kernels.wasm.ts` is built by `tools/objects/universe/build-kernels.mjs`; do not edit it.

- `address.ts`: the seed of a galaxy and of a star in it, from where they stand; the way from a number, a word of the star field or a link back to that place.
- `common.ts`: how common imagined life and peoples are in a universe, and which worlds have any. The only place that says so.
- `origins.ts`: where and when life that spreads from star to star began, the same for every star that asks.
- `sky.ts`, `store.ts`: the catalogue as rows of the engine's sky, and its tiles kept in the browser ([`docs/ports/port-universe.md`](../../docs/ports/port-universe.md)).

The engine uses the clock always, the catalogue with the switch `universeSky`. Design: [`docs/universe-catalogue.md`](../../docs/universe-catalogue.md).
