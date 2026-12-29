# Live jets: stored flows in the engine

A young star's jet, solved once by the reference solver of `jets-2.md`, now drawn by the live engine. The primitive is general: a "stored flow" is any solved volume in a small library, placed in a scene as a box with its own frame. Tools, timing script and how to make a piece: `tools/objects/live-jets/README.md`. Pictures: branch `cloud/live-jets-images`.

Numbers are **counted**, **measured** (on software WebGPU, so never as a time) or **PRIOR**. There is no GPU time in this document: this machine has no graphics card.

## 1. What was wired

| Step | What | Where |
|---|---|---|
| Primitive | fifth kind of octree prim, `FLOW` | `src/photometric/volume/layout.ts:62`, record `src/photometric/volume/flow.ts:242` |
| Shader | box, steps, reads, light | `src/shaders/photometric/volume/flow.wgsl` |
| Texture | one rgba8 3D texture for all pieces (three light channels, one dust), six levels; one r8 block map | `src/photometric/volume/flow.ts:312` |
| Library piece | 768x128x128 cells, two lobes; **3.1 MB file, 57 MB on the GPU** (7 MB without the finest level, used on phones) | `src/photometric/physics/data/flow-young-star.flow`, maker `tools/objects/live-jets/bake.py` |
| Light | three line groups through the engine's band tables | `src/photometric/spectra.ts:672`, `physics/gas/flow-spectra.ts` |
| Far view | 64 points in the star pass, and one for the star | `src/photometric/volume/flow.ts:256` |
| Seeded jets | `params.jets = n`, one per young cluster; or `params.flows = [...]` placed by hand | `src/photometric/volume/flow.ts:298` |

**Not in the first load:** the file is fetched when a scene first asks for a piece, and the two extra kernels are compiled then. Before the file arrives nothing of the jet is drawn; before the kernels are ready it is its points, with all its light.

## 2. The joints, file and line

| Joint | Line |
|---|---|
| Shader comments uncommented only for a scene with a flow | `src/photometric/volume/flow-wgsl.ts:6` |
| Module goes into the march | `src/shaders/photometric/dust-volume-march.wgsl:7` |
| Tile goes to the prim kernel if its ray crosses a box | `src/shaders/photometric/dust-volume-march.wgsl:1026` |
| A span collects its flows | `src/shaders/photometric/dust-volume-march.wgsl:2235` |
| Thin spans: one column of dust, the flow stepped inside it | `src/shaders/photometric/dust-volume-march.wgsl:2252` |
| Dense spans: the flow stepped inside each dust step | `src/shaders/photometric/dust-volume-march.wgsl:2317` |
| The same two in the undivided march | `src/shaders/photometric/dust-volume-march.wgsl:680`, `src/shaders/photometric/dust-volume-march.wgsl:748` |
| Packets become band flux | `src/shaders/photometric/tile-cull-count.wgsl:133` |
| Two extra kernels compiled | `src/photometric/dust-volume.ts:546` |
| Kernels chosen for the frame | `src/photometric/dust-volume.ts:1256` |
| Distant-camera pages stand aside while a flow is drawn | `src/photometric/dust-volume.ts:1101` |
| Boxes attached to octree nodes | `src/photometric/volume/host.ts:452` |
| Texture, map and records in the one bind group | `src/photometric/volume/host.ts:515` |
| Packets written behind the catalogue | `src/photometric/renderer.ts:1692` |
| Near plane pulled in front of a close flow | `src/photometric/renderer.ts:2118` |

No second march, tree or pipeline: a flow's steps are sub-intervals of the march's own step on the same ray, and go into the same sums (`ks_interval`), so the galaxy's dust in front, between and behind is applied by the code that was there.

**Frame.** A 0.6 pc jet is 1.3e-4 scene units; single precision at 8 kpc rounds to about one of its cells. The host works out the ray's frame relative to the box in double precision once a frame, and the shader only sees small numbers. Tested: a point is found to 0.02 cells from 0.02 to 60 lengths away.

**Light.** A flow owns three packets of the catalogue, one per line group (hydrogen; [S II], [O I], [N II], [Fe II]; [O III]). The engine's band tables turn them into the light of whatever filters are in use: survey filters, mixes, film layers, custom wavelengths, line taps. The volume spreads those packets over its cells; the points share out the same packets. Line ratios inside a group are PRIOR, +-50%.

**Hand-over.** Below 40 pixels end to end, points; above 60, volume; a smooth weight between, on both, summing to one.

## 3. Costs, counted

March texels cover 2x2 pixels, so a 3024x1890 view has 1.43 million. Counted by `tools/objects/live-jets/cost.py`, which walks the shader's stepping rule over the real block map. *Counted, not timed.*

| View | Texels that meet the box | Reads a texel, mean / 95% | Same without the block map | Block lookups a texel | Reads a frame |
|---|---|---|---|---|---|
| jet filling the view (2870 px) | 428,000 | 43 / 81 | 69 | 49 | 18.3 million |
| 300 px long | 4,700 | 23 / 36 | 27 | 25 | 0.11 million |
| thirty of 100 px | 15,500 | 8 / 10 | 8 | 0 | 0.12 million |

Each read also costs one 4-wide power of two, three band multiplies and one step of the march's sums. `jets-2.md` allowed ~65 reads a pixel for its cheap setting; this is 11 a pixel.

- **What it implies.** Filling the view in 2 ms needs about 9 billion dependent 3D reads a second, plus as many lookups. That is plausible for a laptop GPU but not shown. At 300 px the reads are too few to matter; the cost there is the tiles that move to the heavier prim kernel. If the full view misses its target, the first cuts are `FL_STEP` 1.5 to 2 (a quarter fewer reads) and leaving out the finest level.
- **The targets** (2 ms filling the view, 0.1 ms at 300 px) are **not verified**. `time.mjs` measures them on a real card; the README says how.
- **Scenes without a jet:** the two shaders that carry joints are the same token for token as on `backup/octree` once comments are dropped, and two views (inside the disc, and outside) came out byte for byte the same, 62,208 values each. What is left: one uniform of 3.5 kB, a 5-byte texture pair, 192 bytes at the end of the band buffer, one empty check a frame.
- **Scenes with a jet out of view:** its tiles are classified as before; the prim kernel runs only where a ray crosses the box.

## 4. Does it pop?

An approach from 30 to 80 pixels in 25 frames of 160x90, each shot with the jet lit and unlit; the difference is the jet (`film.py`, `film-settled.png`, `film-moving.png`). Light is times range squared, so a steady jet is flat.

| | Settled (16 samples) | As in motion (1 sample) |
|---|---|---|
| light over the whole approach, spread | 4.8% | 11.3% |
| largest step between two frames, mean of bands | 1.75% | 5.3% |
| largest change of a pixel inside the hand-over, share of the peak | 0.34 | 0.39 |
| the same outside it | 0.68 | 0.68 |

So **the light does not pop at the switch**, but it is not perfectly flat: in motion it wavers by about 2% inside the hand-over and 5% just above it. The first version wavered by 28%; a sixth level, a full footprint for small flows and mid-step reads fixed most of it. The large pixel changes outside the hand-over are points a pixel wide moving over the grid, as every star does.

## 5. The look

Rounds, in `rounds/` on the images branch: (1) first 1600 px frame; (2) star, flat sides removed; (3) close-up at 7 pixels a cell; (4) infrared. Rounds 1 to 3 used 4 samples instead of 16, to save time.

| Fault seen | Fix |
|---|---|
| reference: both ends the same spear point | the lobes met different clouds and the outbursts are uneven: one end forks in three, the other is a ragged double tip |
| reference: knots too regular | same; new inlet option `loose` |
| bright bar and seam where the lobes join | inlet cells dropped, outer gas ends softly before the shared plane |
| straight cuts where a lobe reached the solver's box | gas ends on a rounded, uneven surface |
| no star at the root, then one that drowned the knots | a dim one, drawn by the star pass |
| cell lattice visible close up | each read moved by up to half a cell: a smooth filter for no extra reads |

Beside `youngstar-6.png` at full size the live jet holds fronts as thin and edges as torn. Its colours differ because the reference used three narrow filters; this is what the filters in use really record. A line can miss a narrow filter: the opening scene is seen at redshift 0.023, where F164N misses [Fe II] altogether. Set the redshift to 0 to see it.

## 6. For the next object

1. Make the volume: any `[4][z][y][x]` array, three light channels per volume and one of dust (tau_V a cell), sides multiples of 32. Call `write` in `bake.py`; it makes the levels, equalises their light, packs the blocks and picks the far points.
2. Put the file beside the jet's and name it in `FLOW_PIECES` (`src/photometric/volume/flow.ts:44`).
3. If its light is not shock lines, add its three groups to `FLOW_SPECTRA` (`physics/gas/flow-spectra.ts`) and name them in the file's header. A header's `source` puts a star at the origin.
4. Place it: `params.flows = [{ piece, centre, seed, axis?, lengthPc?, lumLsun?, dust? }]`.

Nothing else is needed: march, octree, hand-over, filters and conservation come with it. A remnant or planetary nebula fits as it is. A disc needs its dust channel (`dust: 1`), which is stepped and tested but which no piece uses yet; a disc that scatters starlight needs one more term where `fl_step` adds light.

## 7. Limits

- Up to 32 flows are volumes at once, the largest first; up to 4 on one ray. The rest stay points.
- A flow must stand inside a galaxy's box in the octree, and that galaxy must have gas. Elsewhere it stays points.
- The piece is one moment. It does not move.
- 57 MB is mostly empty cells: 58% of blocks hold nothing. Storing only filled blocks would about halve it, for one more lookup.
- **The bent radio tail was not made.** The longest wavelength the engine draws is 0.48 mm (Herschel); a radio source would have no filter to appear in. It needs radio bands first, then `radio.py` of `cloud/jets-2` and one entry in `FLOW_SPECTRA`.

## 8. What still gives it away

- **Just around the hand-over**: points look like a string of beads, and the young volume is softer than the points were, because the march runs at half resolution.
- **Every jet is the same jet**, turned and mirrored. Two side by side give it away. More pieces are the cure.
- **It stands still.** A real one moves by its own width in decades, but a flight through time would show it.
- **No dust or starlight of its own**: no dark waist, no lit cavity by the star. The reference has both.
- **Closer than about 7 pixels a cell** it goes smooth: the solver's detail ends there.
- A few round greenish blobs inside the lobes are clumps of the inlet, too round to be real.
- One lone star stands at the root of what is usually a small group.
