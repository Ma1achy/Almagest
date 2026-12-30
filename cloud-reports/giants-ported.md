# Giants ported

## What works and how to ask

`fall ADDRESS LAT LON [BAR]` on any gas or ice giant, without graphics. Example:

    node tools/cli/almagest.mjs fall "10/273/448/247/0>10/559/-1/0/27>AB1" 20 40 3

- Decks by pressure and heat from the planet's own metals: ammonium hydrosulphide, water, methane, ammonia, hydrogen sulphide, rock salts, silicates and iron, with depth, grain size, scattering and updraught.
- With a pressure: `there` (cloud and falling rain per metre, scattering and absorption in red, green and blue, the gas's own heat, which deck) and `cloud` (the march's medium between two heights). Their amounts are read from the same map the orbit shader reads.
- Without a pressure: the fall from 0.1 bar to where no solid holds.

**No giant is drawn.** Nothing in this tree imports `livingPart` (`kinds/land/planet/living/compose.ts`), so the orbit shader reaches no host, and no march asks the new medium for pictures.

## Live chain

    session tool registry  -> giants/fall/plug.ts      the verb
    giants/fall/verb.ts    -> giants/profile.ts        record of the planet (seeded or designed)
                           -> giants/look.ts mapOwn    the map of its kind (maps/*.map)
                           -> giants/fall/fall.ts, descent.ts
                           -> giants/deep/medium.ts    one place, any height
    deep/medium.ts         -> deep/stack.ts            air and decks (makers/land/weather/giant-decks.ts)
                           -> deep/amounts.ts          map to amounts of cloud
                           -> deep/shape.ts, cloud.ts, towers.ts, grain.ts
                           -> makers/land/weather/giants.ts  storms by the clock

## Proof

Old and new from orbit. No picture was drawn: no graphics card and no `naga`. What can be compared is equal:

| | Difference from `old/giants-join` |
|---|---|
| maps of ten kinds, columns of light, five close pieces (16 files) | 0 bytes |
| orbit shader, comments and spacing stripped | 0 lines |

So six giants of six kinds (jupiter, saturn, neptune, uranus, hot, puffy maps) are unchanged as data and as law, and unproven as pictures.

One descent at eight heights, Jupiter, old `model.py` / new:

| bar | K | km | gas sight in green, km |
|---|---|---|---|
| 0.6 | 144 / 145 | 11.5 / 12.1 | 1526 / 1376 |
| 1.1 | 171 / 173 | -2.3 / -2.5 | 989 / 892 |
| 3.5 | 242 / 240 | -36.8 / -38.2 | 440 / 390 |
| 8 | 310 / 304 | -69.8 / -72.1 | 246 / 216 |
| 22 | 420 / 406 | -123.2 / -126.1 | 120 / 105 |
| 40 | 502 / 482 | -163.3 / -166.1 | 77 / 69 |
| 110 | 680 / 644 | -249.8 / -251.5 | 24 / 33 |
| 160 | 761 / 716 | -289.1 / -290.0 | 9 / 25 |

| Jupiter deck | bar | K | km | thick, km | optical depth |
|---|---|---|---|---|---|
| ammonia | 0.73 / 0.69 | 151 / 151 | 7.2 / 8.9 | 11.5 / 11.9 | 15.8 / 15.7 |
| ammonium hydrosulphide | 2.46 / 2.52 | 217 / 219 | -25.0 / -26.8 | 16.5 / 17.2 | 27.6 / 28.3 |
| water | 6.18 / 6.61 | 287 / 288 | -58.6 / -63.6 | 21.7 / 22.6 | 26.0 / 27.0 |

The cloud laws against the old Rust, on the old noise (`tests/unit/kinds/land/planet/giants/volume.test.ts`): columns within 0.0002 km, towers within 0.00001 radii, 2160 voxels within half a byte step of 255.

Cloud bases against the old `decks.py` on six planets: within 3 % (the old grid and the fixture's thinning), optical depths within 5 %.

## Old function | new place | same or changed

| Old | New | |
|---|---|---|
| `decks.py` ICE, ROCK, NH4SH, `bases` | `makers/land/weather/giant-decks.ts` | same curves; base by halving, not last of 1400 pressures |
| `model.py` `_decks`, STUFF, ROCKX, HELD | `giant-decks.ts` `cloudDecks` | same; Mie answers tabulated in three colours |
| `decks.py` `profile` | not carried | the engine's own warmth law stays |
| `volume.rs` `band`, `column` | `deep/shape.ts` | same |
| `volume.rs` `build`: voxel, rain, shreds, small storms | `deep/cloud.ts` | same; asked at a point, not filled into blocks |
| `volume.rs` `inside`, `plumes` | `deep/towers.ts` | `inside` same; towers stand on the record's storms, not on a grid of 84 units, and are drawn by the engine's seeded draws |
| `noise.rs` `n2`, `pn` | `deep/grain.ts` | changed: the engine's noise, scaled by 0.92 to the old spread |
| `scene.py` `amounts` | `deep/amounts.ts` | changed: cloud, dye and clearings read back from the map; fresh storms are not in the map and are left to the towers |
| `scene.py` `Scene` (tower deck, unit of length) | `deep/medium.ts` | same rules |
| `model.py` gas | `fall/light.ts` `gasPerM` | changed: Rayleigh and methane only |

Removed as duplicate: the fall's own copy of the warmth below 100 bar, now `giantWarmthAtBar` in `giant-mean.ts`.

## Mended on the way

- Decks of cold worlds were lost: the warmth law stops at 100 bar, so the search saw cold gas at 1000 bar and called it wet all the way down.
- The fall compared its hydrostatic heights with deck heights from an isothermal law. Both now come from the same levels.
- `fall` could not read a map without graphics.

## What is left

- Each giant still wears the map of its kind. Seed, spin, warmth and age change its record (jets, storms, metals, decks) but not its picture: the flows are solved ahead per kind.
- Drawing: the march has to ask `giantMedium`, and the orbit shader has to be given a host. No picture of bands, jets, poles, crescents, night sides or the way down was looked at.
- Lightning in the medium, rings and ring shadow on the deep, sunlight carried into the deep by the medium itself, sodium and potassium, hydrogen's collisions (at 160 bar the new gas sees 25 km where the old saw 9).
- The fall's light and sight still use the mean decks, not the medium at that spot.
- The map is read unturned (`band.x` = 0): nothing in this tree sets the turn.
- The CPU cost of `giantPlaceAt` was not measured.

## Needs

- `engine/render/volume/clouds/gives.ts`: `Medium` has no emission, no colour of scattering and no phase. `DeepSample` carries them; the march cannot take them.
- `kinds/land/weather/columns/profile.ts`: for a giant, take `giantPlaceAt` and `giantMedium` in place of the sheets built in `makers/land/weather/giant-column.ts` (fixed 8 km decks of 12 per km).
- A host for `livingPart`, or its successor, to draw the ball.
- `naga` in the environment, to draw WGSL on the processor.

## Look at

- Touched outside the given files: `makers/land/weather/giant-decks.ts` (new, split from `giants.ts`), `giant-mean.ts` (one law), `records.ts` (one optional field, `metals`), tests.
- A new folder, `giants/deep`. Nobody was there to ask.
- `metals` per kind is from the old `decks.py` (spinner is a choice of 3); a seeded planet varies it by a factor of up to 1.8 either way.
- The carried cloud law does not keep its mean over footprints: Jupiter's mean depth is about 72 at 200 m, 107 at 2 km and 63 at 200 km. The old was checked only up to a few km.
- `tests/unit/kinds/land/weather/landfall.test.ts` runs past its 120 s limit, as it does on `pr/bones-2`.
- `npm run rules` (156 places against 129 on the list) and `tsc` (3 errors) fail exactly as on `pr/bones-2`, none of it from this work. `validate:wgsl`, `promises` and `help` pass.

## Gone

Nothing of the old work was deleted.
