# port-early-universe: the first light, the flight to its wall, and the web of matter

25 December 2026, from `foundation-next` 6296f345. Old code: `cloud/cmb` 517aead3a and `cloud/early-universe` 37cd9cbd2, both Python. MEASURED: by the test or script named, on a 4-core server without a graphics card. **No picture has been drawn on a real card, and no frame rate was measured.**

**In one paragraph.** A black body of 2.7255 K with the seeded ripples of `fullsky.png` lies behind everything, in every band that can see it. With a distance set, or by flying there, the wall itself is marched, from 3 Gpc before it to inside the plasma. Over the finished picture four labelled views can be laid: the map in false colours (camera or whole-sky oval, with polarisation), the web of matter with its hot gas and the engine's own galaxies, the flight outward, and a first galaxy in the bubble it has cleared.

## What was ported

| Thing | Old files | How | Proof and tolerance | Still missing | Picture job |
|---|---|---|---|---|---|
| Expansion, recombination, waves in the plasma | `background.py`, `boltzmann.py` | kept as a table (`src/kinds/early/tables.bin`, 478 kB, and `far.json`, 24 kB), made by the unchanged files in `tools/objects/cmb/` | `early.test.ts` makes it again and compares: rows 1e-5, products of the two factors 1e-3. Skipped where numpy, scipy or numba is absent | | |
| Seeded field, line-of-sight sums | `field.py`, `sky.py` | by line, Rust to WASM (`src/early/core/field.rs`) | against the old program: 5e-5 of the rms at worst (temperature, potential of polarisation, bending) | | |
| Whole sky: random fine part, bending | `sphere.py`, `sheets.py` | by line (`sphere.rs`, `rng.rs`: numpy's own random numbers) | points of the old map to 4e-6 of the rms; `fullsky.png` redrawn by the real shader in a software browser correlates at 0.998 | first rings at the poles: up to 10 % of the rms off | 1 |
| Polarisation | `sheets.py` | by line on the patch, in curved coordinates on the rings | same Q and U as the old patch code; rings against the flat law to 1 % | the picture of the texture was not compared; the whole-sky map uses bands 0 to 5, the patch 0 to 7 | 2 |
| Sun's motion | `views.py`, `test_cmb.py` | exact formula | 3.362 mK | aberration of the pattern | |
| Clusters in front | `cluster.py` | by line (`cluster.rs`) | 1e-5 of each value; spectrum 1e-6 | the X-ray view; the catalogue's own clusters cast no shadow yet | 3 |
| The layer: slab | `layer.py` bake | by line (`layer.rs`) | 2e-6 of the rms | | |
| The layer: march | `layer.py` view | by line, WGSL (`first-light.wgsl`) | run in the software browser on the old slab, 40 x 24 rays at 300, 110 and 12 Mpc: ln(light) differs by 0.0003 to 0.0016 rms, 0.007 at worst, where the picture itself spreads by 0.6 to 1.2 | views along the layer (`skim.png`) | 4 to 8 |
| Flight path to the wall | `views.py` clip | by line (`approachWay`) | 1e-5 | the clip itself | 9 |
| Matter of the web | `web_view.py` | the splat by line in WGSL (`early-web.wgsl`); matter from the engine's field | same input to both: correlation 0.998 (matter) and 0.999 (heat), means within 0.7 %, 4 to 6 % rms | | 10 to 12 |
| Galaxies on the web | `web_view.py` | the stamps by line; the galaxies are the engine's | looked at only | at speed they are lines (`draw_streaks`, `_lines`): each a strip with the light the old steps lay down, one point wide at 1280 | 10 to 12 |
| Flight outward | `flight.py` | by line: `kinds/early/flight.ts`, `kinds/early/dark.ts`, `early-dark.wgsl` | way 1e-4, speed, melt, five lines, dark field and four dark frames (`early-flight.test.ts`) | the opening dissolves in light, not in finished picture; the glare of the old film round the lines | 13, 25 |
| Infrared deep field | `scenes.py` `_deep`, `lightcone.py` | `kinds/early/deep.ts`, `kinds/early/beam.ts`; the galaxies are the engine's own on its light cone, not the old list | place, size, turn, light by hand (`early-deep.test.ts`) | galaxies under 2 nJy or so; the blur by band is one least size; bands are single wavelengths; clumps go by the engine's kind of galaxy | 26 |
| By eye and by camera | `scenes.py` `_eye` | by line: `setUp` with a redshift, `through` | set-ups of all twelve pictures 1e-4 (`early.test.ts`) | shown one at a time, not as a row | 27 |
| First galaxy in its bubble | `glow_view.py`, `scenes.py` | block and fronts in the workers, march in WGSL (`first-gas.wgsl`) | block within 5 % of the rms, fronts within one step of the old walk; march on the old block and fronts, 320 x 180: means within 5e-5, correlation 0.999, 5 % rms from another random start | galaxies in the bubble are not drawn; its light comes from the old program's count of photons, not from the engine's galaxies there | 14 |
| First star, first stars, first explosion, quasar in its halo | `scenes.py` (`_first_wide`, `_first_near`, `_quasar`), `glow_view.py` | the bubble's maker, shader and class, now one for all five (`first-gas-view.ts`, `LIT`); stars and quasar with the wings of `film.py`'s glare; the numbers of chance and the exposures as data (`lit-gas.json`, `tools/early/lit-numbers.py`) | the light's reach equal to 2e-8 (first stars), 1.3e-3 (first star), 0 (quasar, before its edge is blurred); block of the first star within 2 % of the rms, of the quasar 5 %. **The marches with a cloud, a shell, cones and three layers were not run** | glare of the gas itself (5 % of its light) is not spread | 15 to 18 |
| Early galaxies from near by: clumpy disc, thick disc, dusty giant, compact starburst, blue dwarf; one galaxy at ten ages | `galaxy_view.py`, `light.py`, `galaxies.py` (`hash01`), `scenes.py` (`_close`, `_ages`) | by line: numbers of a record `young.ts`, march `young.wgsl`; drawn by the same class as the lit gas. The records are those the old program found (`young.json`); `setUp` takes any | shape, clumps, integrals, colours, dust, clusters and densities equal to the old ones' seven figures; optical depth to the nucleus 1e-4. **The shader's march was never run** | the search among seeded galaxies (`find`, `life`): the engine's own census has other records; glare of the smooth light | 19 to 24 |
| When a place is cleared | `gas.py`, `bubble_clock.json` | by line (`clearedAt`) | 2e-3 | tested, but **no picture uses it** | |

Not ported: `foreground.py` (a stand-in for a galaxy in front: the engine's own galaxy takes its place, so `fullsky-galaxy.png` and `bands.png` have no like here), `ages.png`, the instruments' beams and noise.

## What does not agree

1. **Seeds.** The universe is seed 1. `fullsky.png` and every old picture of the first light are seed 7. The job asked for the same map, so seed 7 is the default (`firstLightSeed` changes it). The hash, lattices and windows are the same, but the matter that ripples the wall is therefore not the matter that the galaxies grow from.
2. **Place.** The old map is seen from the zero of the field, the engine's usual home lies 290 Mpc from it. The map is drawn as home's.
3. **Strength.** The solver gives sigma 8 = 0.823, the engine uses 0.8102: ripples are 1.6 % stronger. Not rescaled.
4. **Knots of the web.** The old program's haloes and the engine's differ in number (another barrier). The engine's haloes gather the gas here, so `web_z0.png` comes back with the same thread in the same place, but its knots and small galaxies are not the same one by one.
5. **Hand.** In the engine's camera, right times down points back at the eye (`cameraRotationMatrix`), as in the old pictures of the wall and the patch: those can be held side by side. The old whole-sky oval and the old web have the other hand; `'oval'`, `'picture'` and `'flight'` keep it, `'here'` has the engine's.
6. **Developing.** The wall passes through the engine's camera and film, not `eye.py`'s glare and curve. The colour will differ from `approach.png`.

## Decisions

- **Drawn at a chosen wavelength only.** Cameras with bands of their own take the mean of the sky out of what they measure, so their pictures do not change. On the flight the wall is there in every band that sees it.
- **Contrast 1 is the default** and looks perfectly even; the interface says so. The contrasts written on `approach.png` are in `pictureGain`.
- **The four views lie over the finished picture,** like the view of dark matter: they are labelled, not light. The first light itself is added under the dust by the sky's shader, and bent where the deep field is.
- **With `firstLightMatched` the mean sky has the brightness of a galaxy's disc** (20 mag a square arcsecond): its true one is black or blinding. The old pictures were each developed to their own median.
- A galaxy's dust is not yet warmed by the first light.

## Memory and time

| Piece | On the card | |
|---|---|---|
| First light, seen from home | 11 MB; polarisation 19, patch 4, cluster 2 more; plane 23 MB at 3024 x 1890 | given back when no band shows it |
| The slab near the wall | 22 to 66 MB | one at a time |
| Web | 82 MB at 3024 x 1890; blocks in ordinary memory, 0.5 MB each, 800 at most | given back when switched off |
| Bubble | 43 MB | given back when switched off |

All of it is given back when the card runs short. Each piece of work goes to the card in a submit of its own (`docs/gpu-work.json`).

**The first view is slow.** MEASURED in one thread of WASM: a piece of the whole sky (30 by 15 degrees) 87 s, a part of the slab 16 s; in four processes, the 622 blocks of `web_z0` about 5 minutes. Only what is in view is made, the middle first. Pieces of the first light are kept between visits; blocks of the web are not. With no answer yet a piece shows the even mean.

The report came without its list of checks.

## Picture jobs

For a real card, 1920 x 1080. "Along the axis" is the direction (1, .3, .2) of the universe's axes, up `frameFor(AXIS)[1]`. Settings are fields of the observation; old pictures are on `cloud/cmb-images` and `cloud/early-universe-images`.

| # | Settings | Camera | Old picture |
|---|---|---|---|
| 1 | `firstLightSheet: 'oval'` | any | `fullsky.png` |
| 2 | `firstLightSheet: 'camera'`, `firstLightPatch`, `firstLightPolarised`, `firstLightLimit: 300` | along the axis, 15.7 degrees wide | `patch.png`, `patch-polarised.png` |
| 3 | the same with `firstLightCluster`, `firstLightLimit: 420`, chosen wavelength 10, 3.3, 2, 1.38, 1.07 mm | along the axis, 32 minutes wide | `cluster.png` |
| 4 | `firstLightToGo: 1200`, `firstLightGain: 3801`, `firstLightMatched: 2700` | along the axis, 60 degrees wide | `wall-1200.png` |
| 5 | 300, 5409, 2700 | the same | `wall-300.png` |
| 6 | 110, 4750, 2700 | the same | `wall-110.png` |
| 7 | 12, 9000, 2812 | turned by .2 and .1 radians, 85 degrees wide | `inside.png` |
| 8 | 300 with `firstLightGain` 1, 100, 700, 3000 | as 5 | `true-contrast.png` |
| 9 | the 264 distances of `approachWay()`, contrast `pictureGain`, matched 2700 | as 5 | `approach.mp4`, `approach.png` |
| 10 | `web: 'picture'` | its own | `web_z0.png` |
| 11 | the same, `webRedshift` 1, 3, 6, 12 | its own | `web_z1`, `z3`, `z6`, `z12` |
| 12 | `web: 'here'`, `universeSky` | from the usual home | none |
| 13 | `web: 'flight'`, `webGone` from `flightWay()` | its own | `flight.mp4` |
| 14 | `web: 'bubble'` | its own | `first_galaxy_bubble.png` |
| 15 | `web: 'first-star'` | its own | `first_star_wide.png` |
| 16 | `web: 'first-stars'` | its own | `first_stars_near.png` |
| 17 | `web: 'first-explosion'` | its own | `first_explosion.png` |
| 18 | `web: 'quasar'` | its own | `quasar_halo.png` |
| 19 | `web: 'clumpy-disc'` | its own | `clumpy_disc.png` |
| 20 | `web: 'thick-disc'` | its own | `thick_disc.png` |
| 21 | `web: 'dusty-giant'` | its own | `dusty_giant.png` |
| 22 | `web: 'compact-starburst'` | its own | `compact_starburst.png` |
| 23 | `web: 'blue-dwarf'` | its own | `blue_dwarf.png` |
| 24 | `web: 'one-galaxy'`, `webAge` .45, .75, 1.2, 1.8, 2.6, 3.8, 5.5, 8, 10.8, 13.7 | its own | `one_galaxy_ten_ages.png` |
| 25 | `web: 'flight'`, `webMoment` in seconds: -3.4, -1, 0, 6, 8 (at speed), 30.4 (into the dark), 32, 35, 38.2 | its own | `flight.mp4` at 3.5 s more: 0.1, 2.5, 3.5, 9.5, 11.5, 33.9, 35.5, 38.5, 41.7 |
| 26 | `web: 'deep-field'`; the first time about a hundred pieces of work of 30 to 60 s, in all workers | its own | `deep_field.png`: numbers, sizes, colours, grain; other galaxies than the old ones |
| 27 | `web: 'by-eye'` and `'by-camera'`, `webRedshift` .2, .8, 1.6, 3, 5, 8 | its own | `eye_and_camera.png`, upper and lower row |

Tools: `tools/early/look.mjs` and `web.mjs` run the shaders on numbers of the old programs, `gas.mjs` the bubble's, `web-picture.mjs` draws the web without the page, `fixtures.py` makes the tests' numbers, `build.mjs` builds the core.
