# Small animals

From `cloud/small-animals` (534c5b86a). That branch had no document and no pictures; this page is written from its code.

## What there is

- **Records** (`src/makers/fauna/small/core/records`): one JSON text a kind, lengths in mm, angles in degrees. Axes that grow on each other, plates, rings, legs, spines, claws, hair, eyes, wings.
  - Of the Earth, 16: buff-tailed bumblebee, peacock butterfly with its caterpillar and chrysalis, brimstone, large yellow underwing, rose chafer, common darter, mayfly, midge, field grasshopper, black garden ant, garden spider, white-legged millipede, brown-lipped snail, shore crab.
  - Imagined, 30 (`imagined/ideas.tsv` says why each was kept or dropped). Kept by their maker: hearthback and shoalwing (Lyre), lenswright and reedwalker (Sel), emberling (Vesper). The other 25 are sketches with a record each.
- **Body** (`build.rs`): a record and a pose in, a jointed body out. Feet go to the ground under them. Rings, plates, wings, eyes, hair, each hair a strand.
- **Wings** (`wing.rs`): an outline and its long veins from the record, the small cells grown between them. A scaled wing is painted by a list of marks, and each scale has one colour.
- **Skins** (`look.rs`): pigment, light let through, a clear front, coloured layers (one clear layer, or a twisted stack as in the chafer), pits, dust, facets of eyes with the dark spot that looks at you.
- **Motion** (`motion.rs`): walk of any number of legs in waves, wing beats by weight, wing area, pull and air, midge swarms, the spider's spiral.
- **Where they are** (`life.rs`): 14 kinds, each a row of needs: warmth, sun, wind, hour, its flowers or litter or water, oxygen. Largest size by oxygen and pull.
- **Pictures** (`cast.rs`): 25 scenes with their plants, stone, camera and sun.

## In the engine

Places open by name: `small-<picture>`: bee, chafer, peacock, dragonfly, grasshopper, snail, millipede, ants, crab, spider, moth, stages, plants, meadow, wide-meadow, far-meadow, walk, hover, swarm, build; imagined: hearthback, shoalwing, lenswright, reedwalker, emberling.

- The old code runs whole as wasm (`src/makers/fauna/small/core`), without its tracer. `give.rs` hands a scene over as laid scenes (`src/makers/craft/laid`); `src/kinds/small-life` puts it down; `small.wgsl` (law 75) has the skins line by line.
- A wing brings a table with the colour of every scale of both sides, so a border between two colours runs scale by scale as the painter made it.
- Hair is three-sided prisms with the engine's hair law.
- The engine's sky, sun, shadows and camera are used, not the old ones.

## Not the same

- The clear front and the coloured layers under it are one gleam, not two.
- Water drops do not bend what is behind them. The lens does not blur by distance.
- Clear wings let through a fixed share (0.95), whatever their colour.
- Moving pictures stand at their first moment. The view in green, blue and ultraviolet, as bees see, is not there.
- The animals are only in their pictures: they are not yet placed on living worlds by `life.rs`.

## Tests

`src/makers/fauna/small/core/tests/small.rs` (the old tests, and every picture handed over whole), `tests/unit/kinds/small-life.test.ts`.
