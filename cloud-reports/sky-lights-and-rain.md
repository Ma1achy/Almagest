# Sky lights, rain, snow, fire

## What works

Ask at a latitude and longitude of a world, at any date:

    node tools/cli/almagest.mjs happenings next rainbow --on twin --lat 0 --lon 0 --address '10/297/449/222/0>11/1405/-1/2/0>A3'
    node tools/cli/almagest.mjs happenings span day --on twin --lat 40 --lon 0 --address ...
    node tools/cli/almagest.mjs happenings why aurora --on twin --address ...

(`next rainbow` was run through the command line. The other two forms were not; the same laws are tested through the face.)

| Kinds | From |
|---|---|
| rain, drizzle, freezing-rain, snowfall, sleet, hail, virga, shelf-cloud, dust-wall, whirlwind, lightning | the weather of the hour |
| rainbow, second-bow, fog-bow, glory, corona, halo, far-halo, sun-dogs, sun-pillar, zenith-arc, green-flash, mirage, night-shining-cloud | drops, ice and air of the weather, the sun's height |
| snow-lying, wet-ground, flood (water standing), landslide, frost, dew, settled-dust | the weather of the 30 days before |
| fire, burn-scar | lightning on dry plants, spread by each hour's wind; ash and regrowth |
| aurora, airglow | the world's own oval about its magnetic axis, in dark and clear hours |

They are happenings of the same form as quakes, eruptions and storms.

Proof (`tests/unit/makers/shared/happenings/sky-and-ground.test.ts`), seed 1, worlds found by search:
- `10/297/449/222/0>11/1405/-1/2/0>A3`: rain, rainbow, halo, lightning, aurora, snow that lies and is gone within three days.
- `10/297/449/222/0>13/5632/0/0/1500>A5`: a fire from a stroke to a scar that takes more than a year to come back.

## Old and new

| Old | New | Same or changed |
|---|---|---|
| planet-weather `drops.rs` `Fluid::bow`, its refractive indices | `local-ground/effects/air-optics.ts` `bowAngleDeg`, `LIQUID_INDEX` | same to 9 decimals, water and methane |
| planet-weather `wet.rs` `after`, `soak_of`, ROCK, SOIL, SAND | `effects/lying.ts` `stepLying`, `seenOn`, `MEMORY` | same numbers; now stepped hour by hour, so a changing rain works |
| planet-weather `wet.rs` `Hollows` | `effects/hollows.ts` | same: wet cells, held water and levels on a test ground |
| planet-weather `lying.rs` `settle` | `effects/lying.ts` `liesOnSlope` | the slope share only; drifts and smoothing not carried over |
| planet-effects `optics.rs` `Warm::bend` (refractivity) | `air-optics.ts` `refractivity`, `mirageAngleDeg` | same constant; a single angle, not a ray march |
| planet-effects `state.rs` `State` typed by hand for each picture | `effects/state-at.ts` `stateAt` | changed: read from the weather and ground of any hour |
| planet-aurora oval and light | already in `makers/cosmos/magnetism` and `kinds/cosmos/aurora` | untouched |

No old wildfire code was found: `faults-and-fire` and `landforms-fire` build rock from melt. Fire spread is new (Cheney et al. 1998, Anderson 1983).

Numbers taken from the literature for the new laws (halo indices, melt rate, slide threshold, fire spread, airglow, dust settling) were typed from memory and not checked against the papers. Those marked PRIOR are choices.

## What is left

- **Nothing new is drawn.** No shader was written and no picture changed. Bows, halos, streaks, virga, shelf clouds, snow and wet on the ground, flames, smoke and scars are answered as facts only.
- Hail and sleet have no particle design; the air carries only the rain and snow it already did.
- The named pictures in `effects/index.ts` still stand. `stateAt` feeds the same laws from any hour, but nothing calls it yet.
- `airglowOf` gives lines and rayleighs; only the happening uses them. Aurora from crustal patches is told but not drawn.
- Ground events use soil, level ground (slides: a slope of 0.7) and no real terrain. `Hollows` is ported but not yet fed from terrain pages.
- Snow and water remember 30 to 40 days, counted from a 10-day mark: lasting snow is cut short, and depth can step at a mark.
- A fire is watched on a square 1.8 km across and often fills it, so its area is a floor. It gives no light or smoke yet (`shared/fire/burning.ts` can).
- Ash from eruptions is taken by `stepLying` (`ashMmH`) but no eruption feeds it.
- Halos were not compared by numbers with the old ice tables, nor rings with the old drop table.
- Hourly kinds answer at most 31 days at a time and say so beyond that.

## Needs

Changes outside this job's folders, all additions:
- `makers/land/weather/gives.ts` and `session/world-fields/weather/face.ts`: `dated(spot, moment)`.
- `makers/land/weather/sky/column.ts`, `giant-column.ts`: `groundTemperatureK` on a sample.
- `core/physics/matter/fire-weather.ts`: the fire-risk law, moved out of `biospheres/fields.ts` so two systems share it.
- `happenings/plug.ts` now reads `life`, for sea worlds; opening one takes some seconds more, longer on some worlds.

From others: particle designs for hail and sleet (`makers/shared/particles`); the march and ground shaders reading these sights, snow depth, wetness and scars.

## Checks

- `tsc --noEmit`: three errors, the same three as on `pr/bones-2` (`app/main.ts`, two tests).
- `npm run rules`: fails with 27 new places, as the base does; this branch adds none.
- `npm run validate:wgsl`, `npm run promises`, `almagest help`: pass.
- Tests run: the new ones, `local-ground`, `happenings` (but see below), weather, biospheres, particles and the check tests. Five failures in the last group are the same five as on the base.
- `happenings/face.test.ts`: its first three tests pass; "reads minds" fails here and on the base; the fourth did not finish in more than nine minutes on the base either and is not verified.
- The whole `test:unit` was not run. No graphics card: nothing was looked at on a chip.

## Look at

- Whether the sights' strengths feel right; they are shares set by judgement.
- The lightning law now answers any hour (`laws/sky-sights.ts`); the old one-hour law remains only for a weather face without `dated`.

## Gone

Nothing was removed.
