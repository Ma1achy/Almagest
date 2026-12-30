# waterside

## Found first
Most of this job was already in the repository, translated by an earlier job, and was not ported again:
- `src/makers/land/local-ground/rivers` (Rust, `rivers.wasm`): the whole of cloud/rivers-lakes, with every view named in the job except light/noon, moon-bog and mangrove. Its own test holds stones and current to the old program (`RIVERS_OLD=folder cargo test`); that test was not run here (no folder of old numbers).
- `src/makers/land/local-ground/niches`: a bog with pools, hummocks and bog moss.

What was missing: an answer about a river on any world, from its own flow, fall, pull and liquid. This branch adds that for width, depth, speed, bed, stones and wetness. It draws nothing new.

## Old and new
Differences are relative (absolute below 1), against numbers written by the Rust of `local-ground/rivers` (`tests/unit/makers/land/waters/channel-old.json`).

| Old | New place (`src/makers/land/waters/`) | Same or changed | Largest difference |
|---|---|---|---|
| hydro.rs ferguson, speed, width, Hydro::wide, moves, braids, bed kinds | channel/hydraulics.ts | same (32-bit to 64-bit) | 4e-7 |
| course.rs space, ease, bends with cut loops | channel/course.ts | same | 1.4e-3 (bends, 60 steps) |
| course.rs Course::new, near, share | channel/course.ts | same | 1.3e-5 |
| stretch.rs fall, level, base, turf, drift | channel/section.ts | same; outside the course level is `undefined`, not -1e9 | 9e-6 |
| stretch.rs placing of bed stones (keep, size) | channel/section.ts `bedStones` | changed: width taken at the place, not at the middle of one picture | not compared |
| paint.rs wet band of 0.1 m | channel/section.ts `wetness` | changed: without its noise | not compared |
| Stuff records of lowland, gravel, peat, torrent | channel/banks-of-slope.ts | changed: one record, chosen and blended by slope instead of by name (blend is mine) | at the four slopes, the old record |
| course hashed noise | `terrain/lava-places/noise.ts` hash, gradientNoise2D | reused | |

The level, bed and turf comparison is on one stretch of 120 places with no cut-off lakes; the lake dishes are carried over and not compared.

## What works, and how to ask
`waters` face, `channelAt(spot)`: the nearest river of the world's own network, also outside its water: level, signed distance across, width, mean depth, speed, Froude, slope, bed kind, d84, middle stone, largest stone moved, braided, height over the water, wetness. Fails with `nothing-there` where the world has no river near. `tests/unit/makers/land/waters/channel-worlds.test.ts` prints it for ten made-up river networks (different pull, liquid, flow, slope). These are not ten generated planets.

## Checks
- New and existing waters tests: 41 pass.
- `tsc`: 3 errors, the same 3 as on the base branch. `rules`: the same counts with and without this change (27 new places on the base). `promises`, `validate:wgsl`, `help`: run, clean.
- `dead`, `slop`, `comments`, `switches`, `private` tests: one failure, in `engine/simulate/settlements/life-history.ts`, not touched here. The whole unit suite was not checked.
- No pictures made or compared. Nothing drawn has changed.

## Left
- Nothing calls `channelAt` yet: not the ground, not the drawn river, not placing. The live page shows no change.
- `section.ts`, `bends` and `bedStones` are not fed from a world's rivers yet: the ground is not cut to them.
- Two river laws disagree. `waters/rivers/inland.ts` has width 4.8 Q^0.5, depth 0.33 Q^0.38, no gravity. `channelAt` keeps that width and gives depth and speed by the old Ferguson law, so its depth differs from the water reading's. One should go; changing inland changes every world's water.
- `channel/` and the Rust crate now hold the same laws twice (the wasm target is not installed, so the crate could not be rebuilt with new doors).
- Flow map for any world (current between boulders), lakes' shelves and pools for any world, reed belts by depth, mud as its own number, wood and meadow along a river from the air: not done.
- Mist over cold water: not done. `standing-mist` still takes its mist from named places; the old code had recorded amounts per place and no law from water and air warmth.

## Needs
- `rustup target add wasm32-unknown-unknown` in the environment, to give the Rust crate doors for worlds instead of a second copy.
- Somebody to choose the one river law (see Left).

## Look at
- `terrain/lava-places/noise.ts` `bit` is not the `bit` of the old pat.rs or of `stream_bit` in `kinds/land/planet/living/stream/index.wgsl`; lava places may not match their source. `course.ts` uses the old one.

## Gone
Nothing removed. In `inland.ts` the nearest-segment arithmetic moved into `riverSegment`, shared with the new `nearestRiver`.
