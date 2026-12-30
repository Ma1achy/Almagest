# Alien seas, ported

Old: `cloud/alien-seas-2` (289eefe), with `cloud/alien-seas` and `cloud/ocean-world` where named. Built and run natively; numbers dumped from it.

**Short.** The repository already held a translation of the generator (`src/makers/life/alien-seas/rust`). It is faithful: shapes, placing, poses and colours of six seas match the old program. New here: each swimmer's place as a closed form of time. **The live page does not move yet**: `core.wasm` could not be rebuilt, and nothing I found reads `Kind.joints`.

## Old against new

"Difference" is the largest found, relative to the old value.

| Old function | New place (under `src/makers/life/alien-seas/rust/planet-ocean/src`) | Same or changed | Difference |
|---|---|---|---|
| `seas.rs` `Make::fill`, `moment` | `alien/seas.rs`, `alien/seas/dive.rs` | same | 5.2e-7 (six views, six dates, 720 points) |
| `seas.rs` places and hours | `alien/seas/sea_places.rs` | same | as above |
| `fauna.rs` `Track`, `Hunt`, `member` | `alien/fauna/ways.rs` | same, moved | 0 |
| `fauna.rs` `group`, `great`, hunters, drifters (poses) | `alien/fauna/ways.rs` `Way::at`, `Stance::place`; `fauna.rs` calls them | same law, now also answers for any time (`swim`) | 0 bit for bit against a whole remake, to 30 s |
| `fauna.rs` `riders` | `alien/fauna.rs`, `Swimmer::Rider` | **changed in time**: riders stay where they were set on the skin | 0 at set-out; to 27 m later |
| `body.rs`, `grow.rs`, `reef.rs`, `stand.rs`, `land.rs`, `life.rs`, `mesh.rs` | `alien/fauna/body.rs`, `alien/growth/*`, `alien/land.rs`, `alien/mesh.rs` | same | counts equal, corner sums 5e-7 |
| tissue colours | `alien/growth/life.rs` | same | 1.4e-8 in three bands |
| `../life-core/sea.ts` | `src/makers/life/alien/genomes/sea.ts` | used as found | not measured apart |

The same from the `core.wasm` the page loads (error 1 px, the scene's own moment): counts equal; colours within 1e-4; copies' poses within 1e-3 (`tests/unit/makers/life/alien-seas/poses.test.ts`).

Where new differs from old on purpose: the old program set the sea out anew at every moment. On the giant, schools changed places as the sifter moved, and its riders were picked again on each new body, so both jumped between frames. `swim` keeps what was set out.

## Against what was there

| The job's item | On the page today |
|---|---|
| Giants with riders, shoals, bells, drifters, many-legged swimmers | same shapes and places; **missing** motion, stroke poses, pulsing |
| Branching stands, baskets, tube fields, hanging gardens | same; **missing** sway |
| Chimneys | ground and tubes same; **missing** plumes (the floor's vent list is not handed out) |
| Ice from below | roof net same; **missing** cracks, brash, brown algae in the ice (`dive/trace.rs` `ice_from_below`, a CPU tracer only) |
| Sea colour from what floats | water-ported's; not looked at |
| Living light | lamps **weaker**: they stand still, cast no store of soft light and have no shadows |
| Marks on skin | **weaker**: `core.ts` `dressed` drops the resting points, so marks would slide on a bending body |
| Daily climb, hour of day | **missing** (only the three named hours) |
| Film `clips/dive` | **missing**. It was nine places joined by fades, which this engine does not do |
| `src/makers/life/fauna/plans` | land animals; the seas share the flesh crate `fauna/cast/rust/animals` only |
| `src/kinds/life/sea-life/scenes.ts` | same, unchanged; still switches on two names (`hoops`, `hand apron porter`) for reference picture paths |

## What works and how to ask

- `swim(&life.swimmers, seconds)` gives (copy index, place) for each swimmer, `seconds` counted from the scene's own moment.
- `cd src/makers/life/alien-seas/rust/planet-ocean && cargo test --release --test dates -- --nocapture` (about 6 minutes; `VIEW=ice` for one).
- `npx vitest run tests/unit/makers/life/alien-seas/poses.test.ts`.

## Checks

`npm run validate:wgsl`, `npm run promises` and `almagest.mjs help` pass. `npm run rules` still reports 27 new places and `tsc` 3 errors, none in these files. The crate's own tests have 3 failures, the same without this branch.

## Left

- A door for `swim` in `rust/src/door.rs` and its call from the page (not written: it cannot be tried here).
- Stroke poses, sway, climb by hour. Step 4 (cleaning: kinds as records, no switches on names inside the generator) is **not done**: the Rust still chooses by zone and name.
- Drifters of the climbing layer swim straight on for ever; over hours they leave the scene. It needs a rule.
- Pictures: **none drawn or compared**.

## Needs

- The `wasm32-unknown-unknown` Rust target, then `node tools/build/wasm.mjs src/makers/life/alien-seas/rust`. It is not installed here and was not added (packages only from the lock file). Until then `core.wasm` is one step behind its source; no existing answer differs.
- things-drawn: a reader of `Kind.joints`; a way to step through 24 stroke poses per swimmer; sway of rooted copies; thin jelly; living light; ice from below.
- water-ported: plumes, milk, strata, the brine lake's waves.
- life-placed: nothing new.

## Look at

- Riders: is staying put right, or should they follow the bending skin?
- `dates.rs` uses `fine 1.0` as the old picture tool did; the page's door uses `fine 0.5`, which gives other ground heights (and, on the twilight slope, 58 fewer copies).

## Gone

Nothing. `Track`, `Hunt` and `member` moved from `fauna.rs` to `fauna/ways.rs`.
