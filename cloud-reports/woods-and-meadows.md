# Woods and meadows

Most of the old plant code was already here as a true translation. This job proved that with the old program's own numbers, mended what the numbers showed, and made every level cover as much as the near form.

The old program was built and run at `cloud/living-places` adea8756b, the last state of `living-ground` and `plant-kinds`. The views of those two branches were therefore taken from that later state, not from their own branches.

## Views, old against new

Same seeds. Everything within 40 m of the eye for trees and 20 m for small plants (13 m where the old thin ring ended there). Up to 100 trees and 120 small plants of each view are compared one by one.

| View | Trees | Small plants | Largest difference |
|---|---|---|---|
| living-ground wood | 385 | 11 kinds | none (0.00005, rounding of the reference) |
| living-ground meadow | 52 | 11 kinds | trees none; plant counts up to 18 of 3,859 near, 11 far, from the shade grid (see Changed) |
| living-ground meadow-edge (`edge`) | 261 | 15 kinds | trees none; plant counts up to 15 near, 10 far, same cause |
| plant-kinds meadow | 81 | 22 kinds | trees none; plant counts up to 7, same cause |
| plant-kinds hedgerow | 111 | 15 kinds | trees none; plant counts up to 6, same cause. The hedge itself was missing before |
| plant-kinds reeds, alpine, desert, savanna, tundra, close-flowers | 42, 92, 514, 11, 2,079, 0 | all | none |
| living-places alpine-1m, mangrove, rainforest, steppe | 53, 820, 668, 59 | all | none |
| living-places tundra | 2,234 | 9 kinds | none, but for `sward`, now spread evenly (see Changed) |
| photo-real b (beech wood) | 455, and 434 saplings | 297,797 sprays, 485,870 leaves, 13,502 tufts, 3,143 fronds | none in counts (test that was here before) |
| living-ground hillside | - | - | not compared, see Left |
| living-ground leaf-pine | the pine's skeleton, wood and shoots | - | none in shape, colour under 1 % |

## Forms

69 small kinds at 3 seeds and 3 thinnings, and 44 trees and shrubs at two stands:

- triangles: equal in every one
- area, height, skeleton (height, trunk, crown radius, crown base, joints, shoots): within 0.002 %
- colour sent back and let through, three bands: within 1 % (0.5 % is typical at most; the shared pigment law in `core/physics/light/colour/pigment.ts` weighs starlight more exactly)

## Levels

Leaf and wood area, and colour in three bands, against the nearest level. Limit 2 %.

| | Before (old program and here) | Now |
|---|---|---|
| Small plants, thinned 2, 4 and 8 times | sphagnum -82 %, yarrow -85 %, fern +167 %, parsley +113 % | every one of the 69 kinds within 2 %, most within 0.01 % |
| Shoots of trees | -20 to -25 % at the coarsest | within 0.1 % |
| Whole trees of the makers, levels 1 to 3 | area to -54 % (fern trees +211 %) | every one of the 44 within 2 % |
| Cacti with ribs | ribs lost | colour within 2 %; area not held, since ribs hide in one another and the outline stays |

It is held by widening each form about its own middle line, so nothing bends or grows taller than a quarter beyond the near form. Triangles hardly change.

## Functions

| Old function | New place (`src/makers/life/flora/`) | Same or changed, largest difference |
|---|---|---|
| `grow.ts` grow, crown, colonise, thicken, whorls, palm, fork, column, foot, hurt, sag, leaves, hang, deadwood | `growth/grow.ts` | same, 0.002 % |
| `grow.ts` wood, finer, split | `growth/grow.ts` | same with `holdsGirth: false`; by default thin tubes keep their girth at far levels. The second copy in `grow.ts` is gone |
| `species.ts`, `flora.ts`, `invent.ts` | `growth/species`, `growth/flora.ts` | same |
| `leaf.ts` leaf, feather, blade, fan, shoot, tip, petal5 | `growth/leaf.ts` | same |
| `leaf.ts` drawShoot | `growth/leaf.ts` thinnedShoot | same; `drawShoot` now holds its cover |
| `tree.ts` ready, part, tree, hangers, snowOn, spines | `growth/tree.ts` | same shapes; far levels hold cover |
| `bark.ts` | `growth/bark.ts` | same by comparison of the code |
| `plants.ts`, `herbs.ts`, `bloom.ts` | `herbs/plants.ts`, `herbs/index.ts`, `herbs/bloom.ts` | same with `herbGrowth: 'whole-plant'`; the live page draws a random stream for each stem, so stems stay in place from level to level |
| `place.ts` wood, life, suits, thick, lying, log | `places/place.ts` | same, 0.00005 |
| `place.ts` floor | `sites/wood/floor.ts` | same, but for the 60 to 80 m band, left out before this job |
| `place.ts` shade | `places/place.ts`, `sites/wood` | same law; the grid stands on the world, not on the eye |
| `scenes.ts`, `places.ts` | `places/scenes.ts`, `places/index.ts`, `sites/places.ts` | same; hedges a place names now stand |
| `stand.ts`, `points.ts`, `cause.ts`, `land.ts` | `sites/causes` | same, 0.00005 |
| `between.ts` | `places/between.ts` | same by comparison of the code |
| `carpet.ts`, one by one | `sites/caused.ts` | same, but for `sward` in the tundra |
| `carpet.ts` patches, `far.ts`, `levels.ts` volume, `skin.ts` | the live page has the kinds `herb`, `tree` and `forest-canopy` instead; the old form lives in `src/makers/built/towns` | not used for woods |
| `sway.ts` | `src/makers/built/towns/ground/plants` | see Needs |
| `photo-real` plant.rs, wood.rs | `src/makers/land/local-ground/valley` | same by comparison of the code (0.94 to 1.00) |

## Old kinds

| Old kind | New record | |
|---|---|---|
| 63 trees | `TREES` | all there; `date` has another height when no oasis was made, not looked into |
| 17 shrubs | `TREES` | all there, same |
| 110 small plants, fungi, mosses, corals | `PLANT` | all there |

None is missing, so no kind was added.

## Changed

- `LivingPlace` uses the trees a place names itself (`stems`). Before, the hedgerow view had no hedge.
- A tree left out because the eye stands in it casts no shade any more, as in the old program.
- Shade is read on a grid that does not move with the eye. The old grid did, so single plants near a crown's rim differ, by about 1 %.
- Plants beside a path are smaller again, as they were.
- `sward` in the tundra stood in families 1.4 km wide: thousands of millions of draws for what is an even spread, three minutes in the old program and here. Kinds with families wider than 100 m are now spread evenly. The number agrees within chance; the single places do not.
- Shade of dense shrubs is looked up in finer squares, and only for plants that could stand there. Same answers.
- `paints.json`: heights, reach and triangles of the small plants written anew. Its colours were left alone; they differ in the fourth digit from what the tool writes today.

## How to ask

- A view: `livingPlace('p-hedgerow')`, `'s-wood'`, `'l-rainforest'` in `sites/all.ts`; then `trees`, `plants`, `litter`, `logs`, `borne`.
- A small plant at a level: `made(name, form, thin)` in `herbs/slots.ts`. A tree: `ready`, then `tree(kit, place, level)` in `growth/tree.ts`.
- Any far form held to its near one: `holdingCover(far, near)` in `growth/cover.ts`.
- Tests: `npx vitest run tests/unit/makers/life/flora/views`. About five minutes in all.

## Checks

- New tests in `tests/unit/makers/life/flora/views`: 16 views, 47 of forms, 113 of levels, all pass.
- `npm run validate:wgsl` 297 files, no errors. `npm run promises` clean. `node tools/cli/almagest.mjs help` works.
- `npm run typecheck` (3 errors) and `npm run rules` (27 new places) fail in the same way on `pr/bones-2` without this work. Nothing was added to either.
- 94 test files that touch plants, trees, towns or the local ground were run. 12 tests fail. All 12 fail on `pr/bones-2` too; 8 of them say `This world has no tall wood on any of the places looked at`. Four more ran out of time when run side by side, and pass alone.
- The whole suite was not run.

## Left

- `living-ground hillside` was never compared. It stands on the planet's own ground, and the old program stood still while making it, twice, without an error.
- Places grown from causes were compared without the far hills: the old `.site` files are not in the repository, and both programs then fall back to near ground.
- Picture check: the hedgerow was drawn by the old drawing program from old and from new plants. Hedge, oak, roses, daisies and foxgloves stand in the same places in the same colours. No other view was drawn, and none with the live page, since there is no graphics card here.
- Age, season, wind and damage: the records and laws are there (`growth/clock.ts`, `growth/ages.ts`, `Look`, `hurt`) and were not tested by date.
- Roots of the floating isles, table coral and sea lettuce do not hold their cover fully. They are in none of the views.
- Wind is not held by a test.

## Needs

- **things-drawn**: the live tree has its own level table (`src/engine/simulate/life/tree/form.ts`, `WOODS`, `FAR`, `crown`). Its area against level 7 still drifts, since that table cuts thin wood and gathers leaves by itself:

| | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|
| oak | -27 % | -16 % | -6 % | -7 % | -4 % | -2 % |
| beech | -29 % | -18 % | -10 % | -3 % | -2 % | 0 % |
| birch | +31 % | +32 % | +33 % | -7 % | -6 % | -4 % |
| spruce | -35 % | -29 % | -19 % | -20 % | -6 % | 0 % |
| hazel | -44 % | -36 % | -29 % | -4 % | -1 % | -1 % |
| acacia | +25 % | +31 % | +36 % | -16 % | -9 % | -2 % |

  `barkM2(skeleton, thinnerThanM)` in `growth/grow.ts` gives the wood that a cut takes away; add it to the leaves as `holdingCutWood` in `growth/tree.ts` does. The far crown sums leaves by how much sky they see, which may be meant.
- **things-drawn**: `drawShoot` takes the paints' colours as its last argument, so that lost twigs keep their colour too. `shootForm` in `detail.ts` does not pass them yet.
- **things-drawn**: the stored shapes of `herb` (`herb-1`) and `tree` (`tree-3`) are other shapes now. Raise both versions, or old ones stay in the browser.
- **life-placed**: `src/makers/built/towns/places` (`stand`, `points`, `carpet`, `far`) and `towns/ground/trees.ts` are second copies of the laws in `flora/sites/causes` and `flora/places`. They were not mine to join. `towns/places/carpet.ts` still has the slow families.
- The wind on plants (`sway`, `pose`) stands under `built/towns`. It belongs with the flora.
- The beech wood's sprays and litter keep their leaf between levels only within 25 to 30 % (its own test). The maker is `local-ground/valley`, outside this job.

## Look at

- `p-hedgerow`: the hedge of roses, blackthorn and hawthorn, new on the page.
- Small plants at the edge of 9, 26 and 60 m: ferns, yarrow and sphagnum should no longer thin out or fill in.
- Far flowers: petals are wider there, up to a few times. They should not read as big flowers.

## Gone

- The second `wood`, `finer` and `split` in `src/makers/life/flora/grow.ts`.
