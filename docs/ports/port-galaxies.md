# port-galaxies: one gas for every galaxy, uneven discs, groups

24 December 2026, from `foundation-next` 6f6c9646, merged up to c498408d. Pictures: branch `cloud/port-galaxies-images`. MEASURED: by the scripts named, on a 4-core server without a graphics card. COUNTED: from the code. **No frame rate was measured, and no real graphics card has drawn any of this.**

**In one paragraph.** A merger's tails and bridges, the ring of a Cartwheel, a polar ring and the wake of a jellyfish now carry gas, dust, young stars and glowing gas in the one march. There is one mechanism for all of them. A galaxy is made at rest as always, and a map says where its disc has gone. Parcels of the disc go forward through that map once and leave, on bricks of the one octree, the place they came from. The march then reads the galaxy's own gas maps, layers and star map at that place. Beside it: discs that are uneven in measured amounts, and three or four galaxies under gravity.

## What it does

| Part | Where | State |
|---|---|---|
| Carried gas and stars | `engine/volume/carried.ts` (parcels), `carried-gpu.ts` (octree, texture), `carried.wgsl` with `carried-wgsl.ts` (march) | first form, whole |
| Ring, polar ring, jellyfish as maps | `makers/galaxy/scene/displaced.ts` | first form, whole |
| Galaxy without gas in the octree | `procedural.ts withFrame` | done |
| Uneven discs | `makers/galaxy/physics/gas/uneven.ts`, `engine/volume/uneven-gpu.ts` | first form, whole; off by default |
| Three or four galaxies under gravity | `makers/galaxy/sim/group-sim.ts`, `makers/galaxy/scene/galaxy-spec.ts groupScene` | first form |
| Merger light .35 % off | `tests/unit/merger-light.test.ts` | explained |

### 1. Carried gas

- A texel of a brick holds where its gas came from, how much thinner the sheet has become, and what lies there loose. Where strands from many places meet there is no one origin: that share is drawn as plain gas with the engine's noise and no pattern.
- The noise is read where the gas is now, not where it came from: eddies are made anew within a turnover.
- Gas is never lost: what is laid down is the parcels' own mass, 1.000 of it (test).
- In a ring, a polar ring and a wind births follow the gas as it is now. Its density is taken on a lattice of .25 units before and after the move; stars form as the molecular part of the column, which grows past 9 to 14 solar masses a square parsec (Bigiel+2008). This puts blue knots on a Cartwheel's outer ring, whose gas bears next to none at rest. A wind presses on its gas, so there half is molecular at 5 instead of 12 (assumed from Blitz & Rosolowsky 2006). A group's place does not hang on the moment: a third of the groups are spread over the gas at rest once, and each shines by what is born round it now. The light of all stays (test).
- In mergers and groups of galaxies births do **not** follow the density. Their strands run through each other, and groups lit that way changed by a third or more a step of the clock (MEASURED by `merger-flow.test.ts`, which allows 2 %). Their young groups go with the flow, brighter where one sheet is folded, as column to the power .4.
- Gas without one place of origin bears the young's light by its share of all gas.
- The glow of the diffuse gas follows how much thinner the sheet became, as column to the power 1.4.
- Old stars of a disc go the same way. Before, a merger's unresolved stars stood as two stiff discs. Bulge and halo stay round the core. A wind takes gas and young stars only.
- After the nuclei have met, stars go to the remnant's body as loose light and gas to its settled disc, by the rules `TidalMap` had.

**The three former cases.** Their own gas code is no longer reached: `buildGalaxyScene` turns each into ordinary galaxies.

| | Galaxies | Map |
|---|---|---|
| Cartwheel | disc, and the small elliptical that went through | Every orbit was kicked towards the place of passage and swings at its own rate; where neighbours crowd, a ring stands. The passage is .75 of a scale length off the middle, on a side the seed draws. `encounterMyr` sets the time (170) and the ring moves outwards with it |
| Polar ring | host, and a second disc of young stars and gas at the given tilt | The second disc's middle opened to 1.15 units, slightly warped |
| Jellyfish | one disc | Gas outside the radius its gravity can hold goes with the wind, the thinnest first. Clumps lag, which makes strands |

The test that demanded these three have no gas now demands that they have it.

### 2. A galaxy without gas

It gets the tables of a trace of gas for frame and heights, and is marked. Its nodes are empty, so no ray stops there. In a scene of several its stars were missing before.

### 3. Uneven discs

`uneven`: 0 none, 1 spread like measured discs, 2 doubled. The same seed is the same galaxy at every setting. Drawn per galaxy: strength, width and pitch of each arm and how they change along it, gaps, forks, a lopsided disc, a warp in half of them, a bar off the centre in light late discs, a torn cold layer, stronger clumps of .5 to 8 kpc, bar lanes that turn back into the arms. Medians, spreads and limits with their sources are the table `UNEVEN` in `uneven.ts`; those marked (A) are assumed. Every ring keeps its gas and light.

Taken from `cloud/galaxy-real`: arms along their length, clump strength, torn layer, turning lanes. From `backup/asymmetry`: lopsided discs, pitch, forks, bars off centre, warps. **Not taken:** `GAMER_SHEETS`, because this engine's noise already peaks on surfaces in every band; the lens in the bar; nests of young groups; finer star clouds.

**It is off in all presets**, so nothing changes until it is asked for; only a disc that was hit or blown on (Cartwheel, jellyfish) has it at 1 where a scene names no amount. I would switch the catalogue's galaxies and new random ones to 1 at the join.

### 4. Groups

`groupMembers` 3 or 4, `groupTimeMyr` 0 to 3000. Cores move as softened masses with friction; their track is worked out once, in the catalogue worker, stored, and read at any moment. Each disc is a sheet of test particles in the moving pull of all others, on the lattice the two-galaxy solver uses. Play moves the moment, as it does for a merger; the scene is made anew for each step, with small bricks while it moves. **Left out:** halo stripping, gas slowed where discs meet, bursts.

### 5. The .35 %

Nothing is lost. The test compared two ways to emit a galaxy. In a scene its glowing regions are packets, and their lines are a part of the galaxy's budget of light. Alone, with gas, regions have maps, and their lines shine beside the whole light of their stars: 15,359.6 against 15,306.1 for one disc of the test. The test now compares like with like, and a new one holds the difference. Whether lines should count in the r budget is open.

## Switches

`collisionalRing`, `polarRing`, `ramPressure`, `mergerActive` as before; new are `encounterMyr`, `uneven`, `groupMembers`, `groupTimeMyr`, all in the interface under *Merger* and *Features* and in saved links.

## Off costs nothing

- The shared shaders hold no word of carried gas. `carried-wgsl.ts` finds its places in the march by their text and throws when one has moved; a test and `validate:wgsl` hold it. The kernels (4) are made in the background when a scene first holds carried gas; until then its discs stand at rest.
- Uneven discs replace one copy of the gas maps and add one read to the making of the star map, each in a pipeline of its own.
- No new binding: bricks lie in the texture of small 3d tiles, which grows only for such a scene.

## Counts at 3024 x 1890

| | Carried gas | Uneven disc |
|---|---|---|
| Bound by | `CARRY_MOST` = 2048 bricks a scene; past it, cells twice as wide | table 192 x 384 |
| Memory on the card | 16 KB a brick, 33 MB at the most, in the tile texture, which then has 46 MB | 1.2 MB a galaxy while the maps are made, 4.7 MB held |
| Extra reads a gas sample | 2 filtered 3d reads, and a walk down the tree when the sample enters another brick | none |
| Extra reads a star sample | the same 2 | none |
| Passes a frame | none new; tiles with such a galaxy all take the kernel for primitives | none |
| Steps | at most two cells where strands meet, else to the sheet | as before |
| Once a scene | 1 to 5 s on the processor, in the worker | about 60 ms, one short pass a galaxy |

COUNTED with `tools/galaxies/shapes.ts`:

| Scene | Bricks | Cell, kpc | Gas in one sheet |
|---|---|---|---|
| Antennae | 963 + 780 | .55 and .45 | 43 % |
| Cartwheel at 170 Myr | 1110 | about .3 | 51 % |
| Polar ring | 800 | about .3 | 100 % |
| Jellyfish | 762 | about .6 | 89 % |

## Hooks in shared files

| File | Hook |
|---|---|
| `engine/volume/host.ts` | Bricks hung on the tree, box and content of such a galaxy, upload of the tiles, `carries`; gas-free galaxies |
| `dust-volume.ts` | `prepareCarried`, choice of kernels, no direction pages for such scenes, star box a galaxy; star map of uneven discs |
| `engine/volume/gas.ts` | The uneven pass in place of the copy; heights of the torn layer |
| `procedural.ts` | `carriedGas` at placement, `withFrame`, `unevenPoints` |
| `makers/galaxy/scene/galaxy-spec.ts` | `displacedParts`, `groupScene` |
| `makers/galaxy/scene/deformation.ts`, `makers/galaxy/scene/placement.ts` | `starsStay`; a map may name its own place |
| `makers/galaxy/sim/merger-sim.ts` | Two functions exported |
| `makers/galaxy/subsystems/galaxy-field.ts` | Warp, arms and table of an uneven disc |
| `makers/galaxy/physics/gas/gas-field.ts`, `disc-structure.ts`, `makers/galaxy/physics/dust/gas-compute.ts` | Clump strength and bar lanes by `uneven` |
| `session/renderer-session.ts`, `makers/galaxy/sim/merger-time.ts` | Play moves the moment of a group and of a ring |
| `docs/gpu-work.json`, `tools/universe/sky-view.mjs`, `tools/validate-wgsl.mjs` | The new pass; `--frames`, `--count`, longer slices for the light on dust; the carried march |
| `makers/galaxy/types.ts`, `export.ts`, `ui/schema.ts`, `renderer.ts` | Settings, links, controls; one shader source |

## Errors

Kernels that do not compile leave the discs at rest and say so once. A field that would not fit its bricks is laid with wider cells. After a lost or refused texture the bricks are written again from memory. The march's loops are the old ones; the new code has none without a bound.


## Next

1. Look at it on a graphics card and time it.
2. Glowing regions with maps in carried galaxies: today they shine as smooth gas and as packets, not as nebulae with fronts.
3. Light on the dust of a tail: today that of the table's edge, so far tails are lit by the core's falloff.
4. Parcels laid down on the graphics card, so that a merger's timeline plays smoothly.
5. Two origins a texel where two sheets cross; a third to a half of the gas is loose in a torn merger.
6. Neighbours of catalogue galaxies as the cause of `uneven`.

## Sent back at the join (24 December 2026)

Joined at 02c387adf. Points 1 to 3 are done since; what was done stands with each. Nothing here held the join up; each belongs in a later commit of this port.

1. **A group stops the page.** MEASURED on the shared Mac with `buildGalaxyScene`: three galaxies take .4 s at 600 Myr and 2.1 s at 3000; four take .7 s and 3.2 s. The catalogue worker does that work, but `camera-starfield.ts` builds the same scene again on the page's own thread, when the camera comes near the stars. Hand the finished maps over from the worker, or work out `groupFlow` in slices. **Done:** the worker hands the tides over with the scene (`groupTides`, `takeTides`), and the page makes the same scene from them.
2. **Stars near the eye in a group.** `camera-starfield.ts` takes the density of a whole scene for mergers and for `placements` (`isDynamicalMergerEnabled(...) || placements`). Say in a test that groups, rings, polar rings and jellyfish get theirs too. **Done:** `isComposed` is the one question all of them ask; it was a fault, their resolved stars stood in the disc at rest. Test in `group.test.ts`.
3. **Playing a group** works the whole tide out anew at every step, so it gets slower with age. Keep the state of the last moment and go on from there. **Done:** a disc's state is kept every 300 Myr and at the last moment, 130 KB each, and the next moment goes on from there to the same numbers (test).
4. **Exact text.** `carried-wgsl.ts` and `withUneven` find their places in shared shaders by exact text. The split of the march (`docs/modules.md`, H2) turns those places into marked lines; `tests/unit/carried.test.ts` is one of its checks. Add no further ones.
5. **Pictures.** Ellipticals, rings, polar rings, jellyfish and mergers look different after this join. They need OLD | NEW from a graphics card before they are published.
6. Closure pages and the far sky are left out while a scene carries gas, because `cl_build` is compiled without it.
7. **What a slight ring or wind costs.** From a strength of 0.001 on, a polar ring or a collision makes a scene of two galaxies, and any of the three gets the gas model. MEASURED: such a catalogue took 20 to 30 ms before the join, and takes .5 to 1.6 s now, as every other galaxy with gas does. So a slider that leaves 0 waits about a second once. The ring takes 24 % of the light at full strength; `bulge` is the share of the host's own mass, not of host and ring together (`tests/unit/stellar-continuity.test.ts`).
