# Live variety: remnants, bubbles and planetary nebulae on today's engine

23 Dec 2026. Follows `variety-2.md` (causes of the shapes, colours, sources). Tags: **M** measured or computed here, **A** assumed. No graphics card was at hand: costs are counts, and `tools/variety/BENCH.md` says how to time them on yours.

## 1. The merge

`cloud/variety-2` carried its own older copy of the engine work that `backup/octree` now holds (its commit 59eb14f7) and a rework of the H II regions (51401fd1). Both stayed behind. The merge keeps today's tree and brings over only what places, builds and draws the three kinds of object. There is one march, one octree and no switch between versions.

| Conflict | What was decided |
|---|---|
| telescope, telescope-plan, telescope-meter, meter-bins, auto-exposure-hist, frame-graph, scene-tiles, stellar-field, sky-and-lensing, sky-layers, field-tiles, psf tests, psf/meter, psf/bench | today's, untouched: the old branch only held earlier versions |
| dust-volume-march.wgsl, vt-sample.wgsl | today's march. Meaning changed: nebular light no longer rides in the clusters' glow list under four tags but in a short list of its own that carries all lines of one place together, so a shell takes one entry a side, not three |
| spectra.ts | today's, visible weights included. The old branch widened the camera's blue layer so that [O III] drew blue-green; that is a look, so it stayed behind. What came: rows of nebular light by ion |
| light-layers.ts | today's; one more function (`l_nebula`) and 20 words a layer. The regions' phase function stayed behind |
| gas.ts, sample-twin.ts | today's: the changes there served the H II regions |
| host.ts | today's, with the joints below. Planetary nebulae shared an atlas with the H II regions; they now have their own |
| procedural.ts, star-clusters.ts | only two numbers a complex (stars formed, age) and one call. Births stay where today's engine puts them, so the remnants lie in other places than in the sheets of `variety-2` |
| dust-volume.ts | today's; the colours pass through it |

Dropped with the old branch: H II front maps and their build and march, birth clumps, regions' stars, `bands.py` (X-ray views read maps that no longer exist; it still runs on `cloud/variety-2`), `gpu-check.mjs` and its scene (`gallery.mjs` does its work).

### Joints

| Where | What |
|---|---|
| `src/photometric/procedural.ts:463` | places remnants and bubbles, once the clusters are born |
| `src/photometric/subsystems/star-clusters.ts:657` | stars formed and age of each complex, for the rates |
| `src/photometric/physics/gas/scene-gas.ts:18` | the gas a shell meets, on the CPU |
| `src/photometric/volume/host.ts:285` | rows and prims of the shells, in the scene build |
| `src/photometric/volume/host.ts:286` | the nebulae of each galaxy |
| `src/photometric/volume/host.ts:468` | each frame: eye in two parts, choice of nebulae, their maps, shells' maps |
| `src/photometric/volume/host.ts:488` | captures wait for the maps of their view |
| `src/photometric/volume/host.ts:394` | colours of nebular light into the frame rows |
| `src/photometric/dust-volume.ts:547` | the same per filter layer; `copyNebula` in `layersReady`'s march |
| `src/photometric/renderer.ts:1500` | colours from the display's own bands |
| `src/photometric/spectra.ts:281` | light of each ion group and of young stars, 5 rows |
| `src/photometric/light-layers.ts:45` | the same rows in a march of several filter layers |
| `src/photometric/volume/layout.ts:93` | frame rows 8 to 21; `VT_SHELL_ROWS`, `VT_PN_ROWS`; prim kinds 5 and 6 |
| `src/photometric/volume/bindings.ts:15` | textures 24 to 27 of the tree's group |
| `src/photometric/volume/fill.ts:27` | the build's shader; both marches join the sampler library |
| `src/photometric/volume/prims.ts:16` | low part of a centre; `pad` for light spread over pixels |
| `src/shaders/photometric/volume/vt-sample.wgsl:567` | the list of nebular light on a span, and what fills it |
| `src/shaders/photometric/volume/vt-sample.wgsl:636` | where a span meets the objects |
| `src/shaders/photometric/dust-volume-march.wgsl:137` | colour of each line group |
| `src/shaders/photometric/dust-volume-march.wgsl:514` | their light joins the ray, behind the dust in front of it |
| `src/shaders/photometric/dust-volume-march.wgsl:1034` | tiles that see one go to the prim kernel |
| New files | `volume/remnants.ts`, `remnant-gpu.ts`, `remnant-map.ts`, `pn-gpu.ts`, `pn-map.ts`, `pn-worker.ts`; `physics/nebular/` (`remnant`, `shock`, `surroundings`, `stir`, `octa`), `physics/planetary/`; shaders `remnant-build`, `remnant-march`, `pn-march` |

### Views without these objects

Rendered by the whole renderer in software WebGPU at 128 x 128, linear floats compared by hash against `backup/octree` (M):

| View | backup/octree | here |
|---|---|---|
| Elliptical, `enableHiiNebulae: false` | 4fff9a3c9791 | 4fff9a3c9791 |
| Milky Way at 50 degrees, `enableHiiNebulae: false` | 83db799dcd56 | 83db799dcd56 |

Every pixel is the same bit for bit. Such a scene has no prim of these kinds, so no tile changes its class and no ray reads more; what remains is one comparison of a counter per lit step in the tiles that hold clusters or clouds, and nothing else: the atlases and the stirring tile are made when the first scene with such objects comes. An elliptical *with* its objects does change: it has 45,000 planetary nebulae.

**A fault found on the way.** Their light was summed in single precision in erg/s and ran past 3.4e38: the middle of an elliptical went black. It came with the old branch; the sums are double now, with a test.

## 2. Speed

Counted in the shaders themselves, software WebGPU, one shell wider than the view (radius about 640 march pixels in a 700 pixel frame, as in `variety-2`), rays that meet it, both sides (M):

| | `variety-2` default | Cheap | **Now** | Reference |
|---|---|---|---|---|
| Settings | - | `RM_PRESS` -1e6 | `RM_PRESS` -14 | 90 places, stride 0.4 |
| Reads a ray, mean | 74 | 29 to 33 | **31 to 41** | 82 |
| Reads a ray, 95 % | 89 | 33 to 38 | **35 to 46** | 94 |
| Places looked at | 31 | 23 | 26 | 57 |
| Pieces whose light is worked out | 4.3 | 2.7 | 3.7 | 6.2 |
| Difference from the reference after a blur of 1.2 pixels | 18 % | 5, 8, 4 % | **2, 9, 4 %** | 0 |

(Three remnants: 10, 25, 27 of the new sheet, in that order in the last row.)

The cheap setting keeps every ray class under 40 and is as near to the reference on two of the three; on remnant 10 it is off by 5 % where the default is off by 2 %. The default stays at -14 for the picture's sake, and `RM_PRESS` in `remnant-march.wgsl` is the one number to change should a real card ask for it. (`variety-2` measured other three, since births have moved.) The budget of 40 is met on the mean ray of two of the three and missed by one read on the third, and by 3 to 6 at their 95th percentile. The whole object, limb and all, takes 30 to 46 on the mean and up to 75 at the 95th percentile: rays along a folded rim cross it several times. A pulsar nebula inside a remnant is four shells deep and costs 86.

**Both ideas were tried.**

| | Shape at twice the detail | Each ray's crossing kept from the last frame |
|---|---|---|
| Reads, mean | 74 to about 38 | 45 to 28 on top of it |
| Sides it helps | all | 59 to 64 %: the rest have folds, or no single clean crossing, and are walked anew |
| Picture | closer to the reference than before | 4 to 5 % off the walked one even when nothing moves, since the walk then takes other pieces |
| 95 % ray | falls as well | hardly falls: the dearest rays are the folded ones |
| Memory and bindings | 32 MB in all | two more screen textures; the march already writes four storage textures and binds eight storage buffers, which is all WebGPU promises |

So the shape map alone was kept. Refining a kept crossing would only pay with a reprojected buffer the engine does not have, and would add ghosts to guard against where there are none now.

**What the shape map is.** ln radius at 1024 x 1024 directions for the two largest shells, in *two* half floats that add up. One half float moves in steps of a third of a pixel at this size; those steps were the fingerprint ripples of remnant 22. One plain read of the nearest level finds the front. The light has its own map with [N II] and [S II] apart.

**Planetary nebulae** went from about 90 reads a ray to 38 to 49: a 3D texture blends the slices of radius in hardware (one read, not two), steps are 0.04 of the radius (32 at most), and one read of the stirring tile serves both the push and the threads, only where there is light.

**Rays that miss.** A ray leaves a shell it passes by after one distance test.

**Memory.** Shapes 32 MB, light 43 MB, nebula maps 34 MB (32 before), stirring tile 2 MB. The shells took 24 MB before.

**Time on a real card is not known.** `node tools/variety/bench.mjs` prints an address; open it in Chrome (`tools/variety/BENCH.md`). It times the four cases at 3024 x 1890 (1512 x 945 march rays), with the same frame looking away taken off. It was run through in software to see that it works.

### Light and steadiness at every distance

`tools/variety/zoom.mjs` (M). Light drawn over the law's, for radii from 1.5 to 160 march pixels, and the change when the eye moves a tenth of a pixel sideways, beside the least any picture must change:

| | Light | Change, small sizes | Change, large | Least |
|---|---|---|---|---|
| Remnant 25 | 1.00 to 1.05 | 0.035 to 0.073 | 0.040 to 0.044 | 0.032 to 0.076 |
| Bubble 9 | 0.97 to 1.02 | 0.044 to 0.077 | 0.068 to 0.077 | 0.041 to 0.076 |
| Planetary nebula 3 | 0.96 to 1.02 | 0.053 to 0.085 | 0.018 to 0.036 | 0.016 to 0.089 |

Two faults showed up here and are cured. Nebulae of 4 to 10 pixels lost up to a quarter of their [N II] and flickered by 0.22 (one map, no coarser one; the note of `variety-2` had the flicker): each map now has a coarse copy. Bubbles gained 15 % up close, since strands had been weighed at a texel's width and drawn at a pixel's.

A third: single precision placed a nebula of 0.3 pc a pixel off, and elsewhere each frame. The eye and the centres now travel in two parts that add up (`vt_from_centre`).

## 3. The look

| Asked | Cause | Now |
|---|---|---|
| Walls look brushed where the front leans | strands laid out along an axis, whatever way the sheet stood; walls held at the steepest lean still shone | strands lie in the sheet as it stands; held walls fade earlier. Torn left sides (remnant 22) remain, ragged rather than brushed |
| Strands too soft and wide | brightness stored in texels, 4 to 9 pixels wide up close | the map stores the *distance* to the nearest strand; the march draws it as wide as it is (0.0008 of the radius) or as a pixel. Sharp at any distance for one read |
| Globules all one ring with a tail | one drawn shape, two pixels wide | up to 384 a nebula, in half of all nebulae, found through a grid on the sky: a pinched head lit on the star's side, dark behind, bays in its rim, a shredded tail of 0 to 13 heads, sizes over a factor 6. Under 0.7 of a pixel they are not drawn and their light stays with the nebula |
| Second glassy skin of bubbles | a second shell | gone. [O III] sits in the same sheet, a little ahead and in the gaps |
| Straight edges of the bow's cone | the surface was cut at 7.5 stand-off distances | it ends in rags before that |
| Bows share one outline | one curve, one tilt | opening 0.55 to 1.3 of Wilkin's, tilted, pushed aside by the gas's slope, flapping more the farther back |
| Fingerprint ripples (remnant 22) | rounding of one half float, and the front's own coarse grid | two half floats; the front smoothed twice on its grid |
| Round holes at the lower edge (remnant 94) | heavy round clouds slow the shock under what shows, all at one contour | the front is read a little to one side here and there, clumps reach into the threshold, slow shocks fade instead of stopping |
| Reds alike in narrowband | one channel for all low ions | [N II] and [S II] apart from the shock table to the screen; `develop.py --narrow` shows gold, red and green |

In the renderer itself the filters it knows hold no [S II] or [O III] narrow band (ACS F658N and HSC NB656 only), so there the two reds part only as far as those filters part them. The rows are ready for more.

### Rounds

| Round | Worst faults | Cured by |
|---|---|---|
| 1 | strands like cracks and spaghetti, dotted lines, crooked strokes on bow noses | two sets of strands, each along its own slowly bending axis; pixel-wide lower limit |
| 2 | strands broken into dashes, the noise's square grid in the Crab-like net, bubbles all of one gravel, fog beyond the net | slower brightness along a strand; lines off the noise's nought; grain differs from bubble to bubble |
| 3 | contour loops where strands met their axis's pole, a dot on bow noses, nebulae soft | poles faded; Wilkin's series at the nose; threads from the stirring tile |
| 4 (1600 px) | saw-toothed, crowded lines (remnant 10) | lines dim where they crowd closer than the map can hold |
| 5 (1600 px) | bright strokes on the faces of shells, like worms or lightning (remnants 8, 10, 18, bubbles 12, 23); globules like crumbs of confetti; seven of a hundred nebulae black | strands stand out from their sheet by a third as much, so they show where the sheet is seen edge-on; globules with whole heads and longer tails; see below |

**Two faults the sheet of a hundred brought out.** The densest [N II] knots of a nebula reach 118,000 in the map's units; a half float ends at 65,504, so the map held infinity and the pixel was lost, in the renderer too. Maps now count in 64ths of that (`PN_UNIT`, with a test that fails without it). And the picture tool itself ran past single precision for the smallest, brightest nebulae; it now writes in 1e30 erg/s/pc^2.

## 4. In the galaxy

`flight.ts` poses, `views.mjs` renders with the whole renderer (F658N, F555W, F475W; 192 x 108, 16 jittered frames each), `frames.py` compares. Remnant s4075942871 (9.8 pc) and planetary nebula n4240231787, from 30 radii to 2.2 with a half turn of a radian on the way.

**A fault only this showed.** The first film had blobs until 9 radii and then, from one frame to the next, a finished remnant. The 36 places for maps went to the largest shells *all round* the eye, behind it as well, and a shell went from blob to map the moment a place fell free. Now:

- a shell counts by its size where the frame shows it, less and less from 6 to 34 degrees outside (`shellPx`);
- 96 more places of 64 directions for shells of 3 to 14 pixels (19 MB), and finer maps come earlier: 128, 256 and 512 from 14, 36 and 80 pixels of radius (`SHELL_SIZES`);
- where there are still too many, the size of the largest one left out is where the others begin to fade from blob to map (`shellMaps`, `rm_least`). That size changes smoothly as the eye moves, so nothing jumps.

Planetary nebulae had the same in small: a map was asked for at 5 pixels, though it shows from 3 on. It is asked for at 2 now. And where an object moves to a finer map, the old one stays until the new one is there (`remnant-gpu.ts`, `pn-gpu.ts`, with a test); before, it left first, and a plain disc would have flashed between.

`steady.py` on the final frames (M). Light: F658N less starlight, inside 1.15 radii, less the ring round it, times the distance squared. "Nearer": the same place 1.5 % closer, after scaling; what is left is parallax, finer detail and any jump.

| Radii away | Remnant: radius, pixels | Light | Nearer: mean, largest | Nebula: light | Nearer: mean, largest |
|---|---|---|---|---|---|
| 30.0 | 4.9 | 1 | 0.03, 0.13 | 1 | 0.12, 0.69 (a star passes) |
| 22.4 | 6.6 | 1.16 | | 1.22 | |
| 16.8 | 8.9 | 1.12 | | 1.27 | |
| 12.6 | 11.9 | 1.18 | 0.06, 0.12 | 1.19 | 0.04, 0.09 |
| 9.4 | 15.9 | 1.15 | | 1.16 | |
| 7.0 | 21.3 | 1.20 | | 1.15 | |
| 5.3 | 28.8 | 1.22 | 0.09, 0.22 | 1.11 | 0.04, 0.08 |
| 3.9 | 39.0 | 1.29 | | 1.07 | |

From 22 radii on the light holds within 8 % of its middle for the remnant and 9 % for the nebula, dust and neighbours in the ring included; the farthest frame is low, where the object is five pixels across a crowded field. The lab's figures in section 2 hold the light alone, within 5 %. Between two frames of the film itself (a quarter nearer each) the largest change of a pixel is 0.96 to 1.00 of the brightest, for stars move across; that number says nothing about the objects, which is why the close twins were made.

The dust in front was tested by taking it away: it dims the nebula by 0.3 mag in F658N at 22 radii and by 0.4 at 7. The `av` that `flight.ts` prints is a rough guess and was three times too high far out.

**The near plane.** The engine draws nothing nearer than 1.5e-4 scene units (`renderer.ts`, the same line in `backup/octree`), which is 0.71 pc in this galaxy. A nebula of 0.3 pc loses its near half from 2.4 radii on; compared with the CPU twin, everything beyond the plane is right. The rule belongs to the march and the star passes, so it was left alone, and the nebula's film ends at 2.9 radii. To fly closer, lower that floor.

## 5. Choices made without asking

- Planetary nebulae are placed in every galaxy, ellipticals too, as in `variety-2`; so an elliptical's picture changes unless they are switched off with the scene's own switch.
- The camera's blue weights were left alone as told; so [O III] looks as `backup/octree` draws it, less blue-green than in `variety-2`.
- The rework of the H II regions on `cloud/variety-2` was left there: today's engine has its own.
- `RM_PRESS` at -14, not at the cheapest: five more reads a ray, which pay on one remnant of three. A close call; see section 2.
- Globules are drawn for one nebula at a time, the largest on the screen; the others keep that light in their body.

## 6. What still gives it away

0. The near plane, for whoever flies closer than 0.7 pc to a planetary nebula (section 4).
1. Remnants with a side blown out into thin gas (22, 28, 46, 59, 94 on the sheet) still end there in parallel tufts, like a torn brush.
2. The threads of planetary nebulae have one size and curl alike everywhere, which reads as wool at full size.
3. A few short strokes are left on faces: the middle of remnant 10, the nose of bow 23, the white knot of bubble 12.
4. The faces of remnants are cloudy where real ones are sheets seen edge-on; a real Cygnus Loop is nearly empty between its filaments.
5. Bubbles of one kind share a texture, as clumps come from one noise at two scales.
6. Close to a nebula a single frame shows a fine net of dots from the step's jitter; the march's 16 frames average it away, a moving picture has fewer.
7. In the galaxy itself a remnant's light is weaker than the H II regions round it. That is so in the sky too, but it needs a narrow filter to be found.

## 7. Checks

- Types clean; 70 shader files valid; unit suite 1223 passed, 3 skipped (`backup/octree`: 1180 and 3). The merger test in `splat.test.ts` needs about a minute and runs into its 60 s limit when other work shares the machine; it passes alone.
- The browser tests that need a graphics card were not run here.
- Not measured: time on a real card, and memory traffic. The targets of 3 ms and 0.1 ms are open until `BENCH.md` is followed.

Pictures: branch `cloud/live-variety-images`.
