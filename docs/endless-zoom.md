# Endless zoom: detail by size on screen, from anywhere

23 Dec 2026. Code: `tools/endless-zoom/`, `src/core/camera.ts` (`aim`). Pictures and films: branch `cloud/endless-zoom-images`. Read `nested-frames.md` first.

**The rule.** Detail depends on the angle a pixel covers, at every place along the ray. Flying to a thing and zooming to it until it is the same size on screen must show the same thing, apart from perspective, dust in front and light travel time.

**Labels.** ABSTRACT: search extract of the source. DERIVED: our arithmetic. MEASURED: run here, on a CPU or the software GPU. PRIOR: memory. Every site we tried to open was refused, so nothing is READ. Counts are not timings.

## 1. In short

- **Precision is solved, and small.** With the numeric origin on the target, f32 holds every pixel to about 0.001 px from 90 degrees down to 1e-16 rad, from the Moon to 1 Gpc. With the origin at the camera, as today, a pixel is already 2 px off at 1e-4 rad and lost below 1e-6. The engine change is one optional field on the camera; no shader had to change for it.
- **The real gap is not precision, it is distance rules.** About forty places in the engine choose by distance. Three of them alone stop the zoom from Earth: field stars exist only within 7.4 kpc of the eye and never get fainter; dust detail is floored at 3 to 12 % of a march step whose length is in parsecs; nothing turns a star into a disc.
- **A narrow view is the cheap one.** The observer stands still, so a picture is a function of direction only and a page of it, once made, serves for good. In front of the target, 90 to 100 march steps a ray are replaced by a coarse grid.
- **It can be done with one galaxy, one catalogue and one march.** The films go from a night sky to a flare loop, a coast, and single stars in another galaxy, using the renderer's own shaders and the object models of the cloud branches.

## 2. Audit

Paths are under `src/`, lines as on this branch. Unit: 4.73 kpc. *fp*: footprint, distance x pixel angle. The two tables were made by reading; about twenty lines were checked twice. "Fix" is the smallest one.

### 2.1 Chosen by distance, not by angle

| Where | What it does | In a narrow view from Earth | Fix |
|---|---|---|---|
| `makers/galaxy/subsystems/camera-starfield.ts:1557, 1683` (worker twin `:1050`) | 15 shells of stars round the eye, faded out by `dist / cell` | reach 7.4 kpc whatever the zoom; zoom adds no star | walk cells along the cone, refine by cell / fp (section 3.4) |
| `makers/galaxy/scene/stellar-footprint.ts:29` | the star tree that *is* chosen by pixels is switched off inside a galaxy | never used from Earth | drop the gate, one star tree for all views |
| `makers/galaxy/scene/stellar-footprint.ts:229-240` | one star spacing for the whole galaxy, from the pivot's depth | wrong or negative from inside | spacing per tree node |
| `makers/galaxy/subsystems/camera-starfield.ts:1277-1291` | star count and brightness class follow the shell's level | fainter stars never appear | one luminosity function, cut by flux |
| `engine/volume/shaders/dust-volume-march.wgsl:726` (also 2046, 2161, 2285) | noise footprint `max(fp, 0.03 to 0.12 x step)` | dust stays smooth below a few parsecs. **This bites long before precision does** | give noise the pure fp; short steps only where a node holds resolved structure |
| `dust-volume-march.wgsl:312-326` | step scale from the distance to the galaxy's centre | as above | use it for starlight only |
| `engine/points/shaders/tile-cull-count.wgsl:345`, `tile-radiative-raster.wgsl:78, 156` | every star is a kernel of 2 px or so | a Sun at 10 pc is 5e-9 rad: below that it should be a disc | a radius per star; disc past 2 px |
| `core/camera.ts:194`, `engine/renderer.ts:1513`, `tile-cull-count.wgsl:315` | near plane, never under 0.7 pc | planets and near stars cannot exist | near plane per frame, or depth > 0 |
| `engine/volume/host.ts:43, 101, 256` | content depth capped at level 0 (10 at most) | bricks stop at 0.46 pc | level from fp, ended by the medium's floor (3.6) |
| `engine/volume/host.ts:402`, `residency.ts:46` | residency asks by distance and pixel, with no cone | every node of the galaxy asks for full depth at once; only the cap hides it | pass the cone; predict turn and zoom |
| `engine/volume/host.ts:397`; `vt-sample.wgsl:706` and 6 more | absolute footprint floor 1e-7 units (100 au) | detail ends at 6e-8 rad at 8 kpc | 0 |
| `dust-field.wgsl:141`; `vt-sample.wgsl:674` | 16 octaves, finest 0.0105 pc | nothing finer | more octaves by hash, to the floor of 3.6 |
| `vt-sample.wgsl:643, 1117` | cloud detail stops at 2 % of the cloud | a cloud is one screen without depth | fp; march the cloud past some size |
| `vt-sample.wgsl:199, 251` | gas map stops at its texel | discs become ramps | procedural structure below the texel, mean kept |
| `dust-volume-march.wgsl:167-189` | light bricks no finer than 470 pc | no shadow from a resolved clump | short shadow march by fp |
| `makers/galaxy/deep-field.ts:141, 146` | magnitude limit 29.8, sizes 0.025 to 3 arcsec | the field empties as it narrows | counts to a depth set by the pixel |
| `makers/galaxy/light-cone.ts:201`, `deep-field.ts:234` | galaxies stay smooth profiles | no stars or nebulae in them | promote to a galaxy frame past N px |
| `sky-layers.wgsl:153` | foreground stars at a fixed 13 kpc and density | empty below an arcsecond | the 3D catalogue only |
| `sky-layers.wgsl:13, 511, 597` | web and cirrus on shells at 152 and 40 units | one flat colour below 1e-2 rad | octaves to 2 px, at infinity |
| `engine/points/lod-cache.ts:236, 897, 1111` | clumps split 4 times, ordered by distance | blobs wider than the screen; the pool goes to what is near, not to what is seen | hand over to procedural detail; order by size on screen |
| `engine/volume/volumetric-lighting.ts:112` | shadow box at the eye, floor 76 pc | wrong place | centre on the viewed depth |
| `vt-sample.wgsl:670, 737, 1206`; `hii-march.wgsl:182, 217, 262` | footprint `fp0 + rate x max(t, 0)` | with the origin on the target, things nearer than it get the target's footprint: too blurred, never too sharp | `max(t, -shift)` |
| `engine/camera/camera-state.ts:120`; `engine/camera/graph/observe.ts:222` | choosing a film or the eye moves the camera to keep the framing | leaves Earth | hold the place in telescope mode |

### 2.2 Breaks in a narrow view

| Where | What it does | What breaks | Fix |
|---|---|---|---|
| `dust-volume-march.wgsl:586` (`m_aim`), `:963`; `sky-geometry.wgsl:34` | direction = axis + small offset in f32 | all pixels share one ray below 6e-8 rad | **done for the march** by the target origin: the offset travels apart, in `m_eye` |
| `dust-volume-march.wgsl:727`; `vt-sample.wgsl:671`; `dust-field.wgsl:100` | point and noise address from the camera's origin | 5e-4 pc at 8 kpc, 5 % of the finest grain | **done** for one origin; one a stretch later |
| `core/camera.ts:338` | f64 quaternion | 1e-16 rad: a whole picture at the end | **done**: a locked camera's origin *is* the target |
| `engine/volume/dust-volume.ts:386` | march key from f32 without residues | turns under 6e-8 rad kept the old dust | **done** |
| `renderer.ts:1679` | residues for the origin and two axes, not the third | stars 1e-14 rad at best | project the few stars of a narrow cone on the CPU |
| `tile-cull-count.wgsl:281` | exact projection only if focal > 1e5 x depth | far stars shake by 0.6 px at focal 1e7 | test focal alone |
| `engine/volume/closure.ts:67, 118, 565`; `dust-closure.wgsl:31` | pages valid within 8 degrees, reprojected in f32 | 8 degrees is many pictures; wrong texels | age in pixels; relative rays. An aimed camera inside a galaxy does not use pages today |
| `packed-light.wgsl:12` | light a pixel under 2^-49 is black | diffuse light goes black at 1.5e-12 rad a pixel | pack surface brightness |
| `look.wgsl:32`; `tile-cull-count.wgsl:30`; `renderer.ts:1512` | pixel area and focal squared in f32 | overflow past 1.8e19 px of focal length | surface brightness; log2 of focal |
| `meter-bins.wgsl:64` | bins 2^-14 to 2^17.5 | points grow as 1 / angle^2 into the last bin; exposure wrong | bins relative to the frame |
| `renderer.ts:1838`; `engine/camera/observe/exposure.ts:15` | gain 0.18 to 6.5 | exposure cannot follow | the rule of 3.7 |
| `engine/camera/observe/psf.ts:383, 441`; `engine/gpu/telescope-split.ts:128`; `telescope.wgsl:163` | kernel at most some 2000 px, divided by its share inside the frame | a real telescope past its limit: lost light is folded back in | convolve on a coarser grid, let lost light be lost |
| `camera-optics.ts:675` | angular step floor 1e-6 arcsec | wrong pupil past 34 km | drop it |
| `engine/gpu/telescope.ts:425` | a kernel plan each 1/64 octave of scale | 3400 plans in one zoom | key on lambda/D in pixels |
| `vt-traverse.wgsl:36, 149` | absolute node faces, anchor level 20 | wrong past level 12, nonsense past 20 | faces from the stretch's origin |
| `vt-sample.wgsl:500` | step over a face by 4e-6 of the distance | nodes thinner than 0.05 pc skipped | step by cell index |
| `sky-layers.wgsl:61` | `inverseSqrt(v.x v.y)` | underflow at 2.5e-15 rad | two roots |
| `engine/light/lens/lensing.ts:155, 257`; `lensed-sources.wgsl:29` | lens in f32 pixels, sources no smaller than 1e-10 rad | wrong place, wrong size | offsets in Einstein radii |
| `ui/schema.ts:549, 564` | focal to 1e12 mm, field to 1e-8 degrees | the slider ends a million times too wide | log slider to 1e-17 rad |
| `ui/camera-controls.ts:182, 247`; `camera.ts:554, 828` | 0.0024 rad a mouse pixel; angles rounded to 1e-4 degrees; wheel moves the camera | cannot be pointed | step = pixels / focal; wheel zooms |

Not a problem: noise addresses, brick keys and cone galaxies already use footprint or cell addresses; rgba16f light is per unit source area.

## 3. Design

One pipeline and one octree throughout. Nothing below is a second renderer: it moves origins, changes what a level is chosen by, and says when to stop.

### 3.1 Precision

A view is held as **the target's address, a small tangent offset in units of the view, and a field**, never as an absolute direction. The camera's f64 axis is derived from it and used only where 1e-16 rad does not matter.

- *Origin.* The CPU puts the origin on the target in nested frames. A pixel's ray is `offset x D` at the target plus `direction x s`, with s counted from the target. The offset never meets a large number.
- *Stretches.* The ray is cut into stretches with one origin each. A stretch is good to 0.1 px as far as 500 picture widths before and behind its origin (MEASURED: 0.0002 px at 1 width, 0.02 at 100, 0.18 at 1000). Past that comes the next origin, and so on: at most one for every factor of 1000 in depth. Between a planet's cloud top and the end of the galaxy that is six. What lies in a far stretch has structure much larger than the picture, so its origin may be coarse.
- *Upload.* Per stretch and system: 29 rows of anchors and two transforms, 0.7 kB, as today for one.

Worst error in pixels over 24 random directions, width 3024 px, samples within one picture width in depth, against 60-digit arithmetic (`precision.py`, MEASURED):

| Field of view, rad | 1.6 | 1e-2 | 1e-4 | 1e-6 | 1e-8 | 1e-10 | 1e-12 | 1e-14 | 1e-16 |
|---|---|---|---|---|---|---|---|---|---|
| f32 galaxy coordinates, star at 10 pc | 0.12 | 15 | 1.7e3 | 1.6e5 | 1.7e7 | 1.5e9 | 1.6e11 | 1.6e13 | 1.9e15 |
| same, nebula at 410 pc | 0.01 | 0.37 | 32 | 4e3 | 4e5 | 4e7 | 4e9 | 4e11 | 4e13 |
| origin at the camera (before this branch), any target | 2e-4 | 0.02 | 2.3 | 260 | 2e4 | 2e6 | 2e8 | 2e10 | 2e12 |
| origin on the target, f64 axis, any target | 1e-3 | 3e-4 | 2e-4 | 3e-4 | 2e-4 | 0.002 | 0.2 | 22 | 2e3 |
| **locked on the target, Moon to 1 Gpc** | **1e-3** | **3e-4** | **4e-4** | **3e-4** | **2e-4** | **2e-4** | **2e-4** | **2e-4** | **3e-4** |

This is the deep fractal zoom's trick: one reference in high precision, every pixel a small difference from it in low precision. Our case is easier, because light goes straight: there is no iteration that blows the difference up, except at a lens, where a second anchor at the source is needed.

### 3.2 The foreground

Dust in front of a narrow view hardly changes across it. `foreground.py`, stretch from home to 130 pc before the target, 33 x 33 rays (MEASURED):

| Field, rad | Spread of depth across it | Worst error of transmission, 1 ray | 3 x 3 | 9 x 9 |
|---|---|---|---|---|
| 3.2e-2 | 1.4e-2 | 3.4e-2 | 1.6e-2 | 1.9e-3 |
| 8e-3 | 5.1e-3 | 1.1e-2 | 2.7e-4 | 8e-5 |
| 1e-3 | 6.5e-4 | 1.4e-3 | 1.7e-5 | 8e-6 |
| 1.2e-4 | 8e-5 | 1.8e-4 | 2e-6 | 8e-7 |
| 1e-6 | 6e-7 | 1.3e-6 | 4e-7 | 4e-7 |

The spread falls in proportion to the field, since the view is far smaller than the finest grain in front (0.01 pc). Real gas goes on to smaller scales, but its column falls almost as fast, as size^(5/6) (DERIVED from a Kolmogorov spectrum), so the rule holds. **Rule: 33 x 33 rays under 2 degrees, 9 x 9 under 0.2 degrees, one under 20 arcseconds.** Each node is the mean of 8 jittered rays; light, depth and the depth's profile are read between nodes, so stars in front keep their own dust. The rule is about angle, so it fails where the picture is not narrow against the thing in front: seen from outside, half a galaxy lay in the "foreground" until its start was tied to the field too.

### 3.3 Pages by direction

The observer stands still, so what is seen is a function of direction alone. One page an octave of zoom, twice as fine as the screen needs at its start, serves the whole octave with no perspective error, and any later visit. That is virtual texturing with angle as the coordinate. Stars are drawn live over the pages, or they would swell and shrink. A page dies when the observer moves by a pixel's angle times the distance of what it holds; Earth's own orbit kills it for near things, so pages hold gas and galaxies, never bodies.

### 3.4 Finding things

`cone.ts`: each brightness rung of the star ladder (`cloud/one-world-2`) is walked along the axis, only where the cone crosses the galaxy, brightest first.

- *Same count at every zoom.* The flux limit falls with the picture's area, so each picture holds 1e4 to 1e5 stars. (3.6 magnitudes a decade of field was used here.)
- *Budget.* A rung whose cells would pass the budget (4e5 cells, 1.2e5 stars) is not opened. The limit rises to the last full rung.
- *Total light.* What is not drawn as a star stays in the smooth light, through one table of unresolved share against limit x distance squared. Their sum is one to 1e-12 at any limit (one-world's test).
- *Systems.* A star whose system spans more than 2 px opens it from its seed: planets as points by phase and albedo, then discs past 2 px, then ground. Moons the same from their planet. Distance never enters.

| From | Field | Cells opened | Stars made | Kept |
|---|---|---|---|---|
| home, toward 14.468 | 4.7e-3 | 39,859 | 67,551 | 6,474 |
| home, toward 14.468 | 2.3e-3 | 42,880 | 64,297 | 3,435 |
| 3.1 Mpc outside | 3.8e-4 | 3,506 | - | 4,421 with the bright list |
| 3.1 Mpc outside | 1.5e-6 | 4,673 | 12,018 | 129 |

(MEASURED counts.) From outside the galaxy one-world's own finder returns nothing, because its walk stops where the axis is outside the disc; `cone.ts` starts at the crossing.

### 3.5 What the target becomes

One test everywhere: size over footprint. Hand-over is at 2 px, and the total light on both sides is the same number.

| Thing | Point until | Then | Ends at |
|---|---|---|---|
| Star | 2 px across | limb-darkened disc, spots, granules, corona, loops, flare (`stars-look-3`) | 70 km (granule lanes, loop threads) |
| Planet, moon | 2 px | lit ball with its maps; clouds and ground pages by texel | millimetres (grains) |
| System | planets under 2 px from the star: one point | its bodies, each by its own size; disc or belts as volume | bodies |
| Nebula | 3 px: a glow with its catalogue light | front map 64 to 512 across, then folds, then grain | 100 au (ionisation front at 100 per cm3) |
| Galaxy | 3 px: a point | profile, then a system of the octree with its own frame: arms, regions, clusters, stars | as home |
| Black hole | 2 px across the ring | point by its spectrum, then curved rays through its disc, turbulence in it | the gas's own floor |

*Nothing may pop.* Prefetch comes from zoom speed: at v octaves a second, a page taking t seconds must start v x t octaves early. Because zoom is one number, the next page is known exactly, unlike in flight. If it is late, zoom slows (as the film's operator would) rather than showing a blur that settles.

### 3.6 Where detail ends

Below its floor each medium is truly smooth, and the picture stays smooth.

| Medium | Floor | From |
|---|---|---|
| warm ionised gas | about 100 km, 50 to 350 km measured from pulsars | ion inertial length (ABSTRACT: Spangler and Gwinn 1990; B2111+46, 2010) |
| visible contrast of that gas | far larger: columns vary as size^(5/6), so under 1e-4 pc less than a thousandth | DERIVED |
| ionisation front | mean free path 1 / (n sigma): 1.6e13 m at 100 per cm3, about 100 au | DERIVED |
| neutral and molecular gas | about 100 to 1000 au by ambipolar diffusion | PRIOR |
| photosphere | photon mean free path, about 100 km | PRIOR |
| corona | loops 21 to 48 km and up | ABSTRACT, in `stars-look.md` |
| clouds, ground | droplets 10 um, grains | - |

When a view goes below the floor of everything in it, the readout says so ("nothing smaller here"). It must not add noise to fill the picture.

### 3.7 Motion

The lock is on an address, so the view follows orbit and spin by itself. Options: hold the star, the body's centre, or a place on its ground; time running, held or slowed; time shown now, or as light arrives (now minus D / c, one subtraction before the orbits are asked). How long until things move by a pixel at a field of 1600 px (DERIVED):

| Target | 1 px | Unlocked, time to cross 1 px |
|---|---|---|
| star's face, 381 pc, 20 km/s across | 700 km | 35 s |
| flare loops, same | 70 km | 3.5 s |
| planet at 3.62 pc, orbit 30 km/s, whole disc | 10 km | 0.3 s |
| its coast, 7 m a pixel, turning at 460 m/s | 7 m | 0.015 s: less than a frame |

So below about 1e-13 rad the lock must be on the ground itself.

### 3.8 Brightness

Surface brightness does not rise with zoom, so a nebula keeps its exposure all the way in, while a point star grows as 1 / angle^2 until it becomes a disc, then stays. Exposure therefore has two regimes with a cliff between: from gas to a star's face is a factor of about 1e10 to 1e11 here. The meter sets the gas at middle tones, and stops down when light scattered from a bright thing would fog the picture (a tenth of white); over a zoom it is smoothed over 2 octaves. Off the picture the star no longer counts, and exposure opens again.

At the aperture that just resolves a thing, the light in one resolution element does not depend on distance: aperture area grows as angle^-2 and the element's solid angle falls as angle^2. A Sun-like face always gives 4e11 green photons a second an element, a sunlit planet 5e6. So real cameras need photon noise per pixel only when the aperture is smaller than that, and the ideal one has none.

### 3.9 Optics as one slider

| Step | Aperture | Air | Diffraction, noise |
|---|---|---|---|
| eye | 7 mm | site's sky | yes |
| amateur, 8 m, 39 m | fixed | seeing 0.4 to 2 arcsec, or adaptive optics | yes |
| space telescope | 2.4 to 15 m | none | yes |
| array | baseline B, filled share f: resolution of B, light of f B^2, side lobes | none | yes |
| "enough" | grows with the view, 1.22 lambda / 2 px, always shown | none | photon noise optional |
| unlimited | - | none | none |

Between the steps the slider moves aperture and noise in log scale. Off by default: radio scattering in interstellar plasma, X-ray dust haloes, and a real site (blur, clouds, day). Aperture for each showcase (`optics.py`, DERIVED):

| Showcase | Angle, rad | Aperture or baseline |
|---|---|---|
| wisp of 0.01 pc in nebula 284 (381 pc) | 2.6e-5 | 3 cm |
| ionisation front, 100 au, same | 1.3e-6 | 63 cm |
| nebula 8 at 3.1 Mpc, 0.5 pc detail | 1.6e-7 | 5 m |
| a Sun at 10 pc, 20 elements across | 2.3e-10 | 3 km |
| **1000 km at 10 pc** | 3.2e-12 | **207 km** |
| continents, 500 km, on a planet at 3.62 pc | 4.5e-12 | 150 km |
| spot group, 1e4 km, at 381 pc | 8.5e-13 | 790 km |
| flare loop, 67 km, at 381 pc, 17.1 nm | 5.7e-15 | 3,700 km (118,000 km in green) |
| coast, 10 m, at 3.62 pc | 9e-17 | 0.05 au |
| ring of the Galactic centre's black hole, 1.3 mm | 1e-10 | 16,000 km |

A flat 150 km array for a planet at 3 pc is a published proposal: 150 mirrors of 3 m, a 40 x 40 picture in 30 minutes (ABSTRACT: Labeyrie). Our row for 3.62 pc agrees.

### 3.10 Interface

Wheel and pinch change log field at a steady rate; a drag moves by pixels, not degrees. A click locks on what is under the pointer: the smallest thing whose size is over 2 px, else the brightest point within 8 px. The lock's name, distance and path stay on screen (galaxy > nebula > star > planet), each a way back out. Always shown: field, a scale bar in kpc to metres, and the aperture this detail would need. The films carry this readout.

## 4. How others do it

All ABSTRACT, from search extracts; no page could be opened here.

| Who | Method | For this |
|---|---|---|
| Celestia ([forum on the limit of magnification](https://celestiaproject.space/forum/viewtopic.php?p=100405), [coordinates](https://celestiaproject.space/forum/viewtopic.php?p=64300)) | positions in 64.64 fixed point, origin at the camera, drawing in f32 | **its zoom is stopped on purpose**, because f32 shakes in a narrow view. That is our second row of 3.1. Large coordinates alone do not help |
| OpenSpace, [Axelsson et al. 2017](https://alexanderbock.github.io/papers/eurovis17-axelsson-dynamic_scene_graph.pdf) | the camera attaches to the nearest object, which becomes the origin; float depth, no near or far plane | right idea, wrong object for a telescope: attach to what is *looked at*, not to what is near |
| Gaia Sky, [Sagrista et al. 2019](https://vcg.iwr.uni-heidelberg.de/static/publications/Sagrista2019gaiaSky.pdf), [level-of-detail notes](https://gaia.ari.uni-heidelberg.de/gaiasky/docs/3.6.1/LOD-catalogs.html) | octree by brightness and space, drawn by an octant's solid angle, blended at the threshold; camera at the origin, matrices in arbitrary precision on the CPU | selection by solid angle is our rule; with zoom the threshold must be in pixels |
| SpaceEngine | nothing found on its telescope zoom | PRIOR: it generates planets by size on screen |
| Virtual globes: [STK and Cesium notes](https://help.agi.com/STKComponents/html/BlogPrecisionsPrecisions.htm), [CESIUM_RTC](https://github.com/liwcv/glTF/blob/master/extensions/1.0/Vendor/CESIUM_RTC/README.md) | vertices relative to a centre, or to the eye; subtraction in f64 on the CPU | relative to a centre is the target origin; relative to the eye is what fails here |
| Deep fractal zoom: [Munafo](https://www.mrob.com/pub/muency/perturbationmethods.html), [Fractalshades](https://gbillotey.github.io/Fractalshades-doc/math.html), [Ultra Fractal](https://www.ultrafractal.com/help/formulas/perturbationcalculations.html) | one reference in high precision, pixels as small differences; a new reference where the difference grows too large | the same scheme. "Rebasing" is our change of stretch |
| Virtual texturing: [sampler feedback](https://devblogs.microsoft.com/directx/?p=2492), [Unreal's pools](https://dev.epicgames.com/documentation/unreal-engine/virtual-texture-memory-pools-in-unreal-engine), [a sparse texture patent](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/8860743) | pages by need, least recently used, a level faded in over some frames | pages by direction (3.3). Zoom knows its next page, so no feedback pass is needed |
| Arrays: [Labeyrie 2003](https://sci.esa.int/documents/33321/35974/1567254211528-LabeyrieESTEC2003.pdf), [working group 2005](https://arxiv.org/pdf/astro-ph/0506163) | 150 km of baseline for a planet at 3 pc | the "array" step of the slider |
| Smallest gas: [Spangler and Gwinn 1990](https://iro.uiowa.edu/esploro/outputs/journalArticle/Evidence-for-an-inner-scale-to/9984200048702771), [B2111+46](https://ui.adsabs.harvard.edu/abs/2010ARep...54..139S/abstract) | inner scale 50 to 350 km from pulsar scintillation | the floor of 3.6 |

What nobody we found does: keep generated content at full detail while the camera stays far away. Celestia refuses; the others fly.

## 5. What must change, in which order

Each step can land alone. Owner systems in brackets.

1. **Lock and origin** [camera, march]: `aim` is in. Next: set it from a click, clear it on a turn, wheel as zoom, log slider, readout. Unlocks looking at anything the scene already holds.
2. **Free detail from the step** [dust]: noise and level by pure fp (`dust-volume-march.wgsl:726` and its three twins, `host.ts:397`), steps that shorten towards the locked depth. *This is the largest visible gain.* Must be timed on a real GPU, as it touches the hot loop.
3. **Surface brightness everywhere** [light planes, look, meter]: ends the black below 1.5e-12 rad and the f32 overflow, and makes the meter's bins relative.
4. **One star tree** [stars]: drop the shells and the gate in `stellar-footprint.ts:29`; the ladder's cells by cone and budget, in the worker. Unlocks fainter stars and stars in other galaxies.
5. **Stars as discs** [raster]: a radius per star, disc past 2 px, then the model of `stars-look`.
6. **Coarse foreground and stretches** [march]: a second set of anchor rows, the grid of 3.2. Makes narrow views cheaper than wide ones and pays for step 2.
7. **System and body frames** [scene]: near plane per frame, planets from the star's seed, planet pages by texel.
8. **Residency by cone** [octree]: cone and zoom rate in the requests, relative node faces, then raise the cap; octaves to the floor of 3.6.
9. **Galaxies as frames** [light cone]: promote past N px; a pool of systems.
10. **Optics slider** [telescope]: PSF by lambda/D in pixels, wide kernels on a coarse grid, lost light lost, arrays.
11. **Pages by direction** [closure pages]: pixel age, one an octave, kept while the observer stands.

1 to 3 are independent. 4 needs none of them. 6 before 8. 5, 7 and 9 each need 4.

## 6. Prototype and tests

**In the engine** (behind `CameraState.aim`; without it nothing changes): `cameraFrame` puts the origin on the target, `aimCamera` turns to it. No shader changed. Also fixed on the way: the march key's missing residues; and, in merging the two branches, closure pages, which march with their own camera and now carry their own origin (`DvAcc.at`).

| Test | Result (MEASURED) |
|---|---|
| `tests/unit/endless-zoom.test.ts`: four targets, 90 degrees to 1e-16 rad, the shader's sums in f32 | under 0.01 px; without the aim over 1 px at 1e-5 rad and over 100 px at 1e-7 |
| `tests/aim.spec.ts`: the real `m_aim` and dust noise on the software GPU, a target 8 kpc off, pictures 1 to 0.02 pc wide, against the f64 field | worst error of the finest grain 1.6e-5, 3.1e-6, 2.2e-6; from the camera's origin 0.17 to 0.20 |
| `precision.py`, `test_zoom.py` | table in 3.1; 13 tests pass |
| all unit tests | 1209 passed, 3 skipped. The browser tests other than the two on noise and origin were not run here |

**On the CPU reference**, with the renderer's own shader text:

- *Near and far agree* (`near_far.py`). One filament, a slab 2 pc deep, from 455.7 pc and from 100 pc at the same size on screen: mean light within 0.6 %, 0.0 % and 0.2 % in three bands, contrast within 0.6 %, correlation 0.9988 to 0.9996. The median pixel differs by 0.3 %; the rest is scatter of the rays. A first try compared the whole depth and failed, rightly: what lies 75 pc behind the lock is smaller from 20 pc off. That is perspective.
- *Light is kept* (`light.py`). Within any octave the total of gas and stars in a fixed patch changes by at most 0.94 % (nebula) and 0.81 % (planet's sky), while the share drawn as stars goes from 12 to 99 %.
- *A star's hand-over* from point to disc keeps its light to 0.6 % (tested).
- *Nothing pops* (`jumps.py`, steps of 2.9 % in field, 24 an octave, each picture against the last one enlarged). First zoom, night sky to 1e-4 rad: a shown pixel changes by 0.0023 on average (of white), at most 0.012. From there to the flare: 0.0001, at most 0.005, at the change of filter, where mean light moves by 15 %. That is the instrument, not a pop. Second zoom: at most 0.009; mean light changes at once only where the star leaves the picture. Third: at most 0.012. The films' own exposure stops down at once and opens slowly.

**What the zoom exposed in the borrowed models.** Seen from 40 radii, one-world's planet had lost its continent and its air was noise. Four causes, each a distance rule, each fixed in `shots/one-world-far.patch`: a ray stepped over land by its footprint and took the sea behind it; the march ended at 1.0005 times the distance, 127 km under the ground; air steps were held short only near the camera; ground and air were sampled on different rays of one pixel, tens of kilometres apart in depth on a slope. A fifth is in its data: from land level 5 on, sea-floor relief reaches above the water (`sea_floor.py`). None shows in a picture from low orbit. **Any object model should be drawn from far away through a narrow lens as part of its tests.**

## 7. Cost at 3024 x 1890

**Counts, not timings.** Steps are from the CPU reference; the engine's march uses bricks and closed-form columns and takes fewer. Gas at half resolution: 1.43 M rays. Page of the octave: once an octave, not once a frame.

| Stage | Field, rad | Rays for gas | Steps a ray | Stars kept (made) | Other |
|---|---|---|---|---|---|
| night sky | 1.2 | 1.43 M | 337 | 58,000 | 48 region maps |
| nebula | 0.3 to 0.04 | 1.43 M | 370 to 390 | 30,000 | 7 maps |
| ridge, wisps | 0.04 to 1e-3 | 1.43 M + 8,700 in front | 370, after 71 in front that are marched for 8,700 rays only | 15,000 to 350 (68,000) | |
| below the gas's floor | under 2e-5 | **648** (9 x 9 x 8) | 440 | under 100 | the rest of the frame is the target's |
| star's face, corona | 1e-9 to 1e-11 | 648 | | | surface and marched corona at half size; up to some 2,000 loop threads |
| flare | 1e-11 to 7e-13 | 648 | | | 11,000 threads |
| planet, whole | 4e-10 to 1e-10 | 648 | | | 10 to 90 march steps a pixel, 31 cloud reads, 1 to 3 land steps, 2 to 4 M sea samples |
| planet, coast | 1e-12 | 648 | | | 53 steps, 6 to 8 land steps |
| spiral, whole | 0.012 | 1.43 M | 66 | 90,000 | |
| its arm | 6e-3 to 7e-4 | 1.43 M | 158 to 222 | 85,000 to 17,000 | up to 45 maps |

- **A narrow view is cheaper.** Below 2e-5 rad the gas needs a thousandth of the rays of the wide sky, and the frame's budget goes to the target. In between it is 16 % cheaper here (71 of 440 steps shared); in the galactic plane more, as more lies in front.
- *Memory.* A page in the closure pages' format (four slices of 12 bytes) at half resolution is 69 MB. Three are held: shown, next, one being made. Star lists: 28 bytes a star, 6 MB an octave at the most crowded (227,000 over twice the page).
- *Made ahead.* At one octave a second, one page a second: 24,000 rays a frame at 60 fps, 1.7 % of a full march. At 4 octaves a second it is 7 %. Stars for the next octave: 28,000 to 43,000 cells opened, 60,000 to 75,000 stars made; on one CPU core here that took seconds, so the worker must start them two octaves ahead or keep cells between octaves (most are the same).
- *The worst moment* is not the narrowest one. It is the nebula at 0.3 to 0.04 rad: every ray is long, seven or more maps are in view, and the star list turns over fastest. Second is the whole planet with its clouds.
- CPU time here, four shared cores: 1 to 9 minutes for a page of sky, 2 to 10 for a star, about 2 for a planet.

## 8. What still breaks

In the engine:

1. Only the march has the target's origin. Stars, sky layers and lensing still use f32 directions: they shake below 1e-6 rad and are lost below 1e-7. Nothing in the interface sets `aim` yet.
2. Dust still goes smooth below a few parsecs, because of the step (2.1). So a zoom in the live app will show *blur*, correctly placed, until step 2 of section 5 is done.
3. Things between the camera and the target get the target's footprint, so they are too soft.
4. One origin serves the whole ray. Fine structure far from the target, along the same ray, is good to 6e-8 of its distance from it.
5. Closure pages are off for an aimed camera inside a galaxy, so motion there costs a full march.
6. None of it has been run on a real GPU. The aimed path adds no work in the shaders.

In the reference and the films:

1. A cluster's core is a smooth blue ball, not stars: one-world's known fault, plain to see at 5 degrees.
2. The nebula has no structure finer than 0.01 pc, though real fronts go to about 100 au. Two decades of zoom, 1e-4 to 1e-6 rad, show little.
3. The filter changes to 17.1 nm at the star's face. Interstellar gas would block that light over 381 pc, and the picture says so. A flare in visible light would be ribbons only.
4. The star is one-off: the Sun's model at 0.97 solar masses with a flare set going. Its spots, flare and turn do not follow from its address. The planet is the home world's twin: it should be made from the seed of 14.468.-227.-9.8.
5. Time stands still. Orbit, spin, light delay and tracking are design only.
6. In the third zoom the neighbour is our own galaxy's record seen from 3.1 Mpc, at 48 degrees above its disc, with no redshift and no galaxies behind it.
7. "Home" is one-world's Earth-like planet in its own seeded galaxy, so this is not the real sky from Earth. It has no ground, air or horizon in it.
8. The telescope beside each view is a perfect 39 m mirror in green light, without noise; photon noise and seeing are in `optics.py` and `frames.py` but not in the films.
9. Pages above are one ray a texel: thin fronts show scatter, smoothed below the finest grain.
10. Glare is measured in picture widths, as a camera's is not: it should be an angle set by the optics. So a point star keeps its size on screen, which reads well but is a choice.

## 9. Choices made

The merge took the commit both branches had started from as its base. The films are 1280 x 720; stills are 1600 x 900 or more. The black point of the prints takes off half of the darkest sky; the linear files do not. Exposure is smoothed over about two octaves. The films run 2.4 times faster while the target is a lone point. No quotation, code or picture of anyone else is used.
