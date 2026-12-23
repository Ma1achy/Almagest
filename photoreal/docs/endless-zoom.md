# Endless zoom: detail by size on screen, from anywhere

23 Dec 2026. Code: `photoreal/tools/endless-zoom/`, `src/rosse-core/camera.ts` (`aim`). Pictures and films: branch `cloud/endless-zoom-images`. Read `nested-frames.md` first.

**The rule.** Detail depends on the angle a pixel covers, at every place along the ray. Flying to a thing and zooming to it until it is the same size on screen must show the same thing, apart from perspective, dust in front and light travel time.

**Labels.** ABSTRACT: search extract of the source. DERIVED: our arithmetic. MEASURED: run here, on a CPU or the software GPU. PRIOR: memory. Every site we tried to open was refused, so nothing is READ. Counts are not timings.

## 1. In short

- **Precision is solved, and small.** With the numeric origin on the target, f32 holds every pixel to about 0.001 px from 90 degrees down to 1e-16 rad, from the Moon to 1 Gpc. With the origin at the camera, as today, a pixel is already 2 px off at 1e-4 rad and lost below 1e-6. The engine change is one optional field on the camera; no shader had to change for it.
- **The real gap is not precision, it is distance rules.** About forty places in the engine choose by distance. Three of them alone stop the zoom from Earth: field stars exist only within 7.4 kpc of the eye and never get fainter; dust detail is floored at 3 to 12 % of a march step whose length is in parsecs; nothing turns a star into a disc.
- **A narrow view is the cheap one.** The observer stands still, so a picture is a function of direction only and a page of it, once made, serves for good. In front of the target, 90 to 100 march steps a ray are replaced by a coarse grid.
- **It can be done with one galaxy, one catalogue and one march.** The films go from a night sky to a flare loop, a coast, and single stars in another galaxy, using the renderer's own shaders and the object models of the cloud branches.

## 2. Audit

Paths are under `photoreal/src/`, lines as on this branch. Unit: 4.73 kpc. *fp*: footprint, distance x pixel angle. The two tables were made by reading; about twenty lines were checked twice. "Fix" is the smallest one.

### 2.1 Chosen by distance, not by angle

| Where | What it does | In a narrow view from Earth | Fix |
|---|---|---|---|
| `photometric/subsystems/camera-starfield.ts:1557, 1683` (worker twin `:1050`) | 15 shells of stars round the eye, faded out by `dist / cell` | reach 7.4 kpc whatever the zoom; zoom adds no star | walk cells along the cone, refine by cell / fp (section 3.4) |
| `photometric/scene/stellar-footprint.ts:29` | the star tree that *is* chosen by pixels is switched off inside a galaxy | never used from Earth | drop the gate, one star tree for all views |
| `photometric/scene/stellar-footprint.ts:229-240` | one star spacing for the whole galaxy, from the pivot's depth | wrong or negative from inside | spacing per tree node |
| `photometric/subsystems/camera-starfield.ts:1277-1291` | star count and brightness class follow the shell's level | fainter stars never appear | one luminosity function, cut by flux |
| `shaders/photometric/dust-volume-march.wgsl:726` (also 2046, 2161, 2285) | noise footprint `max(fp, 0.03 to 0.12 x step)` | dust stays smooth below a few parsecs. **This bites long before precision does** | give noise the pure fp; short steps only where a node holds resolved structure |
| `dust-volume-march.wgsl:312-326` | step scale from the distance to the galaxy's centre | as above | use it for starlight only |
| `shaders/photometric/tile-cull-count.wgsl:345`, `tile-radiative-raster.wgsl:78, 156` | every star is a kernel of 2 px or so | a Sun at 10 pc is 5e-9 rad: below that it should be a disc | a radius per star; disc past 2 px |
| `rosse-core/camera.ts:194`, `photometric/renderer.ts:1513`, `tile-cull-count.wgsl:315` | near plane, never under 0.7 pc | planets and near stars cannot exist | near plane per frame, or depth > 0 |
| `photometric/volume/host.ts:43, 101, 256` | content depth capped at level 0 (10 at most) | bricks stop at 0.46 pc | level from fp, ended by the medium's floor (3.6) |
| `photometric/volume/host.ts:402`, `residency.ts:46` | residency asks by distance and pixel, with no cone | every node of the galaxy asks for full depth at once; only the cap hides it | pass the cone; predict turn and zoom |
| `photometric/volume/host.ts:397`; `vt-sample.wgsl:706` and 6 more | absolute footprint floor 1e-7 units (100 au) | detail ends at 6e-8 rad at 8 kpc | 0 |
| `dust-field.wgsl:141`; `vt-sample.wgsl:674` | 16 octaves, finest 0.0105 pc | nothing finer | more octaves by hash, to the floor of 3.6 |
| `vt-sample.wgsl:643, 1117` | cloud detail stops at 2 % of the cloud | a cloud is one screen without depth | fp; march the cloud past some size |
| `vt-sample.wgsl:199, 251` | gas map stops at its texel | discs become ramps | procedural structure below the texel, mean kept |
| `dust-volume-march.wgsl:167-189` | light bricks no finer than 470 pc | no shadow from a resolved clump | short shadow march by fp |
| `photometric/deep-field.ts:141, 146` | magnitude limit 29.8, sizes 0.025 to 3 arcsec | the field empties as it narrows | counts to a depth set by the pixel |
| `photometric/light-cone.ts:201`, `deep-field.ts:234` | galaxies stay smooth profiles | no stars or nebulae in them | promote to a galaxy frame past N px |
| `sky-layers.wgsl:153` | foreground stars at a fixed 13 kpc and density | empty below an arcsecond | the 3D catalogue only |
| `sky-layers.wgsl:13, 511, 597` | web and cirrus on shells at 152 and 40 units | one flat colour below 1e-2 rad | octaves to 2 px, at infinity |
| `photometric/lod-cache.ts:236, 897, 1111` | clumps split 4 times, ordered by distance | blobs wider than the screen; the pool goes to what is near, not to what is seen | hand over to procedural detail; order by size on screen |
| `photometric/volumetric-lighting.ts:112` | shadow box at the eye, floor 76 pc | wrong place | centre on the viewed depth |
| `vt-sample.wgsl:670, 737, 1206`; `hii-march.wgsl:182, 217, 262` | footprint `fp0 + rate x max(t, 0)` | with the origin on the target, things nearer than it get the target's footprint: too blurred, never too sharp | `max(t, -shift)` |
| `rosse-core/camera-state.ts:120`; `graph/observe.ts:222` | choosing a film or the eye moves the camera to keep the framing | leaves Earth | hold the place in telescope mode |

### 2.2 Breaks in a narrow view

| Where | What it does | What breaks | Fix |
|---|---|---|---|
| `dust-volume-march.wgsl:586` (`m_aim`), `:963`; `sky-geometry.wgsl:34` | direction = axis + small offset in f32 | all pixels share one ray below 6e-8 rad | **done for the march** by the target origin: the offset travels apart, in `m_eye` |
| `dust-volume-march.wgsl:727`; `vt-sample.wgsl:671`; `dust-field.wgsl:100` | point and noise address from the camera's origin | 5e-4 pc at 8 kpc, 5 % of the finest grain | **done** for one origin; one a stretch later |
| `rosse-core/camera.ts:338` | f64 quaternion | 1e-16 rad: a whole picture at the end | **done**: a locked camera's origin *is* the target |
| `photometric/dust-volume.ts:386` | march key from f32 without residues | turns under 6e-8 rad kept the old dust | **done** |
| `renderer.ts:1679` | residues for the origin and two axes, not the third | stars 1e-14 rad at best | project the few stars of a narrow cone on the CPU |
| `tile-cull-count.wgsl:281` | exact projection only if focal > 1e5 x depth | far stars shake by 0.6 px at focal 1e7 | test focal alone |
| `photometric/volume/closure.ts:67, 118, 565`; `dust-closure.wgsl:31` | pages valid within 8 degrees, reprojected in f32 | 8 degrees is many pictures; wrong texels | age in pixels; relative rays. An aimed camera inside a galaxy does not use pages today |
| `packed-light.wgsl:12` | light a pixel under 2^-49 is black | diffuse light goes black at 1.5e-12 rad a pixel | pack surface brightness |
| `look.wgsl:32`; `tile-cull-count.wgsl:30`; `renderer.ts:1512` | pixel area and focal squared in f32 | overflow past 1.8e19 px of focal length | surface brightness; log2 of focal |
| `meter-bins.wgsl:64` | bins 2^-14 to 2^17.5 | points grow as 1 / angle^2 into the last bin; exposure wrong | bins relative to the frame |
| `renderer.ts:1838`; `observe/exposure.ts:15` | gain 0.18 to 6.5 | exposure cannot follow | the rule of 3.7 |
| `observe/psf.ts:383, 441`; `gpu/telescope-split.ts:128`; `telescope.wgsl:163` | kernel at most some 2000 px, divided by its share inside the frame | a real telescope past its limit: lost light is folded back in | convolve on a coarser grid, let lost light be lost |
| `camera-optics.ts:675` | angular step floor 1e-6 arcsec | wrong pupil past 34 km | drop it |
| `gpu/telescope.ts:425` | a kernel plan each 1/64 octave of scale | 3400 plans in one zoom | key on lambda/D in pixels |
| `vt-traverse.wgsl:36, 149` | absolute node faces, anchor level 20 | wrong past level 12, nonsense past 20 | faces from the stretch's origin |
| `vt-sample.wgsl:500` | step over a face by 4e-6 of the distance | nodes thinner than 0.05 pc skipped | step by cell index |
| `sky-layers.wgsl:61` | `inverseSqrt(v.x v.y)` | underflow at 2.5e-15 rad | two roots |
| `photometric/lensing.ts:155, 257`; `lensed-sources.wgsl:29` | lens in f32 pixels, sources no smaller than 1e-10 rad | wrong place, wrong size | offsets in Einstein radii |
| `ui/schema.ts:549, 564` | focal to 1e12 mm, field to 1e-8 degrees | the slider ends a million times too wide | log slider to 1e-17 rad |
| `ui/camera-controls.ts:182, 247`; `camera.ts:554, 828` | 0.0024 rad a mouse pixel; angles rounded to 1e-4 degrees; wheel moves the camera | cannot be pointed | step = pixels / focal; wheel zooms |

Not a problem: noise addresses, brick keys and cone galaxies already use footprint or cell addresses; rgba16f light is per unit source area.
