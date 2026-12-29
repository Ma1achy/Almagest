# Port: discs in which planets form

Reference: `cloud/planet-discs-3`, `cloud/planet-discs-2`, `cloud/discs-systems` (photoreal/tools/objects). Held against the old programs in numbers; drawn by the whole engine in software only, small and on coarse grids; never drawn on a graphics chip.

A star whose sphere has `birth` (`body/scene.ts`) carries a disc. It is a part of the body trace (`src/photometric/body/birth/`, place `ball`), like the black hole's disc: its march writes a layer of its own, and the trace reads it between what is nearer and what is behind. One clock, one camera, one band system; no second renderer. Without such a star nothing is made or fetched.

## Things

"Blocks" are 8 x 8 texels (belts 4 x 4) that hold at least 1 % of the bright part's light. Both programs throw dice, so a part of every spread is noise of few passes. All marches compared at 120 to 240 texels wide on coarse grids, the same grid on both sides.

| Thing | Old files | How it moved | Proof and tolerance | Still missing | Picture job |
|---|---|---|---|---|---|
| Dust on the star-centred grid, nine systems | planet-discs-3 `disc.py`, `Scene.__init__`, `scenes.py`; planet-discs-2 `volume.py` | Rust core, by line (`core/src/disc.rs`, `grid.rs`, `noise.rs`); records `record.ts` | `birth.test.ts`: 300 cells of each system. Tolerance 1e-6, found 5e-9; 2e-3 for `giants`, `vortex`, `companion` (their flows are half floats here), found 8e-4 | lumps finer than the grid (off in the kept pictures) | all below |
| The finer piece of the grid about a near eye | planet-discs-3 `disc.py` (`build_wedge`, `read_wedge`), `light.py` (`zoom`), `views.py` | core (`grid.rs`, `wedge`) and by line (`read_wedge` in `march.wgsl`); where it lies follows from the eye (`wedge.ts`) | `birth-second.test.ts`: dust of 300 cells, middle 2e-4, most 1e-3; read on the processor: share 1e-6, dust 3e-4. Columns to the star, middle 1 %, one in ten over 23 % on the coarse test grid | the old pictures named each its piece; here one rule gives nearly the same. Columns are summed along the piece's own direction, not read between the grid's cells. The old piece takes 1 GB: here at most a quarter of what the engine may still take (gpu/memory-budget.ts), a quick one with an eighth of the cells before it, and none where even that is too much. It goes when the eye leaves. Minutes of work | `disc-gap-planet`, `-gap-wall`, `-gap-over`, `-surface`, `-surface-star` |
| Light scattered many times | discs-systems `transfer.py` scatter_mc; planet-discs-3 `Scene.many` | Rust core, by line, with numpy's own random numbers (`many.rs`) | 200 cells of each of eleven systems, 40,000 packets: median 1e-3, most 1e-3 (2e-2 for the three) in ln of light; found mostly 1e-7 | - | - |
| Grain optics, star with its rim, planets' light | `dust.py`, `light.py` | by line (`optics.ts`) | 1e-6; star and planets 2e-4 (constants of the engine's Planck law) | - | - |
| Heavy disc with its arms | `light.py` march | by line (`march.wgsl`) | blocks, median 1.000, 16 to 84 % .95 to 1.05 | - | `disc-heavy` |
| Star being born | the same, with envelope, streamers, cavity | the same | median .999 to 1.000, 1 to 99 % .95 to 1.03 at 4.44 / 3 / 2 um | cloud's own field of stars (`look.py` sky): the galaxy's stars stand there | `disc-young` |
| Disc boiled by a hot star, its nine neighbours, the glowing wall | `proplyd.py` | by line (`boiled.wgsl`, `boiled.ts`); the ten objects as the old program drew them | median 1.000, 1 to 99 % .98 to 1.03, whole light .1 % | infrared and longer waves (the old one had three colours of an eye only); the wall hangs in the directions the old picture saw it in | `disc-boiled` |
| Gap shared by two giants, visible and millimetre | `light.py` own_disc; planet-discs-2 `sand.py` | by line (`march.wgsl`, `sand`) | visible: median 1.001 to 1.002, 16 to 84 % .98 to 1.03; 1.25 mm: median 1.001, 16 to 84 % .996 to 1.007 | - | `disc-giants` |
| Edge-on with the solved jet | `light.py` jet, jet_at; the flow solved again here with `jets-2`, `jetrun.sh` | by line; the solved light as a file of 3 MB (`flow/jet.gz`, 8 bits, fourth root) | median 1.000, 16 to 84 % .98 to 1.02; jet's light in a slice within .6 % | - | `disc-edge-on` |
| Vortex, snow lines, companion, infall, three planets, broken | `scenes.py` | the same march | dust and light as above; median light of the march: `vortex` (21 / 12.8 / 7.7 um) .994 to 1.007, `broken` 1.002 to 1.004, `snow` .996, `infall` 1.000, `companion` 1.02 to 1.03 | `companion` is 2 to 3 % too bright all over: probably chance of few packets after its flow was rounded, not proven | `disc-vortex`, `-snow`, `-companion`, `-infall`, `-main`, `-broken` |
| Second pass: broken disc, near infrared, millimetres | planet-discs-2 `volume.py`, `light.py` | core (`second.rs`) and by line (`second` in `march.wgsl`) with its painted jet and wind | dust 1e-6 (found 5e-9); `broken-2` median 1.001 to 1.003, `main-2` at 2.2 / 1.65 / 1.22 um 1.001 to 1.004 | - | `disc-broken-2`, `disc-main-2`, `disc-millimetres` |
| The second pass's heavy disc, star being born, close views, and any disc from a 64-bit seed | planet-discs-2 `scenes.py` (`heavy`, `young`, `seeded`), `final.py`, `light.py` (lumps finer than the grid) | records by line (`record.ts`, `seeded.ts`); three more solved flows; lumps by line (`lumps` in `march.wgsl`) | dust and columns of fourteen discs 5e-9; star 2e-4; jets and winds 1e-6; mass, flow and side of ten seeds 1e-9; lumps on the processor 1.5e-4 | not marched as a whole against the old program: the march is that of `main-2`, with those lumps | `disc-heavy-2`, `-young-2`, `-gap-2`, `-surface-2`, `disc-seed-1` to `-10` and their other views |
| Debris: needle, ring off centre, clumps, zodiacal light | discs-systems `belts.py`, `sheets.py` debris | by line (`belts.wgsl`, `belts.ts`) | median 1.000; 1 to 99 % .91 to 1.08 (needle, ring), .94 to 1.06, .995 to 1.005 | - | `disc-needle`, `-off-centre`, `-clumps`, `-zodiacal` |
| One system at 10, 100 and 5,000 million years | the same; belts as `system.py` generated them (key 79) | the same | 1.25 mm at 10 million years: median 1.000, 1 to 99 % .97 to 1.02; the other two differ only by their depths and star | the maps of orbits; the generator `system.py` | `disc-age-10`, `-age-100`, `-age-5000` |
| The same system at .1 and 1 million years; a star being born, older, in an outburst | discs-systems `field.py`, `transfer.py` (`Grid`, `Thermal`, `star_columns`, `scatter_mc`, `march`, `Scene`) | the tables in the Rust core (`field.rs`), the march by line (`field.wgsl`); numbers of the five in `field.json` (`tools/birth/reference-field.py`) | `birth-field.test.ts`: densities 1e-6; warmth to chance of its packets; 240 whole rays each through the shader's own text in 32 bits on the processor, light over the old: median .9997 to 1.003, 1 to 99 % .995 to 1.010, share let through within 2e-6 | waves, arcs, tipped centres and planets' own discs of `field.py`: none of the five has one, they belong to the generator; the outburst's exposure held to that before it is the camera's | `disc-age-0.1`, `-age-1`, `disc-class-0`, `-class-1`, `disc-outburst` |

Drawn by the whole engine in software at 320 x 200 (`tools/systems/capture.mjs`): `disc-heavy`, `disc-edge-on`, `disc-boiled`, `disc-needle` stand as the old pictures do, 8 passes of 8 reached. The heavy one is grainy there: 8 rays a texel with no wider blur; the old picture had more texels under its glare. A faint small ghost of the picture lies up and left of the middle; a black hole drawn by the same tool has it too, so it is not of this port.

Proof is of numbers along rays. Not proven: how it looks through the engine's camera and film at full size, how fast it is, and that it runs on a graphics chip.

## Changed, and why

- The grid is kept as half floats of 65536 times the density. More than 1 g/cm2 an au is cut: that is a depth of ten thousand an au, and nothing is seen in it. Radii and latitudes where the law gives no dust are not kept.
- Places along a ray are told from its point nearest the star: in 32 bits an eye 20,000 au away could not tell them apart.
- A channel of many wavelengths takes its optics at their mean wavelength and its light over all of them. The old code had one wavelength a channel.
- From 100 um on, cold sand is drawn instead of warm dust, as the old code had two programs. Its beam of 3 au is made by spreading the rays, not by blurring the picture. The picture is light; the old one showed it in false colours of temperature.
- The layer keeps the root of the light in half floats, and its dice are the same in each texel every time. Light under 1e-15 of the Sun's surface at the far rim is lost.
- The star is shown at 2 % of its light (.5 % in the infrared of the second pass, not at all in belts and millimetres), as the old pictures had it behind a small screen.
- The old exposure, white balance and glare are the engine's camera now.
- The light of the boiled disc had no unit. It is set from the photons of the hot star: `boiled.ts`.
- `since`: a scene's record holds for the moment one comes to it. From then on the pattern turns, billows go on and the rim's tilt goes round by the clock, in steps of .625 years, as the old clip had it (`planet-discs-2/clip.py`). While the next step is made the last one stands.
- The two halves of the core's work are asked of a crew of workers of its own, which ends when the tables are whole: they need a block of numbers too large to go with each job of the shared queue.

## Cost

Counted, not timed on a chip. The whole grid of `heavy` is 540 x 100 x 768 cells, some 330 MB; that of `young` 640 MB; of `broken-2` and `main-2` 1 GB. A quick grid of an eighth of the cells stands first. If the card has no room for the whole one, the quick one stays. The core takes minutes on few processor cores. A layer has at most 1600 x 1600 texels, 640 while the eye moves; at rest 8 passes (48 in millimetres), one a picture, in strips of 16,384 texels.

The grid textures are made as render targets: a browser clears a texture before its first part is written, and does it for others through a buffer as large as the whole texture. In software that lost the device at 990 MB. Whether it holds on Metal is not known.

Tables of the five discs under falling gas, one core of this Mac under load: warmth 2 to 5 minutes, three bands of light 1 to 4, the rest under half a minute; four chains at a time. Rays take 25 to 410 steps.

## Tools

`node tools/birth/march.mjs OUT.f32 '{"kind":"heavy"}'` draws one disc with the engine's layer in software; `tools/birth/compare.py`, `compare-2.py`, `compare-boiled.py`, `compare-belts.py` set it beside the old programs; `reference.py`, `reference-2.py` made the numbers of the test; `pack-flows.py`, `pack-jet.py` made the files in `flow/`. `tools/systems/capture.mjs` takes `disc` in a job: the whole engine.

## Picture jobs

Every one is an entry of the scene list (`src/ui/places.ts`, `DISC_PLACES`), which sets eye and opening; 1600 x 1000 (belts 1600 x 900), wait for `partsWaited` to be false. "from pole, round, far, wide": degrees, degrees, au, au across. Bands in um where they are not the eye's.

| Scene | Camera | Bands | Old picture |
|---|---|---|---|
| `disc-heavy` | 22, 20, 20000, 420 | eye | planet-discs-3-images `kind-heavy.png` |
| `disc-young` | 68, 30, 40000, 5000 | 4.44 / 3.0 / 2.0 | `young-5000-ir.png`; eye: `young-5000.png` |
| `disc-boiled` | eye (-600, -9000, 2300), at (-420, 0, -60), 15.5 degrees across | eye | `proplyd.png` |
| `disc-giants` | 24, 20, 20000, 420 | 1250; eye | `kind-giants-mm.png`; `kind-giants.png` |
| `disc-edge-on` | 87.5, 20, 20000, 480 | eye | `visible-87.5.png` |
| `disc-main` | 35, 20, 20000, 420 | eye | `kind-main.png` |
| `disc-vortex` | 20, 20, 20000, 440 | eye | `kind-vortex.png` |
| `disc-snow` | 12, 20, 20000, 330 | eye | `kind-snow.png` |
| `disc-companion` | 28, 20, 20000, 440 | eye | `kind-companion.png` |
| `disc-infall` | 32, 20, 20000, 620 | eye | `kind-infall.png` |
| `disc-broken` | 18, 20, 20000, 460 | eye | `kind-broken.png` |
| `disc-broken-2` | 18, 0, 20000, 520 | eye | planet-discs-2-images `broken-0.png` |
| `disc-main-2` | 8, 20, 20000, 480 | 2.2 / 1.65 / 1.22 | `nir-8.png` |
| `disc-millimetres` | 50, 20, 20000, 480 | 1250 | `mm-50.png` |
| `disc-needle`, `-off-centre`, `-clumps`, `-zodiacal` | 6000 au, 89.2; 6000, 65; 5000, 35; at 1 au | eye | discs-systems-images `debris-discs.jpg`, its four parts |
| `disc-age-10`, `-age-100`, `-age-5000` | 55, 20, 839, 8.5 degrees across | eye; 1250 | `one-system-five-ages.jpg`, rows 3 to 5 |
| `disc-age-0.1`; `disc-age-1` | 55, 20, 9000, 38 degrees across; 2000, 17 degrees (millimetres: 2000, 11 degrees) | 2.2 / 1.65 / 1.25; 1250 | `one-system-five-ages.jpg`, rows 1 and 2 |
| `disc-class-0`, `-class-1`, `disc-outburst` | 68, 10, 14000, 34 degrees across, leaning by .35 | eye; 2.2 / 1.65 / 1.25 | `cradle-and-outburst.jpg` |

The scenes open in the bands one is in: those of the infrared and the millimetres must be set.

## Checks

25 December 2026, on a cloud machine with four processor cores. Types, build, naga and Chrome's compiler on all joined shader texts (187): clean. The whole unit suite found two faults of this port (a texture too many in the trace, a missing line in the table of work): both mended. Tests that ran past their time limit there were run again alone, with a longer one, and hold. Two do not pass on that machine: `soft-browser` (it finds the machine's own browser where it expects none) and `made-worlds`, one old view over its ground, which took 43 minutes against a limit of 2; this port changes nothing in either. `compile-wgsl` still reports 13 faults, the same as on `foundation-next`.

Close views, the second pass's own, and ten seeds; the eye is the scene's own:

| Scene | Old picture |
|---|---|
| `disc-gap-planet`, `disc-gap-wall`, `disc-gap-over`, `disc-surface`, `disc-surface-star` | planet-discs-3-images `gap-planet.png`, `gap-wall.png`, `gap-over.png`, `surface.png`, `surface-star.png` |
| `disc-heavy-2`, `-heavy-2-aslant`, `disc-broken-2-aslant` | planet-discs-2-images `heavy-0.png`, `heavy-1.png`, `broken-1.png` |
| `disc-young-2`, `-nearer`, `-side`; the first also at 4.44 / 3.0 / 2.0 | `young-0.png`, `young-1.png`, `young-2.png`; `young-nir.png` |
| `disc-young-2-far`, `-middle`, `-near` | `approach.png`, its three parts |
| `disc-gap-2`, `disc-surface-2` | `gap-edge.png`, `over-surface.png` |
| `disc-gap-2-outward` | none was kept |
| `disc-seed-1` to `disc-seed-10` | `seeds.png`, in its order, two a row |

`disc-broken-2` had a painted jet here that the old disc has not; it is gone. Of the boiled disc in infrared there is no old picture and no old law: nothing to port.
