# Port: the zoom inward, from a galaxy to the nucleus of one atom

25 December 2026, from `cloud/inner-zoom` and `cloud/endless-zoom` on `foundation-next`. References: `ladder-leaf.png`, `pond.png`, `crowd.png` on `cloud/inner-zoom-images`.
Labels: MEASURED by the test or tool named, on a processor or a software graphics device. Nothing here has been seen on a graphics card yet, nor on the page: section 6.

## 1. How it stands in the engine

A leaf hangs from an oak of `src/kinds/tree` on the wet world, before a low sun; a drop of pond water lies in the same place. Each is a **thing** with a frame of its own (`src/kinds/small/thing.ts`), so an eye 1e-14 m from an atom, on a planet in a galaxy, loses no step. Every way in ends at one address: the magnesium of one chlorophyll, or the middle of one bacterium.

- **Levels** (`src/kinds/small/ladder.ts`). A stage is one old maker with the widths of view it serves. From stage to stage the eye changes (camera, light, fluorescence, electrons, probe, drawn) and the interface says which one it is, what is seen, and gives a size bar.
- **Pages** (`src/kinds/small/pages.ts`). The old programs draw whole pictures: blur, counting noise and brightness belong to the picture, not to a point. So their level of detail is a page: what a maker draws of one window. Key pages lie half a step of two apart, as in the old film, made in the engine's workers and kept between visits. A view at rest gets a page of exactly its own window.
- **Light** (`src/engine/body/small.ts`, `small.wgsl`). The part `small` of the body trace stands first on the ray. A page's white is a white wall in the sun of that place, in any band; the camera's exposure and look come after as for all else. The looks were made for galaxies: they lift black and hold colour down, and the leaf came out dull and grey-green. So there is one more, `bench` in `src/engine/camera/graph/looks.ts`, straight light and its own colours. It is taken within 0.6 m of a leaf or a drop and the former one is given back after. On the flight that change is a step in brightness and colour, not a fade.
- **Inside the cell** (`src/kinds/small/cell.wgsl`). No page: rays through the crowd, up to four bounces, 40 paths a pixel, gathered while the view stands still.
- **The flight** (`src/kinds/small/way.ts`). *Galaxy to atom* in the scene list: 100,000 light years to 17 fm in one go, some 40 s.

Without such a thing in the scene there is no shader text, buffer, texture or pass of it. With it the trace has one more texture (three of 16 stay free, before four) and one more uniform buffer.

## 2. What came over

| Thing | Old files | How | Proof and tolerance | Still missing | Picture job |
|---|---|---|---|---|---|
| Leaf against the light, skin, guard cells, chloroplast, pile, ice, membrane | `leaf.py`, `scope.py` | by line, `leaf.ts`, `scope.ts` | `leaf.test.ts`: all 12 old pictures at 160 x 120, 40 pixels each and the mean, within 2e-5 of full brightness. Through the shader: section 3 | the old blurred background fades to the engine's own land and sky as one steps back | 1 to 9 |
| Chlorophyll, electron density, nucleus | `matter.py`, `dense.py`, `atoms.json`, part of `quartz.py` and `clip.py` | by line, `matter.ts`, `dense.ts`; the table as it was | same test; atoms within 1e-6 angstrom | other crystals, ice, siloxane, exact hydrogen states | 10 to 12 |
| NumPy's chance, counts, blur, percentiles | - | written again, `numpy.ts` | `numpy.test.ts`: same draws, sums of 200,000 counts equal, blur within 1e-12 | - | - |
| Pond and its life, all 14 makers | `pond.py`, `small_life.py` | by line, `pond.ts`, `life.ts` | `pond.test.ts`: the drop and each maker, within 2e-5 | those that swim move by `motion.ts` (`motion.ts`, `swarm.ts`): 170 whip-bearers and 2,600 bacteria here, 105 and 920 in the sea's three rooms. Cilia, the colony and the armoured stand still, as the old program had no motion for them | 13 |
| Bacterium in ice | `sea.py`, `in_ice` | by line, `bacterium.ts` | `bacterium.test.ts`, within 1e-6 | the rest of the sea ladder | 14 |
| Crowd in a cell | `draw/crowd.cpp`, `draw/z.h`, `look.py` | by line: seats in `cell.ts`, rays in `cell.wgsl` with a twin in `cell.ts` | `cell.test.ts`: 8778 bodies, seats within 1e-7 nm, 300 rays meet the same body within 1e-3 nm, normals within 2.6 degrees. Shader: section 3 | - | 15 |
| Frames, eyes, ladder | `address.ts`, `instrument.ts`, `ladder.ts` | the engine's own frames in place of `address.ts`; labels in `eyes.ts`; the ladder as stages | `part.test.ts`, `ladder.test.ts` | ultraviolet and X-ray eyes, which were rows of a table only | - |
| Change from key to key | `clip.py`, `frames` | by line, `toned` and `small.wgsl` | section 4 | - | 16 |
| Bed of sand: light and electrons | `draw/grain.h`, `draw/sand.cpp`, `quartz.py`, `look.py` | by line: `sand.ts`, rays in `sand.wgsl` with a twin in `sand.ts` | `sand.test.ts` against the old program's own numbers; the address within 2 pm. Shader read by naga only | the 47 fixed key pictures: it is walked for the view instead | 17, 18 |
| Quartz: sheets by the probe, silicon and oxygens, nucleus | `quartz.py`, `clip.py` | by line, `crystal.ts` | `crystal.test.ts`: the probe's pictures within .02 of 1 | - | 19 to 21 |
| The sea: sunlit water, copepod, pasture, diatom, its glass, virus | `sea.py` | by line, `sea.ts` | `sea.test.ts`: every picture within 1e-6 of the old program's | - | 22 |
| Sea water, one molecule, one proton | `water.cpp`, `sea.py` | by line, `brine.ts`; 216 places, 1200 sweeps, 12 s of a worker once | the same test: after 40 sweeps every atom within 1e-4 angstrom; after all of them the arrangement of the old picture, by eye | the pair curve it could write | 22 |
| Kiln, imagined life: smoke on its glass, slice between polarisers, cell, scroll, oil, silicon | `alien.py`, `matter.py` | by line, `kiln.ts` | `kiln.test.ts`: every picture within 1e-6 of the old program's at 36 of 40 places (the slice's needles that begin outside the picture take their wall from the foam itself, not from the picture's edge) | - | 24 |
| Kiln: its hide, pores and tubes at dusk | `draw/hide.cpp` | by line: `hide.ts`, rays in `hide.wgsl` | the same test: 120 places of the old field within 1e-5 mm, 222 pores. Rays of the shader: naga only | - | 23 |
| Zoom from a galaxy to a star spot | `cloud/endless-zoom` | was in already | all 22 tool files, the document, both tests and `optical-zoom.ts` compared with the old branch: they differ in folder names only. Nothing is missing | - | - |

**Not ported at all:** the sheets `face.py`, `states.py`, `relatives.py`, and the sketches `gpu/*.wgsl`, whose work the pages do. The job named leaf, cell and pond.

## 3. The engine's picture beside the old one

`tools/small/alone.mjs` draws the body pass by itself (its world a plain ball), `tools/small/beside.py` compares. MEASURED, software device, of 255 levels, 640 x 480 unless said:

| Width | Mean difference | 99 % under |
|---|---|---|
| 115 mm | 0.10 | 1 |
| 11.5 mm | 0.17 | 1 |
| 900 um, 150 um | 0.002 | 0 |
| 34 um | 0.20 | 4 |
| 6.4 um | 0.006 | 0 |
| 1 um, 150 nm, 0.66 nm | 0.000 | 0 |
| 85 nm | 0.10 | 3 |
| 17 fm | 0.002 | 0 |
| Pond, 600 x 400 | 0.003 | 0 |
| Bacterium, 1.25 um | 0.000 | 0 |

At 34 um a count of light falls the other way in some pixels, for the planes are kept in single precision. The whole molecule (6 nm) was compared by the unit test only.

The cell, 320 x 220 with 13 paths a pixel against the old program with 60: the same bodies in the same places; means of blocks of 20 x 20 pixels differ by 0.011 of full brightness on average, 0.037 at most, much of it the grain of so few paths.

These pictures leave out the camera's exposure and look. **Through the whole engine**, in software at 256 x 256, the world a plain ball: the leaf at 115 mm was seen with the look `bench`, no faults: its light, colour and veins are close to the old picture by eye, a little paler. It was not measured. The pond's picture was not awaited.

With the living world, by the body pass alone (240 x 160, 0.6 m across): the leaf hangs lit before the low sun, land and sky behind it, no errors. The oak is not in that picture: the pass alone draws no things.

## 4. No jump

`film` in `tests/small/alone.ts`: 64 pictures from 115 mm to 10 um and 120 from there to 17 fm, 160 x 120, key pages only. Each is held against the one before it, enlarged. Mean change of brightness, middle and worst: 0.016 and 0.13 (at 13.5 um, light to electrons), 0.028 and 0.16 (at 100 nm, ice to probe). The drop, 48 pictures from 1.5 mm to 260 nm: 0.027 and 0.13 (at 3.4 um, light to ice). They are changes of eye, spread over part of a decade, not of place. The old film had 0.0055 and 0.066, with about four times as many pictures a decade, so the numbers cannot be set side by side. **A change of eye is still seen as one.**

From the side of a membrane to its face, and from a cell to a slice of it, is a cross-fade at one address, as in the old work.

## 5. Decided here

- The way ends at one address. The old pictures had three middles (pore, chloroplast, pile); `aimAt` leads from one to the next, and turns the picture so that each is upright at its own width.
- Elsewhere on the leaf the makers of veins, skin and pores go on; there is one chloroplast in section and one molecule.
- The pond goes on into a bacterium and the crowd. Those were three separate works; the joining is new.
- The Kiln's pictures go two ways after the pore: `kiln-to-atom` into the foam under it, `kiln-glass` over the smoke on its tube. A list of the pores near each place takes the turn of asking all 222; steps are never longer than to the edge of what the list knows.
- The ten pictures of the sea were separate too. They are laid over one another by the copepod, the diatom, the bacterium and the virus that two of them share; the diatom is 100 um in one and 92 in the next, and grows by that while the one goes over into the other.
- The world of these scenes hardly turns (one round in 1e14 s) and has no clouds, so that the sun stands as in the picture on any date.
- A page tells of three wavelengths. Other bands take the nearest of them: in infrared or radio the leaf's picture is **not** what one would see there.
- The leaf takes its light from the sun by one factor for the whole sheet; the tree does not shade it.

## 6. Not proven, and to do

**Tests.** The whole suite ran once, on a loaded machine: 3716 passed, 4 failed. The table of GPU work lacked the new passes: added, passes now. Two ran out of time (`ground-pieces`, which passes by itself, and `made-worlds`, all 15 of which pass by themselves in 12 minutes). `soft-browser` fails alike on `foundation-next` without this work. Changes after that run (the lift onto the land, the look) and the merge of `foundation-next` after it were followed only by the tests of the files they touch, the interface, `body-*` and `made-worlds`; the whole suite was not run again on the merged code. tsc, eslint, `vite build` and naga (305 texts) are clean; Chrome's compiler took all 129 texts with the new part or the cell.

1. **Whole engine and living world together were drawn once (256 x 256, 15 minutes) and showed only stars.** One cause was found and mended: the height of the land came after the eye had been placed, which left it under the ground (`renderer-session.ts`; test in `part.test.ts`). It was tried again after that (0.3 m across, 256 x 192, before the merge): in 50 minutes on a loaded machine no picture came, the queue of the software card was busy throughout. So whether that was the only cause is not known, nor whether the queue was only slow or never comes to rest. Job 1 with the living world is the first to do. Nor have the oak behind the leaf and the page's labels been seen.
2. No time was measured on a graphics card. In Node a key page took 0.2 to 5 s of one core (MEASURED, 640 x 480), and the flight asks for some 80, so on a first visit pages may come late; a wider one stands in, blurred.
3. The inside of the cell is the dearest pass; its cost a frame is unknown.
4. The pond's life must move, and the sea's.
5. **Sand under any ground.** A second tap on ground a few steps off goes down into its sand (`ui/engine.ts`, `goSand`). Which sand follows from the soils of that ground's own page, its height over a living sea and a net of a quarter of a metre (`kinds/small/bed.ts`, `thing.ts`); its name holds all of it, so a kept view opens again. Not where there is ice, snow or water. The shares of minerals are round numbers (PRIOR), and the ground's own grains (`engine/matter`) are not the same grains: over .16 to .10 m of view the one goes over into the other. Not yet: the face of a solid rock, which gives the sand at its foot.

Picture jobs, for a real card. Scenes by their ids, page and `tools/living/capture.mjs` alike (`{"small": "leaf-to-atom", "field": 0.115}`), 4 by 3 unless said:

| Job | Scene | Width of view | Old picture |
|---|---|---|---|
| 1 to 9 | `leaf-to-atom` | 0.115, 0.0115, 900e-6, 150e-6, 34e-6, 6.4e-6, 1e-6, 150e-9, 85e-9 m | `ladder-leaf.png`, pictures 1 to 9 |
| 10 to 12 | `leaf-to-atom` | 5.998e-9, 6.6e-10, 17e-15 m | the same, 10 to 12 |
| 13 | `pond-drop`, 3 by 2 | 1.5e-3 m | `pond.png` |
| 14 | `pond-drop` | 1.25e-6 m | `ladder-sea.png`, picture 7 |
| 15 | `inside-a-cell`, 1600 x 1100 | 130e-9 m | `crowd.png` |
| 16 | `galaxy-to-atom`, as a film | all | `zoom.mp4` for its evenness; that one goes into sand |
| 17 | `sand-to-atom` | 0.11, 0.011, 1.3e-3 m | `quartz.png`, the light |
| 18 | `sand-to-atom` | 210e-6, 24e-6, 3.2e-6 m | the same, electrons |
| 19 | `sand-to-atom` | 300e-9, 60e-9, 12e-9 m | the same, probe |
| 20 | `sand-to-atom` | 1.5e-9, 2.5e-10, 2e-14 m | the same, charge |
| 21 | a wet world's beach and a dry world's dark sand by a tap, 0.6 to 0.1 m | as it opens | none: must not show an edge |
| 22 | `sea-to-proton` | 0.11, 3.1e-3, 640e-6, 150e-6, 26e-6, 3.6e-6, 1.25e-6, 150e-9, 1.4e-9, 4.2e-10, 6.2e-11, 4e-15 m | `ladder-sea.png`, pictures 1 to 12 |
| 23 | `kiln-to-atom` | 0.1105, 0.014626 m | `ladder-alien.png`, pictures 1 and 2 (their 110 and 15 mm, taken at the sheet) |
| 24 | `kiln-glass`, then `kiln-to-atom` | 230e-6, 17e-6; 85e-6, 13e-6, 1.6e-6, 60e-9, 2.1e-9, 6e-10, 9e-11, 1.7e-14 m | the same, 3 to 12 |
| 25 | `pond-drop` at 1.5e-3, 3e-4 and 6e-5 m, `sea-to-proton` at 640e-6 and 150e-6 | at the clock's zero, then a film of 5 s at the pace of real time | zero: `pond.png` and `ladder-sea.png`, as before; the film: no old one, only that nothing jumps, whips beat, and the zoom keeps each swimmer in its place |
