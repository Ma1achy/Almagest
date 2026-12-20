# Sparse volume reconstruction experiment

Offline benchmark source, based on the display march at 5063e93a. The renderer does not load this code. Run the following from photoreal with its local Node installation to check the planner and emit a complete WGSL module to stdout.

```sh
node --test tools/perf/volume-reconstruction/experiment.test.mjs
node tools/perf/volume-reconstruction/experiment.mjs split
```

The experiment specializes the existing march so dense evaluation, primitive hits, Beer integration, gap work, the light froxel and band response follow the same implementation. Each trial uses the existing scene tree. The source generator checks patch anchors and fails on drift. Use the original shader as the timing control.

## WebGPU host contract

1. Use the normal display march layouts at groups 0–2 and a fourth compute group with an 80-byte uniform at binding 0 and one read-write storage buffer at binding 1. The uniform holds five vec4f rows. The first three are the previous world-to-view rotation rows with principal x, principal y and focal length in display pixels in w, respectively. Row four holds the previous physical eye and axial shift. Row five holds a validity bit, sequence number, displacement and sequence parity. All fields are floats. Advance the sequence once per actual march. Reset history on view discontinuities and scene changes. The tests required forward cosine above 0.7 and displacement below 0.5 world units. Anchor raises the latter to 4% of the absolute axial shift if larger.
2. Pass the **march grid** dimensions to `plan(w,h,mode)`. The result gives the minimum buffer size and dispatch counts. The measured host reserved 92 bytes per march texel at the two tested sizes. Check both binding and allocation limits. Use distinct camera uniform slots for multiple phases in one submit.
3. After filling the froxel, dispatch `guide12`, `main`, then `resolve11` in separate compute passes once per grid with the zero row offset. Retain the frame-zero spatial filter, texture copies and point-star raster. The prototype runs whole-grid dispatches and lacks the mobile submit planner. It clears out_d, so consumers of radiance moments cannot use it. It was tested for one display band set. Do not share history between filters.
4. On a separate replay enable VT_FLAG_COUNT and clear the first 16 bytes of the buffer before each frame. They count moved rays, near and far history weights above 0.25, and total fine traces. The octree span counter records guide calls to vt_sample, the sample counter records dense fine calls. Keep the miss, overlap and cap checks. Timestamp all passes, including the froxel and spatial filter, with counting disabled.

## Modes

- `mono` uses the column centroid for both layers. `split` projects the two layers separately.
- `adapt` also transfers a rotating tile's ray when another tile has sufficiently higher residual variance. Each group of four tiles still owns four rays.
- `stride` also triples eligible steps on rays with smooth guide values. `thin` uses the same rule on 8×8 tiles.
- `dense` uses adaptive 4×4 tiles and half the original step length.
- `anchor` sharpens the dense gather, trusts current sampled sites more and preserves the last sample of each site in a static hold. It relaxes the displacement test for distant cameras.

The radial split is approximate. A single fine trace snapshots the integrated prefix at interval boundaries. The far signal includes the attenuation of its original foreground. It can be wrong when the foreground changes. Empty layers fall back to the combined depth. The optical-depth knots for stars use the spatial gather. These are experimental approximations subject to the still and motion gates.

## Session 13 decision

Keep the production renderer unchanged. A scratch WebGPU trial trained a
12 → 16 → 4 kernel predictor on procedural volume renders from the renderer
at 22298d12. It blended the existing history estimate with three current
spatial kernels. The half-precision parameters occupied 552 bytes. The
additional native Sun resolve cost on the measuring Mac was about 0.12 ms
at 1/16 coverage, with substantial timing noise. Fine tracing alone took
49.39 ns per half-grid texel against a 5.6 ns total budget.

Both 1/16 methods cleared the two frozen median/p99 display thresholds.
Neither passed motion. Change error below is the p99 of the maximum RGB8
channel difference between candidate and production temporal differences.
Correspondences use 16-pixel blocks matched on production only. The test
uses 23 transitions per track at fixed manual exposure.

| Method | Sun vs fine | Disc pose 60 vs fine | Yaw | Lane | Roll |
| --- | --- | --- | --- | --- | --- |
| Production | 8/25 | 1/6 | — | — | — |
| Dense | 6/20 | 1/5 | 25 | 38 | 22 |
| Dense with predictor | 6/21 | 1/6 | 38 | 42 | 37 |
| Thin | 9/32 | 2/13 | 26 | 49 | 26 |
| Thin with predictor | 9/33 | 1/13 | 46 | 53 | 51 |

A separate fixed-lattice test held the eye at disc pose 24 and advanced
the sampling phase without entering the still mean. History reduced
screen-space p99 change error from 34 to 8. On poses 24–35 it increased
from 42 to 83. Moving the split from 4.2 to 0.21 scene units reduced 83
to 66. Integrating far radiance independently and applying foreground
transmission at the destination also scored 66 at the closer split.
Depth selection matters, and even current-only spatial reconstruction
has substantial error. Future tests should include temporal loss and
a separate compact-source check. No trained weights ship with this trial.
