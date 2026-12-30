# Births, rings and nebulae seen

One of the six kinds is joined: **rings**. Young discs, glowing regions with pillars, dark clouds, planetary nebulae and remnants are not.

## What works

A seeded world with a ring now stands in the light picture (`interstellar/light`): ring, planet shadow on the ring, ring shadow on the planet, light through the ring, and moons as nearer points and as shadows on the ring.

`births-and-rings-seen.png` is the software picture of world `10/14/-56/9/0>8/12/3/0/0>C4`, universe seed 42, moment 0, eye 7 planet radii out. It was drawn by the compose shader, exposed for the picture alone, not by the film.

How to ask:

- On the page: stand in that star's system and choose the view `interstellar/light`. **This was not tried on the running page**: the software page refused `go system:33/A5` ("Visit a star first") and I did not get further.
- `npx vitest run tests/unit/kinds/cosmos/ring` finds the world by address and date and lays its ring.
- `node tools/studies/rings-light/compare.mjs [out.ppm]` draws old and new in software WebGPU and prints the numbers.

Numbers (software adapter, 128 × 128):

| Compared | Result |
|---|---|
| Old ring pass (`pass.wgsl` as at the start) against compose, same tables | 1822 pixels; light differs at most 9.1e-6, on average 1.3e-7 of the brightest; transmission 0 |
| Ring shadow on the planet | 182 pixels darker; the darkest keeps 0.05 of its light |
| Two moons placed for the check, shadows on the ring | 22 of 1319 lit ring pixels darker by a tenth or more |

The first line holds star light only, on a plain ring: no ringshine, pieces or moons, which the comparison leaves out on the old side too.

The chain, file by file:

1. `universe/systems/make.ts` seeds the ring; the ages face gives the system by address and date.
2. `session/plug/worlds.ts` opens `kinds/cosmos/ring/plug.ts` under `stars`; `kinds/cosmos/ring/world.ts` gives the level `ring-light/light`.
3. `engine/render/level/system.ts` yields the ringed body with its suns, moons and pole.
4. `engine/render/volume/scene/bodies.ts` hands it to `kinds/cosmos/ring/light.ts`, which builds the tables (`record.ts`, `slab.ts`, `table.ts`, on the job queue) and puts them on the system's space.
5. `engine/render/picture/collect.ts` makes a ring giver; `pack.ts` packs it; `compose.wgsl` with `ring-law.wgsl` draws it.

## Old and new

| Old function | New place | Same or changed |
|---|---|---|
| `pass.wgsl` ring_mean, ring_rungs, ring_dust | `engine/render/picture/ring-law.wgsl` | same; `pass.wgsl` imports it |
| `pass.wgsl` ring_span, ring_stones, ring_eclipse | `ring-law.wgsl` | same mathematics, arguments instead of the old `Ring` struct |
| `pass.wgsl` ring_moons, inner formula | `ring-law.wgsl` ring_moon_share | same |
| `pass.wgsl` ring_light, plain ring | `compose.wgsl` ring_seen | same; structures, clumps, wakes and near tables not carried |
| `pass.wgsl` rings_shade (shadow on the globe) | `compose.wgsl` ring_over_globe | same footprint, plain ring only; not held against the old by numbers |
| `view.ts` rungsFor | used by `ring/light.ts` | same; the range of lean is now sampled over the ring, not the screen |

## What is left

- **Five kinds.** Their renderers still have no plug. The nebula, remnant and planetary marches read tables made for the old volume tree, and the young disc reads fields from its own wasm, so each is a port of its own, about the size of this one or larger.
- Glowing regions still stand as evenly glowing spheres (`picture/galaxy.ts`).
- Rings: no ringshine on the planet or planet light on the ring; no pieces (`form.wgsl`), clumps, wakes or the known rings' changes round the circle; no tilted rings (`tilted.wgsl`); only the star that lights most.
- Gaps cut by moons (`universe/births/satellites/rings.ts`) do not reach the picture: a system's sphere carries the ring without that record.
- The planet is round, and is the evenly lit disc the light picture already drew: no day and night, only the ring's shadow. A planet under one pixel takes no shadow.
- The processor tracer (`reference.ts`) refuses a picture with rings. The repo's rule against writing a law twice by hand applies, and `tools/build/twin.mjs` cannot write this one.
- The `ring-light` world was not found through the search command: the test walks addresses through the ages face until a system has a ring.
- Cost on a real chip and the size of what a ring sends from worker to page (about 0.6 MB a frame for one ring) are not measured.

## Checks

`validate:wgsl` passes. `tsc`, `rules` and the tests I ran report nothing that the starting commit does not. These fail there too: three type errors (`app/main.ts`, two tests), 27 rule places, `live-proof.test.ts` (one), `dead.test.ts` (one), `black-hole/disc.test.ts` (two) and one search test. The whole `test:unit` was not run.

## Needs

- A look on a real graphics chip.
- A decision on the next kind. I would take planetary nebulae and remnants together: both are shells.

## Look at

- The picture: the planet's shadow cuts the ring sharply on both sides, and its shadow band on the planet is clean.

## Gone

- The old copies of the moved ring functions in `pass.wgsl`. Nothing else.
