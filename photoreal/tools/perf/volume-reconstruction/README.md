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
