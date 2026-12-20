# Sparse volume reconstruction on the shared octree

**Keep the production march at 5063e93a.** No trial qualified. Dense adaptive 1/16 was the only sampling change to meet both frozen still thresholds. It cost 55.64 ns per native Sun texel, 9.94× the 5.6 ns budget, and visibly softened moving structures. The benchmark implementation is in 0ccd114d. No production performance-only change was made, so gate (a) does not apply. No candidate is claimed to stay within two codes of production.

## Frozen display gate

Maximum absolute RGB8 difference per pixel, then median and p99. Lower is better. Compare both numbers independently against the unmodified control. The eight-phase reference is the frozen one-parsec integration with quarter-parsec sampling near the eye. Sun and disc flight pose 60 at DPR1 are the only matching targets. Sun and disc also have native motion strips. The remaining eight scenes have timing and work counts only.

| Mode | Sun | disc60 | Held | Motion |
| --- | --- | --- | --- | --- |
| Production | 8/25 | 1/6 | Threshold | Comparator |
| Mono | 8/28 | 1/8 | Fail | Softened structures |
| Split | 8/28 | 1/8 | Fail | Softened structures |
| Adaptive | 8/28 | 1/8 | Fail | Patches in moving lanes |
| Stride | 8/28 | 1/11 | Fail | Lost lane detail |
| Dense | 6/20 | 1/6 | Pass | Broadened compact light and changing texture |
| Thin | 9/32 | 1/11 | Fail | Severe smoothing |
| Anchor | 5/34 | 1/9 | Fail | Grain and changing detail on leaving a hold |

## Cost and translation

The two-depth pass changed native disc far history coverage from 51.08% to 57.31% of texels with a weight above 0.25. Near coverage went from 61.56% to 61.35%. The native disc march took 32.72 ns/texel with a single depth and 32.99 with two. The same fine rays ran in both. The split did not recover the missing texture. On native Sun, adaptive allocation reassigned 8.12% of slots. Adaptive and fixed split scored alike after a hold. With the fixed displacement gate, close, edge, i60 and the three groups had no meaningful history or allocations during timing. The distance-scaled test in anchor restored far weights above 0.25 for 87.71–93.21% of native texels on those tracks. These weights measure coverage. They cannot establish correct correspondence.

Stride cut native Sun from 165.07 to 102.26 dense calls per ray and from 31.56 to 22.94 ns/texel. The guide cost 1.94 ns and the remaining passes 2.40 ns on the median stride frame. That leaves 1.26 ns for fine rays, versus 18.59 measured. At that operating point the fine work alone needs roughly a fifteenfold reduction if other costs hold. Even a free guide would leave the stride result well outside budget. The highest-quality held variant spent 49.15 ns on the fine pass alone. The measured M3 costs do not predict another device's throughput.

Thin spent 13.82 ns/texel on Sun. Its 8.73 ns fine pass alone exceeded the entire budget. The additional 2.51 ns for the guide and 2.58 for other passes erased much of the benefit of spending fewer steps. Its seven GPU samples ranged from 14.72 to 73.60 ms. The synchronous fps includes that tail. The fastest native median among all 80 scene and mode pairs was still over budget.

### Visible failure

At native disc poses 9–11 the reference control has a continuous oval of compact light. Dense splits it into changing lobes. Thin nearly loses it in the first pose. Anchor breaks it into bright fragments. The 24-frame horizontal sweep at DPR1 shows the same loss of definition as the knot moves off centre. The lane sequence changes the scale of the dust texture. The still thresholds do not capture these failures.

## Native Sun product

The columns in ns/tx are additive. Each pass equals its coverage times its sample count per ray times its own effective ns/step. The base row includes all passes in its fine column. Rounding is for display.

| Scene | Canvas | Mode | Fine/tx | Steps/ray | ns/step | Fine-ns/tx | Guide/tx | Steps/guide | ns/g-step | Guide-ns/tx | Other-ns/tx | Total-ns/tx | ms | fps |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| sun | native | base | 1.00000 | 165.36 | 2.149 | 355.30 | 0.00000 | 0.00 | 0.000 | 0.00 | 0.00 | 355.30 | 507.67 | 1.81 |
| sun | native | mono | 0.06270 | 165.09 | 2.370 | 24.53 | 0.25026 | 12.00 | 0.641 | 1.92 | 2.72 | 29.18 | 41.69 | 15.86 |
| sun | native | split | 0.06270 | 165.09 | 2.576 | 26.67 | 0.25026 | 12.00 | 0.659 | 1.98 | 2.77 | 31.42 | 44.89 | 10.42 |
| sun | native | adapt | 0.06270 | 165.07 | 2.483 | 25.69 | 0.25026 | 12.00 | 0.763 | 2.29 | 3.58 | 31.56 | 45.10 | 12.92 |
| sun | native | stride | 0.06270 | 102.26 | 2.900 | 18.59 | 0.25026 | 12.00 | 0.646 | 1.94 | 2.40 | 22.94 | 32.77 | 17.05 |
| sun | native | dense | 0.06270 | 325.83 | 2.406 | 49.15 | 0.25026 | 12.00 | 0.699 | 2.10 | 4.38 | 55.64 | 79.49 | 8.47 |
| sun | native | thin | 0.01574 | 101.64 | 5.458 | 8.73 | 0.25026 | 12.00 | 0.837 | 2.51 | 2.58 | 13.82 | 19.75 | 14.66 |
| sun | native | anchor | 0.06270 | 325.93 | 2.407 | 49.19 | 0.25026 | 12.00 | 0.669 | 2.01 | 2.73 | 53.92 | 77.05 | 9.97 |

## Ten scenes

Each cell is GPU march p50 in milliseconds / synchronous frame fps. The control is an unmodified run of the same seven poses. The longer standard flight has a different timing protocol. Values are from exclusive GPU jobs on the local M3.

| Scene | Canvas | base | mono | split | adapt | stride | dense | thin | anchor |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| sun | dpr1 | 95.89 / 9.14 | 9.81 / 54.86 | 11.11 / 42.19 | 12.13 / 39.33 | 8.98 / 35.92 | 20.54 / 28.97 | 6.47 / 60.14 | 17.20 / 38.36 |
| arm | dpr1 | 82.03 / 10.21 | 10.02 / 44.47 | 9.32 / 47.30 | 12.99 / 32.74 | 10.19 / 39.33 | 19.95 / 27.98 | 8.13 / 52.91 | 20.94 / 25.91 |
| disc | dpr1 | 102.45 / 7.78 | 10.65 / 35.77 | 10.30 / 28.63 | 10.91 / 28.42 | 8.61 / 39.02 | 18.31 / 26.01 | 6.17 / 30.13 | 18.40 / 20.36 |
| close | dpr1 | 111.86 / 7.39 | 11.74 / 31.63 | 13.63 / 32.27 | 13.57 / 30.50 | 15.99 / 20.09 | 22.02 / 27.12 | 11.94 / 33.08 | 25.63 / 19.86 |
| edge | dpr1 | 48.16 / 16.24 | 10.65 / 30.97 | 7.97 / 45.13 | 7.52 / 44.08 | 14.26 / 30.67 | 16.19 / 30.11 | 13.97 / 33.59 | 14.23 / 19.41 |
| i60 | dpr1 | 70.42 / 11.61 | 9.43 / 38.31 | 10.03 / 34.26 | 11.09 / 31.85 | 7.68 / 44.87 | 15.25 / 29.77 | 7.91 / 37.12 | 15.02 / 30.77 |
| face | dpr1 | 26.55 / 24.02 | 5.56 / 40.63 | 6.16 / 44.81 | 7.44 / 29.25 | 3.99 / 61.46 | 8.62 / 39.08 | 3.21 / 59.27 | 8.24 / 35.00 |
| antennae | dpr1 | 169.49 / 5.35 | 21.45 / 24.29 | 18.89 / 32.26 | 25.21 / 22.77 | 16.50 / 30.57 | 34.47 / 18.85 | 17.88 / 20.80 | 31.90 / 20.47 |
| minor | dpr1 | 150.73 / 5.88 | 18.58 / 19.86 | 20.72 / 26.56 | 18.32 / 30.26 | 21.29 / 26.02 | 32.64 / 19.85 | 10.51 / 43.05 | 32.88 / 19.88 |
| triple | dpr1 | 68.40 / 9.99 | 13.43 / 30.84 | 11.77 / 33.69 | 11.88 / 31.21 | 9.86 / 43.37 | 18.34 / 28.69 | 8.77 / 39.62 | 18.19 / 26.12 |
| sun | native | 507.67 / 1.81 | 41.69 / 15.86 | 44.89 / 10.42 | 45.10 / 12.92 | 32.77 / 17.05 | 79.49 / 8.47 | 19.75 / 14.66 | 77.05 / 9.97 |
| arm | native | 426.06 / 2.13 | 83.65 / 10.61 | 39.85 / 12.59 | 44.76 / 11.74 | 30.84 / 16.31 | 70.82 / 9.14 | 16.60 / 21.49 | 71.33 / 9.06 |
| disc | native | 536.43 / 1.70 | 46.75 / 11.42 | 47.13 / 11.26 | 46.07 / 11.47 | 36.30 / 11.64 | 82.51 / 8.63 | 19.43 / 13.66 | 83.69 / 7.48 |
| close | native | 545.14 / 1.62 | 48.61 / 8.23 | 46.86 / 10.96 | 52.20 / 9.32 | 42.65 / 10.95 | 97.36 / 6.57 | 18.75 / 14.55 | 89.63 / 6.26 |
| edge | native | 227.67 / 3.51 | 30.21 / 11.03 | 27.02 / 13.92 | 27.71 / 12.65 | 22.32 / 10.42 | 48.83 / 9.48 | 23.05 / 11.39 | 50.61 / 8.60 |
| i60 | native | 350.39 / 2.40 | 32.84 / 11.47 | 35.93 / 11.24 | 31.74 / 12.94 | 32.95 / 11.73 | 58.23 / 7.62 | 17.43 / 14.04 | 59.95 / 8.58 |
| face | native | 140.71 / 5.09 | 20.88 / 10.59 | 23.61 / 13.88 | 21.39 / 12.33 | 16.33 / 17.18 | 25.66 / 13.23 | 18.43 / 10.81 | 23.14 / 13.15 |
| antennae | native | 802.07 / 1.14 | 82.22 / 7.28 | 75.26 / 6.93 | 76.60 / 7.53 | 60.58 / 8.62 | 140.94 / 4.50 | 28.27 / 12.35 | 133.58 / 5.29 |
| minor | native | 692.17 / 1.33 | 75.56 / 8.03 | 72.60 / 6.85 | 70.27 / 8.17 | 59.56 / 7.67 | 119.76 / 5.73 | 32.12 / 9.56 | 125.89 / 5.60 |
| triple | native | 327.56 / 2.59 | 41.44 / 10.88 | 45.51 / 9.82 | 41.06 / 11.73 | 39.26 / 10.48 | 65.59 / 8.16 | 25.73 / 12.31 | 71.38 / 7.56 |

## What ran

The renderer uses a single scene tree. The trials specialize its display march in a benchmark preview. There is one sequence of froxel fill, coarse guide, compact fine trace, resolve and the existing first-frame tent. Point stars remain at display resolution. All reconstruction happens before the detector, in V optical depth and linear band radiance. No vendor feature is used by the kernels. Only the measurement harness needs GPU timestamps. The normal application remains at the renderer from 5063e93a.

- **Guide.** A deterministic ray per 2×2 block of the march grid intersects the union extent of the transformed tree boxes. For a hit, 12 quadratically spaced intervals span the first entry to last exit, including gaps. Each midpoint assembles all containing root grids and calls the same field sampler with VT_DUST, a footprint at least 4% of interval length and no turbulent evaluation. It integrates smooth extinction, unresolved stellar light and froxel light with Beer transmission and the production self-attenuation integral. No compact screens, smooth nebular light or gap correction in the guide. It can miss a thin disc or the nearby cavity. Its phase is fixed. Its column is approximate.
- **Residual.** One fine ray per 4×4 tile uses a blue-noise starting site and a stride of five modulo 16, plus the existing subpixel and step jitter. The ray subtracts the bilinearly sampled guide separately on each side of a 4.2 world-unit radius. A 3×3 tile gather interpolates signed residuals. The target guide is added back, with negative physical totals floored at zero. The eight stellar extinction knots get spatial column weights. There is no neighbourhood clamp. The trial retains the production held mean over 16 phases except in anchor.
- **History.** Both generations of both residuals cover every march texel, including unsampled sites. The guide also stores the first axial moment of optical depth per side. Mono projects both residuals at the combined centroid. Split projects them at their own centroids, falling back to the combined centroid for negligible mass and the spatial knot centroid for an empty guide. Reprojection uses the physical eye including the axial shift. The previous guide at the projected point controls trust by optical-depth change and relative middle-band radiance change. Far confidence also accounts for foreground optical-depth change. Offscreen points, points behind the camera, cuts and scene changes get current estimates. Moving history weight before confidence is 0.52 at a sample and approaches 0.78 away from one. A held view averages the current spatial estimates in the usual full-grid textures.
- **Split limitations.** The fine trace records its foreground prefix at interval sample times. It does not subdivide a step crossing the split. Gap emission and compact hits can land on the other side. Far radiance is already attenuated at its original site. A change of foreground reduces history confidence but does not independently relight the background. This experiment tests two motion vectors without reusing a directional shell. Every selected fine ray still walks to normal termination.
- **Adapt.** In each complete 2×2 group of tiles, a rotating donor compares the variance of four corner residuals in optical depth and signed log middle-band radiance with its neighbours. A neighbour above twice the donor score plus 0.01 can take its ray at a second phase. The highest qualifying score wins. Last-frame scores use the same screen tiles. They can lag under motion. One tile can be left empty and the receiving tile gets two sites. The gather is indexed by original slots, so the influence of a transferred sample is asymmetric. Partial edge tiles keep their slots. Counts in the replay verify the fixed budget.
- **Stride.** With the guide as the deterministic term, compare the guide at the fine site with one guide spacing to the right and down. Require absolute V depth change below 0.06 and middle-band radiance change below 10%. Triple the step only on such rays, in spans without primitive hits and where the vertical constraint was looser than the original along-ray constraint. A tripled step can exceed that constraint. Subtracting the guide controls spatial variation but cannot remove integration bias. Thin repeats this at 8×8, covering only a quarter of the nominal phase cycle during a hold.
- **Dense.** Adaptive 4×4 coverage with half steps on all fine rays. Anchor uses the same density, a sharper inverse-distance Gaussian gather and a moving weight rising from zero at sampled sites to 0.93 elsewhere, before guide confidence. It keeps unsampled residuals on a hold, with a uniform interleave after frame zero, instead of averaging the blurred estimates. The first moving-to-held transition can retain an adaptive first phase. It also widens the displacement gate for distant eyes. These are bundled changes.

## Measurement and scope

Flight poses 26 through 32 follow pose 25. The replay resets the sampling phase and history and starts from 25 again. Each GPU timing sums the passes from the froxel through the first-frame tent, including any extra empty march bands. The benchmark dispatches the compact work once in band zero. It does not preserve the production submit budget on mobile. Copies, point stars and the detector are outside that sum. FPS is 1000 divided by mean synchronous draw-through-queue-completion milliseconds. Screenshots, counter replay and timestamp readback are separate. Short runs have outliers. Do not rank small differences as significant.

For each row use the frame with median summed GPU duration. Its fine pass and guide pass are divided by their respective mean replay work counts. Each product is rays per half-grid texel times calls per ray times effective ns per call. Add the remaining passes to get total ns per texel. This definition preserves additivity even when the individual pass medians occur on different frames. The guide ray count includes box misses, with zero samples for those rays. The fine count excludes stellar gaps and transparent shortcuts while time includes them. The production row assigns the entire measured duration to the fine product. The native grid is 1512×945 and DPR1 is 640×430. Edge rounding gives 89,586 and 17,280 nominal sixteenth-rate rays. The adaptive count is invariant even on cuts.

The prototype reserves 92 bytes per march texel, 131,453,280 bytes at native, in addition to production textures. This is close to the 128 MiB binding limit. Both residual generations, both guide generations and sparse records share this allocation. A larger grid needs a different layout. This is a desktop measurement. Mobile memory, submit pacing, supplementary layers and the unused depth-moment output are unresolved. The prototype clears that output. Rigid placements retain the previous limitations on source ownership, lighting and tidal structure.

## Next questions

1. How much of the error is due to missing transverse detail versus the assumed depth? Compare a dense current residual with motion-compensated history at fixed exposure. Include sharp stellar crossings and the compact nebular sources in separate diagnostics. A two-vector representation can still carry a foreground shadow along with a background source.
2. Could the guide cheaply preserve narrow supports? The 12 samples do not resolve the local dust spectrum. A more expensive guide has to replace substantial fine work. Test with matched camera sequences before adding more passes.
3. Can an independent foreground transmission and unattenuated far integral survive translation at the same sample budget? Split at actual events and carry the star depth curve, then measure its bandwidth and memory. A positive result also needs native and group references plus a device test on mobile.
