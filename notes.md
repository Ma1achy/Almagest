# Skies: what has been seen and what has not

Code: `cloud/look-skies`. Pairs hold ORIGINAL left, NEW right, and only pictures of the engine's own page count.

## Where this stands after the merge of 7155e248

**Still no pair.** The page has now drawn ground here (Mars, 480x270), with a black sky over it, and then the graphics process ran out of memory. No picture of a sky has been drawn.

### Why another machine sees 1.45 GB and this one 13

The browser on this machine compiles WebGPU with SwiftShader's Subzero, its compiler for x86. On ARM, SwiftShader uses LLVM. That is the likely reason for the difference; it has not been tried on both. Subzero writes many branches for each read of a store, and its memory grows much faster than the program.

All on 16 GB, each alone in the browser. "Died" is the 13.4 GB at which the system ends it.

| Program | Before | Now |
|---|---|---|
| rings | | 6 s, 0.5 GB |
| air without clouds | not done when stopped at 80 s and at some 130 s | 210 s, 1.9 GB, after the head of the air is read once along a ray (1 030 reads in the text, now 680) |
| air with clouds | died after 170 s | died after 182 s with the air's part mended (1 557 reads) |
| air with clouds, the clouds' fixed rows read once too | | tried on the text only, not in the source: died after 337 s (1 101 reads) |

### What stops every place with ground: `Ground soil shading grains`

| Ground program, built and drawn once by itself | Result |
|---|---|
| distant soil | 1 s, 0.5 GB |
| soil shading layered | 6 s, 0.7 GB |
| soil shading crystal | 9 s, 0.7 GB |
| **soil shading grains** | not done after 260 s, 5.9 GB and rising |
| grains without `mat_grains` | 5 s, 0.6 GB |
| grains with one copy of `mat_grains` instead of two (`recipeSun` blanked) | died at 13.4 GB |
| stones layered, crystal, grains | 2 s, 2 s, 18 s, about 0.5 GB |

Leaving out any one helper of `mat_grains` did not let it finish within 45 s. Its long loop over the sizes of grain holds everything at once. **Needed from whoever owns the ground**: that loop cut into parts that do not live together.

The page asks for its sky only after this, so the smaller air program could not be shown on the page.

### Mended on the way

- The head of an air and of its near level is read once along a ray. All seven comparisons with the original's core pass.
- The way to the ground, its slope and the ways to the stars share one loop, so the programs of loose stones are 56% of what they were. 35 test drawings were the same in every bit. This did **not** turn out to be what stops the page.

### Views added, not drawn yet

- `land-sky-mars`: sky-light's `mars`, Sun 3 degrees up, 60 degrees across, aim 5.2 degrees up. It stands at `mars-ground`, not on the original's hills.
- `land-earth-low-sun`: planet-air-2's `earth-low-sun`, Sun 9 degrees up, 62 degrees across. It stands at `world-coast`, some 300 m up; the original stood at 45 m.
- Ridge fog, valley fog, rain with its bow, night and ice halos need the clouds' program, which does not build here. Not started.

## Before that merge

### Runs of the page

The page has not finished a picture of a sky on this machine, so nothing here claims that a view holds beside its original.

| Run | Size | Ended |
|---|---|---|
| untouched `pr/bones-2` (91ff9b6f) | 480x300 | graphics process killed by the system for memory at 9.4 GB, after some 10 minutes, on 16 GB |
| with the new sky, before the merge of 7a18f74e | 480x300 | killed for memory; it held over 7 GB, with checks running beside it |
| after the merge of 7a18f74e | 480x270 | killed after 7.5 minutes. My own fault: a check ran beside it. The page held 5.6 GB, the graphics process 3.4 GB |
| the same, clouds no longer copied on every frame | 480x270 | stopped by hand after 3.5 minutes: ground programs refused by Chrome, see below. The page levelled off near 4.6 GB |

**Mended upstream since: in 7a18f74e the ground does not compile in Chrome**: `>>` beside `&`, and `||` beside `&&`, without parentheses, in `ground/page.wgsl` and `matter/surface/vertex.wgsl`. `pr/bones-2` has its own mend and check, which this branch took over.
| merged with 9cbd47df, nothing running beside it | 480x270 | graphics process killed at 10.1 GB after some 34 minutes, no pixel of the sky drawn |

## Why: the program of the body space cannot be built here

`Compose body space` (`src/engine/render/picture/screen.gpu.ts`) is `composeTile` with the air and the clouds in it. Built by itself in the same browser, with nothing else on the page:

| Program | Result |
|---|---|
| deep space, 25,000 words unrolled | 3 s, 0.4 GB |
| body space, 246,000 words | died after 200 s at 13.5 GB |
| body space without sampling, lighting or shading of clouds | not done after 100 s, 1.9 GB |
| body space without cloudSample,cloudLight,cloudShade (blanked) | NOT DONE after 300 s, most 2108 MB |
| body space without giverWalk,airGround,airCloud,fog_ext,fog_star (blanked) | GPUPipelineError: A valid external Instance reference no longer exists. 149 s, most 13459 MB |
| `cloudSample` alone | 3 s, 0.3 GB |
| `airAtmosphere` alone | 1 s, 0.2 GB |
| `cloudLight` with `cloudSample` | not done after 24 s; 6 s without the walk to the star |

SwiftShader unrolls every call. The pieces build in seconds, repetition adds in proportion, and each loop round a piece adds again. In this program the walk to the star stands inside the loops of legs, lamps, steps, intervals, rays and pixels.

**Needed in `src/engine/render/picture`, which is not mine to rewrite**: the air and clouds of a body in a program that holds only its march, with one loop of rays round it, and not the whole of `composeTile`.

## For whoever mends the boxes in the clouds

`cloud/look-skies` replaces the path that draws a cloud record for each box, for worlds with weather and a surface. The weather of the page is read once over a globe, and the original's own core lays pages, grown heaps, grown storms and depth toward the star from it as one record for the march (`src/kinds/land/weather/sky`). Giants, designs and the outlines of cells keep the old path. The per-box code is not touched, so the small mend and this can be compared when both have pictures of the page.

## Known faults of the new sky

- Thin decks are speckled at coarse sharpness.
- Clouds are laid afresh every ten minutes of the world's clock and do not drift between.
- Land under the clouds is read at some 180 km, so cloud bases over mountains are wrong. Valley fog is not in the new path yet.
- The weather's past is held still while air is followed backward.

## Views

- `storm-day` pointed at a world of 265 K and 4,812 km, and its lens was recorded across the picture as if from top to bottom. It now stands on an Earth twin (284 K, 0.74 bar, seas), 33 km south of a storm, Sun 32 degrees up, 42.68 degrees from top to bottom.
- `orbit-sunrise` had no address. It stands on the same world with the original's height, lens and Sun.
- `ridge-fog` still points at the cold world.
