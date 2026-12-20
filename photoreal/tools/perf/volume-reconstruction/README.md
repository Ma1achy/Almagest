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

## Session 14 decision

Keep production unchanged. The benchmark now exports `expandedMarch()`,
`temporalPlan(width, height, denominator)` and
`temporalShader(source, denominator, network)`. Width and height are march
texels. Pass 64 for one fine ray per 8×8 tile or 32 for one per 8×4.
Bind group 3 holds a previous camera uniform and the storage allocation
from the plan. Run guide12, main, resolve11 and kernel14 in order. Alternate
the write generation every frame. Reset on scene or camera cuts. Only set
validity to 2 for an identical guide, including all light and field inputs.
The first phase writes the half textures directly, then copies to the mean.

The caller supplies a WGSL fragment with four input vectors f0 through f3.
It must write a nonnegative predicted column at dst and four hidden values
at dst + 4u. The measured model was 16 → 12 ReLU → 8 with four kernel
logits and four tanh state channels. All 308 parameters were rounded to
half precision. A single vector warps the previous prediction and hidden
state. The full-grid pass bilinearly interpolates the column and knot
vectors. No weights, datasets or preview hooks ship with the renderer.

Training used eight-frame native crops, log error against 16-phase
production means, a warped temporal difference loss and a compact flux
term. Both rates failed the frozen DPR1 stills and every motion track.
Motion p99 now uses a separate 16-phase mean for each pose, including
when measuring production. The cut row excludes the three jumps, which
are scored separately without correspondence.

| Method | Sun median/p99 | Disc60 | Yaw | Lane | Roll | Travel | Cuts | Jumps |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Production | 8/25 | 1/6 | 23 | 22 | 21 | 24 | 21 | 35 |
| Recurrent 1/64 | 10/34 | 2/10 | 25 | 37 | 36 | 34 | 40 | 57 |
| Recurrent 1/32 | 9/30 | 1/11 | 26 | 37 | 32 | 33 | 37 | 54 |

On the measuring M3, native Sun poses 26–67 had median total costs of
9.36 and 13.27 ns per half-grid texel. Zero of 84 draws reached 5.6.
The guide medians were 0.96 and 0.94. Fine rays alone cost 6.53 and
10.62. The 1/64 dispatch already uses compact tiles. Permuting identical
rays across the screen raised effective ns/step from 3.56 to 8.89.
Repeating the same compact work eight times brought it to 3.24. These
probes cannot separate cache effects from branch divergence. Additional
kernel capacity alone cannot recover a compact source missed by all inputs.

## Session 15 decision

Keep production unchanged. All the generators below are preview experiments.
Use `compactSources` from sources.mjs on the tile cull shader together with
the corresponding march specialization. Its active-band compact cluster and
H II spectra bypass the volume deposit. The existing point raster integrates
a circular Gaussian with the projected second radial moment and applies the
foreground depth curve. A Sun GPU ledger found 841 projected clusters and
322 projected compact gas packets with positive flux, zero volume overlap.
The circular approximation changes the oval knot's shape.

With the previous 1/64 reconstruction fixed, moving these sources to the
raster reduced Sun median/p99 from 10/34 to 8/30, and the central 80×72
window from 21/109 to 13/45. Tracked change p99 through disc poses 4–27
fell from 57 to 50 vs production 28. The motion reference is a 16-phase
production mean per pose. It is a proxy for convergence.

`columnPlan(w,h)` and `columnShader(expandedMarch(),stride,network)` use
the session 14 binding sequence. Run guide12 over the entire march grid,
main on 8×8 tiles with 16×2 workgroups, resolve11 on 2×2 blocks, then
kernel14 on the full grid. Dense guide rays retain the eight depth knots,
direct emission, turbulent extinction and cloud screens. An axis parallel
to a node face imposes no exit limit. Without this correction the centred
native grid hit 1,512 step caps per Sun frame. Sparse rays now integrate
scattered light and IR at four optical midpoints per seventh. The network
mixes normalized source functions. Only the destination column supplies
transmission. The fine-tuned 308-parameter model stays external. The
optional capture flag is for a native training crop only, requiring extra
storage through byte 16 + 80·w·h + 96·128·80.

`sparseSourceShader(expandedMarch(),trial,network)` instead takes the old
session 14 predictor and temporalPlan(w,h,64). Trials control, guarded and
aggressive use ordinary/eligible step multipliers 1/3, 1/8 and 4/8.
With the same five-interval quarter-grid guide and compact routing, these
cost 6.59, 6.07 and 2.38 ns/texel for fine work on the 42-frame native Sun
replay. Only aggressive reached 5.6 total on the median (5.03, 29 of 42
frames within budget). Its seven-frame median was 7.01. Both guides and
the aggressive step fail the frozen still and motion gates.

| Method | Sun median/p99 | Disc60 | Yaw | Lane | Roll | Travel | Cuts | Jumps | Crossing |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Production | 8/25 | 1/6 | 23 | 22 | 21 | 24 | 21 | 35 | 28 |
| Column 1.5× | 8/28 | 1/8 | 36 | 105 | 26 | 54 | 141 | 84 | 155 |
| Column 4× | 14/45 | 2/12 | 30 | 88 | 23 | 81 | 210 | 183 | 212 |
| Aggressive | 13/45 | 1/18 | 30 | 40 | 35 | 42 | 47 | 152 | 66 |

On the median-total native Sun draw of seven, the column guides cost
205.06 and 97.41 ns/texel respectively. A 0.20 or 0.05 ns/texel sparse
pass here measures only the residual light integral. The full gas walk
has moved to the guide. Native column storage requires 106,493,200 bytes
above the application textures, versus 50,071,408 for temporal 1/64.
Only the M3 was measured. Timing excludes the downstream source raster.

The fixed moving midpoint produced horizontal streaks in translation.
Restoring production jitter and the first-frame tent together at 1.5×
reduced lane p99 from 105 to 29 and crossing from 155 to 38. Roll tied
production at 21. Yaw, travel, cuts and jumps scored 24, 33, 25 and 77.
This separate motion diagnostic also fails. Next isolate elliptical
source projection and foreground-depth accuracy before spending more
on recurrent filtering.

## Session 16

The application now ignores parallel axes at node exits. The centred
native Sun and disc60 rows went from 1,512 step caps to zero each.
Jittered production draws already had zero. The separate full-ray
elliptical projection trial passed the two still medians and p99s
but failed motion, including lane 22 → 29 and jumps 35 → 75. It stays
outside the application.

Use `foregroundShader(expandedMarch(), kpc, network)` with the session 14
predictor and the same 1/64 dispatch and compact routing as the aggressive
trial. It marches with ordinary jitter and step sizes up to a radial
distance in the first system's kpc, integrates five smooth guide intervals
beyond it and combines the two columns before reconstruction. The guide
keeps a single depth moment, so its inferred rear crossings are approximate.
The generator preserves far emission even with zero far dust. The initial
1.2 kpc measurement dropped it for zero far depth. The 3.6 kpc run used
the corrected join. Neither preserves enough turbulent structure.

| Native Sun, 42 draws | Steps/ray | Median ns/texel | Within 5.6 | Sun | Disc60 | Lane p99 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1.2 kpc | 9.15 | 3.37 | 41 | 15/66 | 6/23 | 38 |
| 3.6 kpc | 26.63 | 4.60 | 27 | 5/42 | 1/8 | 42 |

For the routed display preview, use 32 lanes per packet for scatter
(dispatch Y of 32 with the existing flattened shader). Isolated scatter
fell from 9.44 to 0.60 ms. The first sparse phase has no tent and the
next phase is the first consumer of the mean. Delaying the three copies
until that phase skips 68.58 MB on each moving native frame. This only
applies to this display-only experiment. The production tent, layer
cache and timing budget retain their existing behavior. Paired frame
times varied widely, with median paired delta −1.8 ms and worse mean.
Do not sum in-frame pass intervals on a device where timestamps overlap.
Only five passes do work in the sparse preview. Ignore later empty
band slots because the backend may leave old query values in them.

## Session 17

The merged renderer uses the striped scatter dispatch. Production now
publishes the first tent directly to the raster and reads that set in
phase one. A moving frame avoids a three-plane copy. The sparse timing
harness retains its own no-tent phase-zero deferral.

Use `transverseShader(expandedMarch(), network)` with the session 14
weights, compact source projection and the 1/64 plan. The guide measures
GAMER-modulated optical depth over 16 quadratic intervals at the ray
footprint. Odd phases select a guide cell by transverse V-transmission
contrast with a nonzero floor. Even phases keep the uniform sequence.
Fine rays continue through the full column. The sampling law is biased
and the guide is approximate. No new field, training or application mode.

This trial failed the display gate. Held DPR1 Sun and disc60 median/p99
against the eight-phase midpoint reference were 8/29 and 1/9, compared
with production 8/25 and 1/6. On two 12-pose tracks, the inner 224×24
pixel region of an independently integrated four-angle crop gave tracked
change p99 of 33 and 81, compared with 27 and 51 for production. The guide
also cost 11.18 ms on the native Sun in the timing screen. Keep the
experiment out of the production shader.

## Projected footprint experiment

Use `compactCoverage` on the original cull shader and `crossingShader` on
the expanded march with the same recurrent predictor as the control.
`crossingPlan` takes half-grid dimensions. Retain the usual two count
words per tile and append 16 words per tile in the count buffer. Clear
these extra words each frame. Bind the previous camera at cull binding
10 as four vec4f rows, matching the first 64 bytes of Camera11. The
host must upload the previous camera before submitting the cull. Copy
`maskBytes` from `countBytes` into the recurrent buffer at `maskOffset`
before dispatching the guide. Only the four counters precede the float
pool. Use the same phase and camera validity across all passes.

The first eight words of each 16×16 tile flag entering pixels and the
last eight flag vacated pixels. Each word covers two rows, low bit first.
Both flags can be set. The current analytic flux always goes through
the point raster. The guide cell rebuild affects diffuse history only.
This assumes static source identities, ordinary pinhole projection, a
fixed viewport and near plane, and no population edits between poses.
Invalidate history on cuts or catalogue changes. Very broad projected
wings can reset the whole image. This trial failed the motion gate.

### Foreground-weighted replay and transmittance controls

For a fixed-camera-sequence replay, use `compactSources` and capture
each pixel's summed compact RGB after applying the raster's integrated
footprint and extinction at each emitter's own depth. Pack peak total
foreground RGB into the fourth channel. Pass pairs of these captures
as `{flux, rgb}` to `visibleMask`, with the matching RGBA8 display in
`rgb`. Upload the result at `crossingPlan(...).maskOffset` before the
matching frame's resolve. This replaces the geometric mask. No reference
light enters the reconstruction. The local gamma slope is a threshold
proxy and the two-pass capture is an offline diagnostic. The live point
raster runs too late to supply the same frame's decision.

Use `transmissionPlan(w, h, split)` with the matching
`transmissionShader(source, network, split, estimator)`. The split guide
takes four linear intervals to 0.375 scene units, then five quadratic
intervals. Store attenuated front light and the combined column for both
generations. The absolute control keeps ordinary depth interpolation.
The ratio experiment restores the receiver's guide transmittance after
averaging fine-to-guide ratios on the recurrent grid. The bounded trial
limits the donor-to-receiver change in optical depth before averaging.
The latter two use the front estimate to adjust background light when
split is enabled. Both failed motion and still checks. Keep the original
transport for production.
