# universe

- `clock.ts`: the one clock. Everything that moves is a function of seed and time.
- `interface.ts`, `catalogue.ts`: what may be asked of the universe and what comes back. `web.ts`, `field.ts`, `peaks.ts`, `hosts.ts`, `members.ts`, `light.ts` go from the starting noise to galaxies; `pool.ts` and `worker.ts` run it off the main thread.
- `det.ts`: exp, log, sin and cos with the same bits on every machine.
- `kernels.wasm.ts` is built by `tools/objects/universe/build-kernels.mjs`; do not edit it.

- `address.ts`: the seed of a galaxy and of a star in it, from where they stand; the way from a number, a word of the star field or a link back to that place.
- `common.ts`: what a universe has beside its seed: how common imagined life and peoples are, and causes that are not as ours (planets, water, heavy elements, its age). Names and ranges for the page stand there too.
- `lives.ts`: what lives on a world and whether peoples are there, from the record alone, by the checks of those who grow it; the words for it.
- `tags.ts`: the table of tags: questions asked of the record of anything one can find, and the numbers for sliders. [`src/search/tagged.ts`](../search/tagged.ts) searches by them.
- `now.ts`: the moment at which a universe is entered, and how large it was then.
- `origins.ts`: where and when life that spreads from star to star began, the same for every star that asks.
- `sky.ts`, `store.ts`: the catalogue as rows of the engine's sky, and its tiles kept in the browser ([`docs/ports/port-universe.md`](../../docs/ports/port-universe.md)).

The engine uses the clock always, the catalogue for every galaxy behind the scene. Design: [`docs/universe-catalogue.md`](../../docs/universe-catalogue.md).
