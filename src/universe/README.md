# universe

- `clock.ts`: the one clock. Everything that moves is a function of seed and time.
- `interface.ts`, `catalogue.ts`: what may be asked of the universe and what comes back. `web.ts`, `field.ts`, `peaks.ts`, `hosts.ts`, `members.ts`, `light.ts` go from the starting noise to galaxies; `pool.ts` and `worker.ts` run it off the main thread.
- `det.ts`: exp, log, sin and cos with the same bits on every machine.
- `kernels.wasm.ts` is built by `tools/objects/universe/build-kernels.mjs`; do not edit it.

The engine uses the clock today. The catalogue is tested but not yet drawn. Design: [`docs/universe-architecture.md`](../../docs/universe-architecture.md).
