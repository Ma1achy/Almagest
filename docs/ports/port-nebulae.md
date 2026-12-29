# Port: nebulae, remnants and planetary nebulae

Objects that were made one by one on nine old branches, inside the one engine. 25 December 2026, from `foundation-next` 1a9f6006. **No real graphics card has drawn any of this.** MEASURED: here, on 4 cores, with a browser's software WebGPU.

## What was wrong, and what is new

Planetary nebula 70 was one flat cloud because the engine drew it from a map of 160 x 160 directions and 60 radii without dust, jets, globules' shades or the wind outside the map. The old picture is the work of `tools/planetary/pn.cpp` on 512 x 512 x 256 cells. Against that grid the small one is wrong by 21 to 45 % of the light, line by line; 256 x 128 is still wrong by 8 to 21 % (MEASURED with pn.cpp itself). The engine now makes the grid on the card, with all that pn.cpp puts on it.

There is one new thing in the engine, a **studied nebula** (`src/engine/study/`, README there): a prim on the one octree whose light the one march works out once a ray, at the depth where the ray passes its middle. A scene holds at most one. Without one the march's text has not a word of it, and nothing is made. Its lights are spectral lines or stretches of spectrum, and the engine's own band tables give their colours, from hard X-rays to radio.

## Table

"Proof" compares the engine's own shader, in the old camera, scene, seed and number of steps, with the old program's floats: the sum over all pixels of the difference, over the old total (`tools/study/lab.mjs`).

| Thing | Old files | Moved | Proof and tolerance | Still missing | Picture job |
|---|---|---|---|---|---|
| Remnants by element: core collapse (340 and 2500 years), white dwarf (430 and 2200 years) | `cloud/elements`: `march.cpp`, `tables.py`, `shoot.py`, `sheets.py` | march by line to `debris.wgsl`; the plasma program's tables as data (`debris.json`, made by `tools/study/debris.py`) | 400 x 400, 260 steps: every light within .0002 (`cassiopeia`, `old_ia`). In the whole renderer, 160 x 160, default look: `old_ia`, correlation .84 with the old hydrogen light | `old_cc` and `tycho` not compared (same shader). Light of the swept shell and the rim in other bands than the old pictures' is assumed (`debris.ts`) | 1 to 6 |
| The same program's planetary nebulae of 3 and 6 suns | `march.cpp` kind 2 | not moved | - | the before and after pictures of their composition | - |
| Elements of a galaxy | `makers/galaxy/physics/elements.ts`, `elements.json` | whole, with its test | its own test | nothing reads it yet: the galaxy's numbers have tables of their own (`abundances.ts`) | - |
| Planetary nebulae, the 24 of the sheet and 35, 56, 70, 94 | `pn.cpp` of `cloud/variety-2` | by line: gas and light `planetary-gas.wgsl`, grid `planetary-build.wgsl`, march, globules and halo `planetary.wgsl`, draws `planetary.ts` | 400 x 400: seed 70 on 256 x 128 cells .0006 to .0021, on 128 x 64 .0005 to .0019; seed 21 (1216 globules) on 128 x 64 .0006 to .0018; totals within .0012; draws against pn.cpp's own numbers (test). In the whole renderer, 160 x 160, default look: seed 70 with its ring, inner arc, rays, shades and star, correlation .96 with the old picture's light | **the engine takes 384 x 192, not the old 512 x 256**: a browser clears a new texture of this format through one buffer, and the engine asks for buffers of 256 MB at most (`engine/gpu/context.ts`); with 512 the device was lost. By pn.cpp itself 384 is .04 to .13 of the light off the old picture, line by line, .03 to .09 after a blur of 2 pixels. With buffers of 1 GB `planetaryGrid` takes 512 by itself. `cloud/planetary` drew its sheet with an older generator: number 17 is the same object with later clumps and colours | 7 to 10 |
| Pulsar net | `cloud/nebula-physics`: `ref/net.py` | by line: map `net-build.wgsl`, march `net.wgsl`; numpy's random draws as data (`net.json`) | 500 x 500, 900 steps, late: low ions .0035, high ions .0014. In the whole renderer, 160 x 160, default look: the same net, correlation .88 with the old picture's light | the grey pictures of that sheet are gas runs (`sim/runs.cpp`), kept as a tool: they are the evidence for the formula, not objects. The pulsar's own smooth light is not in the old formula | 11, 12 |
| Lit edge of a cloud | `cloud/molecules`: `scene.py`, `chem.py`, `sheets.py` | gas and light by line to `edge-gas.ts`, in workers; the exact solvers' tables as data (`edge.json`); the sum along the ray `edge.wgsl` | program: every light in 12 places within .005 (test), a 400 x 225 picture within .0001 for the four lights looked at. Shader, 8 planes: .0003 to .010. In the whole renderer, 160 x 160, default look: the same edge, correlation .81 with an old picture of 8 planes | 752 x 32 planes in the engine (the same limit), 1600 wide in the old picture; seen from the side its planes show; the r band is left out, since its lines are in the narrow bands. Making it takes about 10 s a plane and thread here | 13, 14 |
| Remnants 5, 22, 50; bubbles 13, 25, 48 | `cloud/variety-2` | the old records (`shells.json`) in the engine's shells | light within .025 of the records' | **not the old pictures**: the same objects by record, but the engine's build is later (`docs/objects/live-variety.md`: skins of bubbles gone, sharper strands) and the dust field they grow in is another. Mirrored left to right. Remnant 62 of `cloud/variety` is of a still older build: not moved | 15 to 20 |
| Census of a galaxy's nebulae | `cloud/nebula-census-2`: `chain.ts`, `bunch.ts`, `census.ts` | whole; births ask the engine's own dust field | flocculent spiral: complexes, explosions and Wolf-Rayet stars equal, regions within .01 (18,020 against 18,019), light and rates to 1e-7 (test) | **not joined**: the galaxies' own generator is somebody else's now. `galaxyCensus(ctx, gas, activity)` gives the list; the join is `procedural.ts`, where `hiiClusters` and `remnants` take their donors. That branch's changes to those two were not moved | - |
| Crafted gas (pillars) | `cloud/pillars` | was in the engine; texts compared: equal but for the engine's own names | its test | off in every other scene, as before (`craftedGas`); its region is the engine's brightest fitting one, not regions 0 to 3 of the old sheet | 21 |
| The 32 shapes of regions | `cloud/nebula-shapes` | was in the engine as the regions' fronts (`front.ts`, `hii-*.wgsl`), which have changed since | not compared here | a comparison with `full-64.png` | 22 |

**Hydrogen.** Every scene names the strength at which its close-up was judged, 2.5 (`hydrogen` in `engine/study/scenes.ts`). Nothing reads it yet: whoever gives the looks a value of their own hands it over in `enterNebula` (`src/ui/engine.ts`). `cones.ts` and `looks.ts` were not touched.

## How to open them

In the list of scenes, kind "Nebula" (`engine/study/scenes.ts`), or `study` in a link. The eye stands where the old picture was taken, with a lens of 10 degrees, since the old programs drew with parallel rays; the object stands 8.2 kpc out and 3 kpc above the disc. X-rays, infrared and narrow bands are chosen with the scene. Exposure is the engine's own meter.

## Strengths

The old pictures set each light to its own bright level. The ratios of the lights are kept as those pictures have them. Their absolute strength is assumed: 4e34 erg/s/pc^2 for the remnants, 6e34 for the pulsar net, 1e36 for the cloud's edge. Planetary nebulae follow the measured law of hydrogen light with radius (`population.ts`).

## Cost

COUNTED: a planetary nebula's grid takes 229 MB, and 343 MB while it is made; a device with less room gets 256 x 128 (`PLANETARY_GRIDS`, a third of the memory budget). Cloud's edge 260 MB, pulsar net 52 MB, remnants none. A look into a remnant by element costs about 60 noises, and a frame takes 96 looks a ray: slow when moving, whole at rest. Not timed on a card.

## Tools

`tools/study/lab.mjs` (comparison), `debris.py`, `planetary.py`, `net.py`, `edge.py` (data from the old programs), `views.ts` with `tools/variety/views.mjs` (the whole renderer). The old programs stand in `tools/objects/{elements,molecules,nebula-physics}`, unchanged but for how one check starts its browser. `tools/variety/lab.js` drew nothing any more, since a node of the tree had grown; it takes the size from the engine now.

## Picture jobs

Camera: the scene's own. Old pictures are on the branches `cloud/NAME-images`.

| | Scene | Old picture |
|---|---|---|
| 1 | `remnant-elements-xray` | elements: `cassiopeia-xray.png` |
| 2 | `remnant-elements-infrared` | elements: `cassiopeia-infrared.png` |
| 3 | `remnant-elements-visible` | elements: `cassiopeia-visible.png` |
| 4 | `old-white-dwarf-remnant` | elements: `old_ia-visible.png` |
| 5 | `young-white-dwarf-remnant` | elements: `tycho-xray.png` |
| 6 | `old-collapse` | elements: `old_cc-visible.png` |
| 7 | `planetary-ring` | variety-2: `close/planetary-70.png`, left |
| 8 | `planetary-ring-narrow` | variety-2: `close/planetary-70.png`, right |
| 9 | `planetary-lobes` | planetary: `2-better/17-bipolar.png` |
| 10 | `planetary-many` | variety-2: `close/planetary-21.png` |
| 11 | `pulsar-nebula` | nebula-physics: `1-pulsar-nebula.png`, formula, late |
| 12 | `pulsar-nebula-younger` | nebula-physics: `1-pulsar-nebula.png`, formula, middle |
| 13 | `cloud-edge` | molecules: `edge-near-infrared.png` |
| 14 | `cloud-edge-visible` | molecules: `edge-visible.png` |
| 15 | `remnant-torn` | variety-2: `close/remnant-22.png` |
| 16 | `remnant-round` | variety-2: `close/remnant-5.png` |
| 17 | `remnant-wide` | variety-2: `close/remnant-50.png` |
| 18 | `wind-bubble` | variety-2: `close/bubble-13.png` |
| 19 | `wind-bubble-clumped` | variety-2: `close/bubble-25.png` |
| 20 | `bow-shock` | variety-2: `close/bubble-48.png` |
| 21 | `young-region-pillars` | pillars: `02-regions-00-03.png` |
| 22 | `young-region` | nebula-shapes: `full-64.png` |

## The whole suite

RUN once, in six parts, on a machine of four cores without a graphics chip: of 3719 unit tests 3707 passed, 7 failed and 5 are marked as skipped or to do in their own files.

- Three failures came from this port and are mended, each of the three files run again: an old check that started its browser by itself, two passes missing from `docs/gpu-work.json`, and a stand-in for the scene host without a study (`vt-scene-swap`).
- Two in `splat.test.ts` ran out of time beside other work. Alone they pass (43 of 43, twice) and take the time they take on `foundation-next` (49 s and 48 s).
- Two fail on `foundation-next` as well: `soft-browser.test.ts`, "refuses where there is none" (this machine has a browser at the place it looks last), and `made-worlds.test.ts`, "stands each old view over its ground" (39 minutes where it is allowed 2; one view alone takes 96 s on both branches).
- The runner itself reported "Timeout calling onTaskUpdate" in the longest parts. No test is named by it.

The suite was not run a second time as a whole after the mends.
