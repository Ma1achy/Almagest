# Planet speed: planets inside a 60 fps frame

23 Dec 2026. Shaders: `photoreal/src/shaders/photometric/planet/`. Host: `photoreal/src/photometric/planet/`. Tests and tools: `photoreal/tools/objects/planet-speed/`. Pictures: branch `cloud/planet-speed-images`.

**Labels.** READ: full text opened. ABSTRACT: search text attributed to the source itself. SECONDHAND: another source quotes it. DERIVED: our arithmetic. PRIOR: from memory. OURS: a choice of our own. COUNTED: counted by the shader while it drew. **Every outside page was refused by this session's network (names did not resolve), so nothing is READ.** Numbers marked PRIOR or SECONDHAND need one look at the source.

**No time in this document was measured on a graphics card.** The software WebGPU driver gives pictures and counts. `timing.html` is there to measure on real hardware.

## 1. How others do it

Times are scaled to about 4 teraflops by the ratio of teraflops alone (PS4 1.84, GTX 1060 4.4, GTX 1080 8.9, PS5 10.3; PRIOR). That ignores memory speed, and the base M3 has only about 100 GB/s (ABSTRACT, Notebookcheck), so read them as **estimates**, and optimistic ones for passes that mostly read textures. 3024 x 1890 has 2.76 times the pixels of 1080p.

| Layer | Source | Method | Reported | At 4 Tflop, estimate | What we take |
|---|---|---|---|---|---|
| Clouds | Schneider 2015, Horizon Zero Dawn | 2D weather, 3D noise, one pixel in 16 a frame with reprojection | under 2 ms on PS4 (ABSTRACT) | 0.9 ms at 1080p, 2.5 ms at our size if not capped | 1 in 16, reprojected |
| | Schneider 2022, Nubis Evolved | 2D data opened into 3D density at draw time | about 2 ms (ABSTRACT) | 5 ms if PS5 | columns, not voxels |
| | Same, slide on steps | parallel base, march work, hidden pixels left out | 60 to 22 to 3.3 to 1.2 ms (ABSTRACT) | - | order of the work: skip first |
| | Schneider 2023, Nubis Cubed | voxel clouds; light summed ahead into a grid, two near samples | time not found | - | **light volume plus a short near march** |
| | takram three-clouds (WebGL) | cascaded star depth maps, reprojection | 92-95 fps at 4K on an M3 Max, 31 without reprojection (SECONDHAND, `planet-clouds.md`) | - | proof that this family runs on Apple hardware |
| | Unreal volumetric clouds | marched layer, one scatter octave advised for games | no time given (ABSTRACT) | - | - |
| | Bauer 2019, Red Dead Redemption 2 | two-layer cloud map, near voxels and far rays, shared shadow map | not found | - | near and far handled by different means |
| Air | Hillaire 2020 | small tables per view, no per-pixel march | iPhone 6s to PC (ABSTRACT); 0.31 ms on GTX 1080 (PRIOR) | 0.7 ms | one table per camera |
| | AtmosphereRenderer (reimplementation) | 64 x 64 sky table | 0.036 ms on GTX 1060 (ABSTRACT) | 0.04 ms | table cost does not follow the picture size |
| Terrain | Benyoub and Dupuy 2024 | bisector tree over a planet, on the GPU | update under 0.2 ms, "console-level" (ABSTRACT) | 0.2-0.5 ms | fallback only |
| | Dick, Krueger, Westermann 2009; 2010 | march height pages with maximum mipmaps; hybrid with triangles 2-4 times faster | about 30 fps at 1080p on 2009 hardware (SECONDHAND) | - | maximum mipmaps; start the ray near the ground |
| | Six Ways to Draw Vangers, 2608.17390 | six WebGPU methods | fitted triangles fastest on every device (ABSTRACT) | - | warning that marching must be started close |
| | Etienne 2023, Call of Duty; Moore 2018, Far Cry 5 | virtual textures; GPU quadtree | times not found | - | bake layers once into pages |
| Sea | Tessendorf family; NVIDIA OceanCS | inverse FFT tiles | three 512 x 512 transforms a frame, bound by texture work (ABSTRACT) | - | tiles with mip levels |
| | web-ocean | six cascades of 256 x 256 in WebGPU (ABSTRACT) | - | - | the size is practical |
| | GodotOceanWaves | cascades renewed at their own rate (ABSTRACT) | - | - | long waves every few frames |
| Plants | Wohllaib 2021, Ghost of Tsushima | blades made and culled in compute | 83,000 blades, 2.5 ms (SECONDHAND; hardware not named there, PS4 PRIOR) | 1.2 ms | blades near, statistics far |
| | Ghost of Yotei, 2025 | compute chain with occlusion | no time (ABSTRACT) | - | - |
| | Nanite foliage | clusters by pixel error | experimental in 5.7; a phone demo rose from 16 to 36 fps when masks and offsets went (ABSTRACT) | - | no alpha masks |
| Whole planet | Michelic et al. 2019 | projected grid, waves, clouds, tables of scattered light | "real time" (ABSTRACT) | - | - |

**What they share.** Nothing is lit by brute force at every sample: light toward the star is summed ahead into a map that does not depend on the camera. Empty space is skipped with coarse maxima. Smooth things (air, cloud interiors) are drawn at a lower rate and moved with the frame; edges are not. Costly surface layers are written into pages once.

## 2. Budget

16.6 ms a frame at 3024 x 1890. The galaxy march and its film already take part of it, and other programs run, so a planet that fills the view gets **8 ms**. Targets, not measurements:

| Layer | Globe | Orbit | High air | Ground | Sea level | Forest | Storm | Giant | Lava | Rings |
|---|---|---|---|---|---|---|---|---|---|---|
| Air table | 0.1 | 0.1 | 0.1 | 0.1 | 0.1 | 0.1 | 0.1 | 0.1 | 0.1 | 0.1 |
| Star depth, a slice a frame | 0.3 | 0.3 | 0.3 | 0.3 | 0.3 | 0.3 | 0.3 | 0.3 | - | - |
| Cloud march, 1 pixel in 16 | 0.4 | 1.2 | 2.5 | 2.0 | 1.5 | 1.0 | 3.0 | 2.0 | 0.5 | - |
| Cloud resolve | 0.7 | 0.7 | 0.7 | 0.7 | 0.7 | 0.7 | 0.7 | 0.7 | 0.7 | - |
| Solid ray | 0.3 | 0.6 | 0.6 | 1.5 | 0.5 | 1.0 | 0.5 | - | 1.5 | 0.3 |
| Page baking, at most 8 a frame | 0.2 | 0.5 | 0.5 | 1.0 | 0.3 | 0.7 | 0.3 | 0.2 | 1.0 | 0.2 |
| Ground light | 0.8 | 0.9 | 0.6 | 1.2 | 0.3 | 0.7 | 0.6 | - | 1.4 | 0.4 |
| Sea | 0.2 | 0.3 | 0.2 | - | 2.5 | - | 0.8 | - | - | - |
| Plants | - | - | - | 0.3 | - | 2.5 | - | - | - | - |
| Rings, giant's own colour | - | - | - | - | - | - | - | 1.5 | - | 2.0 |
| **Sum** | **3.0** | **4.6** | **5.5** | **7.1** | **6.2** | **7.0** | **6.3** | **4.8** | **5.2** | **3.0** |
| Left for the galaxy, glare and film | 13.6 | 12.0 | 11.1 | 9.5 | 10.4 | 9.6 | 10.3 | 11.8 | 11.4 | 13.6 |

## 3. What is built

All of it is plain WGSL inside WebGPU's **default** limits (8 storage buffers, 4 storage textures, 16 sampled textures a stage, 256 invocations, 16 KB of workgroup memory). Optional features are used for nothing but time stamps. One camera, one star, one frame: every pass reads the same uniform block (`common.wgsl`), in a local frame that stands under the camera, with offsets made in doubles on the CPU.

| Pass | File | Does | Work a frame at 3024 x 1890, default setting |
|---|---|---|---|
| Air table | `air-view.wgsl` | light added and let through by the air, ten wavelengths, for every direction and depth from this camera | 64 x 128 x 32 cells x 2 steps = 0.5 M steps, whatever the picture size |
| Star depth | `cloud-light.wgsl` | optical depth toward the star and onward, in a volume over each page | 6 of up to 96 slices of 256 x 256: 0.4 M cells x 2 to 12 columns |
| Cloud march | `cloud-march.wgsl` | near: a walk through solid billows; far: whole columns crossed in closed form | 0.36 M rays (one pixel in 16); reads a ray in section 4 |
| Cloud resolve | `cloud-resolve.wgsl` | moves last frame's cloud with the view, takes the new sample | 5.7 M pixels x about 25 reads |
| Ray start | `solid-start.wgsl` | one cone for 8 x 8 pixels | 0.09 M cones x up to 40 steps |
| Ground | `solid-trace.wgsl` | the exact surface, slope, colour, soil law with nine facets, list of missing pages | 5.7 M rays x 1 to 10 steps from above, 24 standing |
| Star and sky seen | `solid-seen.wgsl` | shadow and openness of a page, once | at most 8 pages: 36 k texels x up to 72 heights |
| Frame | `planet-frame.wgsl`, `ground-far.wgsl` | lights ground and far sea, puts cloud and air in place, leaves the share of the galaxy that passes | 5.7 M pixels x about 20 reads |
| Waves | `sea-fft.wgsl`, `sea-mips.wgsl` | 5 to 7 tiles of 256 x 256, four transforms each, mip levels | about 0.25 G operations |
| Patches | `sea-patch.wgsl` | how each patch of a tile lies | 0.4 M cells |
| Foam | `sea-foam.wgsl` | folds of the last seconds, ranked by a histogram | 0.26 M places x about 30 reads |
| Sea mesh | `sea-mesh.wgsl` | crests hide troughs; keeps only the rest place | one vertex per 3 x 3 pixels, up to about 1.4 M triangles |
| Sea light | `sea-light.wgsl` | mirror sky, glitter, water light, foam, haze | sea pixels x up to about 160 reads with all six tiles in view |
| Lava crust | `lava-crust.wgsl` | heat, cracks and relief that ride with the plates | about 35 noise reads a pixel close by; meant for page baking |

**Choices that matter**

1. **Air as one table per camera.** Directions are laid out from the horizon outward and azimuth from the star, so the limb is as sharp from 25,000 km as the skyline from the ground. Ground, cloud and galaxy each read it at their own distance.
2. **Far cloud is not marched.** A ray is cut into stretches of one page texel. In each it takes one column and crosses its three layers exactly, with the light at the middle weighted by depth. The globe needs 1.6 columns a ray where the reference takes 41 steps.
3. **Light toward the star is summed ahead** in a volume tied to the pages, not to the camera, 8 bits on a logarithm. Near the eye three samples through the *same* solid billows are added. A simpler density there left every lump unshaded, so it was dropped.
4. **Two skip maps, water cloud and ice.** With one, the clear air between low cloud and high ice counted as full, and 63 of 79 steps were empty. With two, 43 steps are left. Every coarse map also holds what finer pages know, or solid tops are leapt over.
5. **Leaps follow the curve of the planet.** Over 100 km a level ray gains 0.8 km; a straight-line leap flew over far cloud.
6. **Distances never go into 16 bits.** Cloud distance is 24 bits of a logarithm beside an 8-bit age. Sunlight (133,000 lux) does not fit a half float either: light is kept in units of 16 cd/m2.
7. **Ground is marched, not meshed,** as `planet-surfaces.md` chose, and it holds: with the cone start 1 to 10 steps a ray from above, 24 at standing height. **The sea is a mesh,** because waves lean over their own rest place; that is the one raster pass added.
8. **Hardware anisotropy** replaces the sea's one to six samples along the view.

## 4. Checks against the CPU references

Same maps, same camera, the camera model of `planet-clouds`. "rms" is of the finished picture, 0 to 1. References: the branches as they stood at 06:33 on 23 Dec.

| View | Size | Mean light, r g b | rms 1 px / 4 px | Reference work a ray | Ours a ray (COUNTED) |
|---|---|---|---|---|---|
| Globe | 1600 x 1600 | 1.03 1.02 1.02 | 0.012 / 0.007 | 41 steps, 100 shadow reads | 1.6 columns, 6.7 texture reads |
| Half globe | 1600 x 1600 | 1.02 1.02 1.01 | 0.010 / 0.006 | 41, 81 | 1.6 columns, 5.9 reads |
| Hurricane, 900 km | 1600 x 1100 | 1.02 1.02 1.02 | 0.022 / 0.018 | 45, 132 | 6.2 columns and 2.3 steps, 47 reads |
| Towers from orbit | 1600 x 1000 | 0.99 0.99 1.00 | 0.035 / 0.024 | 52, 116 | 24 steps, 244 reads |
| From a plane | 1600 x 900 | 1.01 1.01 1.01 | 0.025 / 0.024 | 284, 548 | 43 steps, 447 reads |
| Ground, broken cloud | 1600 x 900 | 0.77 0.82 0.92 | 0.095 / 0.094 | 263, 93 | see the note |
| Coast, everything at once, 14 km | 1600 x 1000 | no reference has all of it | - | - | 35 steps, 484 reads for cloud; 10.3 steps for ground |
| Moon from 70 km | 400 x 250 | 0.97 0.97 0.98 | 0.044 / 0.024 | 11.6 steps, 20 shadow steps | 5.5 steps, shadows baked |
| Moon, globe | 400 x 250 | 0.97 0.97 0.98 | 0.022 / 0.011 | 3.9, 2.2 | 1.1 steps |
| Moon, mare from 24 km | 400 x 250 | 0.93 0.93 0.94 | 0.050 / 0.029 | 15.8, 37.9 | 7.2 steps |
| Sea, fresh breeze, boat | 1600 x 900 | 1.01 1.01 1.01 | 0.043 / 0.017 | - | contrast 0.818 against 0.816 |
| Sea, gale | 1600 x 900 | 1.08 1.09 1.08 | 0.068 / 0.038 | - | 0.496 against 0.502 |
| Sunset glitter | 1600 x 900 | 1.04 1.03 1.01 | 0.029 / 0.011 | - | contrast 0.958 against 0.932 |
| Lava crust, 15 m patch | 256 x 256 | 1.0000 | median error 0.001 % | - | relief within 0.14 mm |

- **Ground view.** Near cumulus differ lump by lump, on purpose. In the reference the size of the first billow slides with the kind of cloud and so its phase runs away over the planet's radius; that cannot be written in single precision. Ours keeps a fixed ladder of sizes and slides their weights. Same rule, other lumps, so the table can only compare the kind of cloud there.
- **Gale.** Folds agree to three digits. Rows of foam along the wind lie elsewhere, as they come from a cheaper noise.
- The moon references have one ray a pixel and hard shadow edges; ours are averaged over four frames. Most of the 1 px difference is that.
- **Moving.** Plane view turning 0.3 degrees a frame, 24 frames, the last one beside a settled still from the same place: rms 0.008 at 1 px, 0.004 at 4 px, mean light within 0.1 %.

**Settings** (400 pixels wide, detail of the full-size picture, COUNTED):

| | Hurricane: reads a ray, rms 1 px | Plane: reads a ray, rms 1 px |
|---|---|---|
| Default: star volume 256^2 x 24, columns from 0.7 km a pixel | 48, 0.0212 | 444, 0.0248 |
| Cheap: 192^2 x 16, columns from 0.45 km, steps 1.7 times longer | 28, 0.0223 | 317, 0.0252 |

A third setting, `REFERENCE`, marches every pixel every frame with finer volumes. It exists in `planet.ts` but was used only for a field check, not compared.

## 5. Memory at 3024 x 1890 (DERIVED from the formats in the code)

| Per pixel | MB | | Maps, any size of picture | MB |
|---|---|---|---|---|
| Cloud, two copies, 16-bit rgba | 87 | | Column pages, 3 x 1024^2 x 20 B, and ground maps | 72 |
| Cloud distance and age, two copies | 44 | | Star depth, 4 x 256^2 x 24 x 4 B | 24 |
| Planet light handed on | 44 | | Air table | 6 |
| Solid distance, light, colour | 87 | | Billow block, repeating | 8 |
| Sea: rest place, depth | 65 | | Height pages, 1800 x 68^2 x 12 B (2300 are needed: 130) | 96 |
| Sea light | 44 | | Page table | 4 |
| Thin cloud rays | 4 | | Wave tiles, six | 27 |
| **Sum** | **375** | | **Sum** | **237** |

**This is too much for the shared memory of a laptop with a galaxy beside it.** Savings that change no picture, in order of size, none built yet: sea light and planet light in one target (44); light the ground in the frame pass's own target instead of storing it (66); sea rest place found again from the depth (44); cloud copies as three shared-exponent colours and 8 bits of what passes (44). Together about 200 MB.

## 6. Making the maps

Seconds of one core, measured here (2.1 GHz class, other work running). Nothing runs inside a frame: a worker makes maps and pages, the frame takes at most 8 finished pages.

| Stage | Seconds, one core | Kept | Made |
|---|---|---|---|
| Air tables of a planet | about 120 (Python, half a minute on four) | 0.3 MB | first; a planet is a plain disc until then |
| Climate and weather, 26 days at 192 x 96 | about 14 minutes (3.6 on four threads) | 16 MB fine page | second; clouds by latitude stand in |
| Fine weather page 2048 x 1024 | about 100 | as above | with it |
| Three column pages at 1024^2 with skip maps | about 20 | 72 MB | when nearer than 1000 km, coarse to fine; next set while the old one is shown |
| Billow block | 1.6 | 8 MB | once for all planets |
| Land maps under a view | 8 each (`planet-land.md`); 14 to 33 maps a view, 42 to 59 s on four cores | 4.5 MB each packed | coarse to fine |
| One height page | 0.03 to 0.13 (moon, Mars, ice); 0.06 on carved land with its maps in memory, about 0.27 while they still come from disk | 55 kB | on request |
| Wave plan (amplitudes, tables) | under 1 | 3 MB a sea | at sea level; a new wind in the background |
| Lava lake, 256 cells, 160 s of motion | 2.6 | 1 MB | under 50 km |

**What the frame does while a page is missing.** The trace pass writes the key of the page it wanted, one pixel in 16 a frame, and draws with the nearest coarser page. No ray waits and nothing is left blank. Pages come sorted from coarse to fine. In the test the first frame of a moon view asked for 116 pages, the next for 52, then a handful; 155 in all settled a 400 x 250 picture.

**Page demand, the risk `planet-surfaces.md` names first.** Counted here while the pages streamed in, Mars from standing height, 1.15 pixels a texel, two blended levels:

| Pixels | Reference (that document) | Ours |
|---|---|---|
| 400 x 250 | 760 | 235 |
| 800 x 500 | 2006 | 583 |
| 3024 x 1890, along each one's own power law | about 13,000 | **about 3,300** |

The saving comes from shadow and sky rays, which here take whatever page is present and never ask for one. About a third of the pages are the coarser ones over each page asked for. They cannot be left out: the ray start reads them, and without them rays began inside mountains (`rounds/07` on the images branch). **The pool of 1800 is therefore too small for full size.** At 1.5 pixels a texel in place of 1.15 the same law gives about 2,300 pages, three layers, 130 MB. The last row is an extrapolation from two sizes.

Carved Earth-like land from 14 km up, drawn whole at 1600 x 1000, held 1831 pages and used three layers. When the pool is full, a page worth no more than any present one is turned away and not asked for again until the camera has moved 20 m. That rule was never reached in a test.

**No pop.** Two levels are blended by the fraction of the level, so a page that arrives in time changes nothing visible. A page that arrives *late* comes in over 15 frames, through the whole chain of coarser pages under it, since the one below may be new itself (blending with the direct parent alone still jumped). Measured from an empty pool, six pages a frame: the worst single frame changed 36 % of the ground pixels by over a tenth without the fade, 10 % with it. What is left are shadows and new detail in them: a page's shadow is baked when it comes, and once more when nothing newer waits, because the first bake could not see neighbours that came later.

**Fast approach.** One core bakes 8 to 30 pages a second of moon or ice and 4 to 16 of carved land, against 500 a second that `planet-land.md` counts for a fall in 60 s. TypeScript on the CPU cannot follow. Three answers, in order: the landing place is made ahead; the baker goes to Rust or to a compute pass (15 to 35 M operations a page, 8 a frame, is about 0.3 G and fits); one level less on a first visit.

## 7. What we must build

| Piece | Exists now | Missing | Needed at | Depends on | Cheapest / better |
|---|---|---|---|---|---|
| Hook in the renderer | passes that leave light, share of background and distance (`planet.ts`, `solid.ts`) | call them from `renderer.ts` before the star pass; march stops at the solid distance; stars and galaxy times the share | all | nested frames | after the galaxy as a layer / inside the frame graph |
| Dust and gas in front of a planet | - | light of the planet dimmed by the march in front of it | far | hook | none / as for stars |
| Column pages on the GPU | made by the CPU | port of `clouds.rs: column`, 60 to 200 noise reads a texel | under 1000 km | fine page | CPU worker / compute, a strip a frame |
| Cloud pages that follow the camera | fixed pages | new pages ahead, two sets blended | flight | above | swap hidden by a cloud fade |
| Height baker | TypeScript worker | compute pass for noise, craters, gullies | under 100 radii | land maps | Rust worker / compute |
| Page use counts | pool, table, requests, fade, second shadow bake | mark pages used, evict by use | flight | - | by level / by use |
| Sea in the engine's sky | dome handed in | dome drawn from the air table and one slow cloud march of 512 x 128 | under 50 km | - | air only / with cloud, a sixteenth a frame |
| Sea beside land | far sea in `ground-far.wgsl`, near sea alone | choose by the solid distance; shore, surf, ice of the ocean job | coast | above | hard line / foam |
| Lava on pages | `crust_light`, `crust_height` | bake into pages; light list for walls | under 1 km | height baker | - |
| Plants | **nothing**: `cloud/planet-plants` had pushed nothing | blades and trees by compute, statistics far | under 2 km | plants job | colour only, as now |
| Giants, rings, aurora | **nothing here**: cloud columns fit the giants, the rest does not exist as shaders | bands page as a fourth layer; ring slab; curtains in the cloud march | their worlds | those jobs | - |
| Real timing | `timing.mjs`, `timing.html` | someone to open it on an M3 | - | - | - |

**Build order:** 1 run the timing page. 2 memory savings. 3 hook in the renderer with the moon (no air, no cloud). 4 air and cloud. 5 height baker on the GPU. 6 sea in the engine's sky, shore. 7 lava, then plants, giants, rings.

## 8. Targets

| Must show | Shown |
|---|---|
| Limb and day-night line without steps or bands | yes; difference raised 30 times shows none |
| Same cloud, lump for lump, as the CPU near towers | yes |
| Comma storms, eye, spiral bands, fibres of ice | yes |
| Shadow of cloud on cloud, sea and land | yes |
| Cloud and haze join at the horizon, still and turning | yes, after the distance went to 24 bits |
| Same waves as the CPU, crest for crest | yes |
| Glitter without sparkle or lost light | yes in stills; not looked at in motion |
| Ground from a globe down to standing height with one method | moon at three heights, Mars standing, Earth-like coast |
| Shadow edges as soft as the star's disc makes them | yes, from the page |
| Carved coast, snow, sea, cumulus and air in one frame | yes |
| Plants near the eye | **no** |
| Surf, sea ice near the eye, spray | **no** |
| Lava as a landscape | **no**, only the crust itself |
| The galaxy behind | passes through as a share; **not drawn together yet** |

## 9. Weakest points

1. **No time on a real card.** The budget in section 2 holds only targets. The counts say the globe and orbit are easy, and that a plane between towers (about 450 reads a ray, 0.36 M rays, so 160 M reads a frame) and broken cloud from the ground (about 800 reads) are the ones to fear.
2. **Not in the renderer.** The passes stand beside it with the interface they need. The galaxy behind them was not drawn in the same frame.
3. **Memory** is about 600 MB at full size with sea and land together (section 5).
4. **The height pool is too small for full size at the ground,** and page baking is far too slow for a fast approach (section 6). Late pages fade in, but their shadows can still step.
5. Cloud pages do not move with the camera, and the star, weather and foam were tested at one moment. Only one kind of motion (turning) was compared with a truth.
6. Thick cloud on the globe is 1 to 3 % too bright, and light passing between layers of different height at the limb is a little off in colour.
7. In `ground.png` one straight crease runs through the large cumulus. Likely the join of two samples toward the star. Not solved.
8. Sea near the eye was drawn under the ocean job's own sky, not ours, and does not meet the land.
9. The clouds job changed how towers bulge while this was made. Its new rule is in the shader and was checked against its program of 08:14 from the plane only (400 x 225: mean light 1.00 1.01 1.00, rms 0.026, 351 reads a ray). All other cloud numbers here are against the version of 06:33, before that rule. Newer work on `planet-ocean` (ice, cheaper setting), `planet-land` and `planet-clouds-2` was seen but not taken in.
10. Nothing could be READ: every outside number needs its source opened once. No photograph could be opened, so pictures were judged against the CPU references, not against nature. Those faults belong to the look jobs.

## 10. Downloads to ask for

None needed to run. Useful: slides of Schneider 2015, 2022 and 2023, Hillaire 2020, Bauer 2019, Etienne 2023, Wohllaib 2021 for measured times; papers 2407.02215 and 2608.17390.

## 11. Sources (all through search text, 23 Dec 2026)

Schneider, Horizon Zero Dawn clouds 2015, Nubis 2017, Nubis Evolved 2022, Nubis Cubed 2023 (advances.realtimerendering.com; guerrilla-games.com); Bauer 2019 (same course); Hillaire, EGSR 2020 (diglib.eg.org, cgf14050) and 2020 course slides; AirGuanZ/AtmosphereRenderer; Epic's volumetric cloud and Nanite foliage pages; Benyoub and Dupuy 2024 (2407.02215); Dick, Krueger and Westermann 2009 and 2010 (TUM); Six Ways to Draw Vangers (2608.17390); Moore, GDC 2018; Etienne 2023; NVIDIA OceanCS slides; noniv/web-ocean; GodotOceanWaves; rtryan98 ocean posts 2025 and 2026; Ang et al. 2018, Sea of Thieves; Wohllaib, GDC 2021, and a post that quotes it; Ghost of Yotei tech post 2025; Arm's Mori post; Michelic et al. 2019; Notebookcheck on the M3. From this repository: `planet-clouds.md`, `planet-surfaces.md`, `planet-land.md`, `planet-lava.md`, `planet-atmospheres.md`, the code of `planet-ocean` and `planet-wind`.
