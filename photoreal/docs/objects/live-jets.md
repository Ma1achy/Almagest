# Live jets: stored flows in the engine

A young star's jet, solved once by the reference solver of `jets-2.md`, now drawn by the live engine. The primitive is general: a "stored flow" is any solved volume in a small library, placed in a scene as a box with its own frame. Tools, timing script and how to make a piece: `tools/objects/live-jets/README.md`. Pictures: branch `cloud/live-jets-images`.

Numbers are **counted**, **measured** (on software WebGPU, so never as a time) or **PRIOR**. There is no GPU time in this document: this machine has no graphics card.

## 1. What was wired

| Step | What | Where |
|---|---|---|
| Primitive | fifth kind of octree prim, `FLOW` | @layout@, record @record@ |
| Shader | box, steps, reads, light | `src/shaders/photometric/volume/flow.wgsl` |
| Texture | one rgba8 3D texture for all pieces (three light channels, one dust), five levels; one r8 block map | @library@ |
| Library piece | 752x128x128 cells, two lobes; **3.7 MB file, 56 MB on the GPU** (7 MB without the finest level, used on phones) | `src/photometric/physics/data/flow-young-star.flow`, maker `tools/objects/live-jets/bake.py` |
| Light | three line groups through the engine's band tables | @rows@, `physics/gas/flow-spectra.ts` |
| Far view | 64 points in the star pass | @packets@ |
| Seeded jets | `params.jets = n`, one per young cluster; or `params.flows = [...]` placed by hand | @seeded@ |

**Not in the first load:** the file is fetched when a scene first asks for a piece, and the two extra kernels are compiled then. Until both have arrived the jet is its points, with all its light.

## 2. The joints, file and line

| Joint | Line |
|---|---|
| Shader comments uncommented only for a scene with a flow | @withflow@ |
| Module goes into the march | @j_module@ |
| Tile goes to the prim kernel if its ray crosses a box | @j_hits@ |
| A span collects its flows | @j_span@ |
| Thin spans: one column of dust, the flow stepped inside it | @j_thin@ |
| Dense spans: the flow stepped inside each dust step | @j_dense@ |
| The same two in the undivided march | @j_m1@, @j_m2@ |
| Packets become band flux | @j_cull@ |
| Two extra kernels compiled | @j_pipes@ |
| Kernels chosen for the frame | @j_pick@ |
| Distant-camera pages stand aside while a flow is drawn | @j_pages@ |
| Boxes attached to octree nodes | @j_attach@ |
| Texture, map and records in the one bind group | @j_bind@ |
| Packets written behind the catalogue | @j_upload@ |
| Near plane pulled in front of a close flow | @j_near@ |

No second march, tree or pipeline: a flow's steps are sub-intervals of the march's own step on the same ray, and go into the same sums (`ks_interval`), so the galaxy's dust in front, between and behind is applied by the code that was there.

**Frame.** A 0.6 pc jet is 1.3e-4 scene units; single precision at 8 kpc is good to several of its cells. The host works out the ray's frame relative to the box in double precision once a frame, and the shader only sees small numbers. Tested: a point is found to 0.02 cells from 0.02 to 60 lengths away.

**Light.** A flow owns three packets of the catalogue, one per line group (hydrogen; [S II], [O I], [N II], [Fe II]; [O III]). The engine's band tables turn them into the light of whatever filters are in use: survey filters, mixes, film layers, custom wavelengths, line taps. The volume spreads those packets over its cells; the points share out the same packets. Line ratios inside a group are PRIOR, +-50%.

**Hand-over.** Below 40 pixels end to end, points; above 60, volume; a smooth weight between, on both, summing to one.

## 3. Costs, counted

@costs@

- **What it implies.** @implies@
- **The targets** (2 ms filling the view, 0.1 ms at 300 px) are **not verified**. `time.mjs` measures them on a real card; the README says how.
- **Scenes without a jet:** the two shaders that carry joints are the same token for token as on `backup/octree` once comments are dropped, and two views (inside the disc, and outside) came out byte for byte the same, 62,208 values each. What is left: one uniform of 3.6 kB, a 5-byte texture pair, 192 bytes at the end of the band buffer, one empty check a frame.
- **Scenes with a jet out of view:** its tiles are classified as before; the prim kernel runs only where a ray crosses the box.

## 4. Does it pop?

@film@

## 5. The look

@look@

## 6. For the next object

1. Make the volume: any `[4][z][y][x]` array, three light channels per volume and one of dust (tau_V a cell), sides multiples of 16. Call `write` in `bake.py`; it makes the levels, equalises their light, packs the blocks and picks the far points.
2. Put the file beside the jet's and name it in `FLOW_PIECES` (@pieces@).
3. If its light is not shock lines, add its three groups to `FLOW_SPECTRA` (`physics/gas/flow-spectra.ts`) and name them in the file's header. A header's `source` puts a star at the origin.
4. Place it: `params.flows = [{ piece, centre, seed, axis?, lengthPc?, lumLsun?, dust? }]`.

Nothing else is needed: march, octree, hand-over, filters and conservation come with it. A remnant or planetary nebula fits as it is. A disc needs its dust channel (`dust: 1`), which is stepped and tested but which no piece uses yet; a disc that scatters starlight needs one more term where `fl_step` adds light.

## 7. Limits

- Up to 32 flows are volumes at once, the largest first; up to 4 on one ray. The rest stay points.
- A flow must stand inside a galaxy's box in the octree, and that galaxy must have gas. Elsewhere it stays points.
- The piece is one moment. It does not move.
- 56 MB is mostly empty cells: 46% of blocks hold nothing. Storing only filled blocks would about halve it, for one more lookup.
- **The bent radio tail was not made.** The longest wavelength the engine draws is 0.48 mm (Herschel); a radio source would have no filter to appear in. It needs radio bands first, then `radio.py` of `cloud/jets-2` and one entry in `FLOW_SPECTRA`.

## 8. What still gives it away

@away@
