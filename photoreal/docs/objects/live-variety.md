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
@@JOINTS

### Views without these objects

Rendered by the whole renderer in software WebGPU at 128 x 128, linear floats compared by hash against `backup/octree` (M):

| View | backup/octree | here |
|---|---|---|
| Elliptical, `enableHiiNebulae: false` | 4fff9a3c9791 | 4fff9a3c9791 |
| Milky Way at 50 degrees, `enableHiiNebulae: false` | 83db799dcd56 | 83db799dcd56 |

Every pixel is the same bit for bit. Such a scene has no prim of these kinds, so no tile changes its class and no ray reads more; what remains is one comparison of a counter per lit step in the tiles that hold clusters, and the memory of the atlases. An elliptical *with* its objects does change: it has 45,000 planetary nebulae.

**A fault found on the way.** Their light was summed in single precision in erg/s and ran past 3.4e38: the middle of an elliptical went black. It came with the old branch; the sums are double now, with a test.
