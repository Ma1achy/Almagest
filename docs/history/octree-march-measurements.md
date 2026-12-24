# Octree display march experiments at 7ad92f04

These are acceptance results for proposed changes to the portable WGSL march. The timings are specific to an M3 Pro. Each column gives the median GPU time in nanoseconds per half-resolution texel at 3024 × 1890, with production coverage, projection and all eight row bands. One warmup preceded five timed repetitions alternating order on the same camera and jitter. Each experiment includes a second unchanged control. Counts came from separate instrumented dispatches. The timing excludes the detector, reconstruction and other frame passes.

The display comparison uses ten held cameras at 1280 × 860 and 3024 × 1890. Disc is the pose at flight index 60. Each capture uses a fresh optical accumulation of 16 phases. Error is the maximum absolute RGB difference per pixel in the displayed image. A small p99 can hide isolated errors at bright stellar depths.

The earlier DPR1 midpoint reference and the unchanged renderer differ by more than four codes on 87.20% of Sun pixels and 3.07% of disc60 pixels. For those pixels no value can pass a simultaneous two-code limit against both images. The reference has eight angular phases, samples every parsec and every quarter parsec near the eye, and shares the production field and froxel. It tests integration accuracy. It does not independently validate lighting or field calibration.

## GAMER arithmetic

| Variant | Sun | Close | Face | Max change DPR1 / native | Pixels above two DPR1 / native |
|---|---:|---:|---:|---:|---:|
| Control A | 324.34 | 330.47 | 78.01 | | |
| Biased reciprocal | 322.30 | 336.34 | 79.90 | 1 / 1 | 0 / 0 |
| Seven linear blends | 327.54 | 338.40 | 80.80 | 1 / 3 | 0 / 2 |
| Both | 312.95 | 321.65 | 78.28 | 1 / 3 | 0 / 2 |
| Binary16 weights | 327.56 | 349.40 | 82.04 | 5 / 51 | 6 / 308 |
| Fused band exponentials | 312.80 | 331.13 | 77.01 | 1 / 1 | 0 / 0 |
| Dense GAMER disabled | 164.33 | 191.52 | 53.55 | | |
| Control B | 306.53 | 321.85 | 76.92 | | |

For unsigned corner hash h the plane index is the top two bits of the low word of
`(h >> 2) * 0x55555555 + 0x15555555`. The two sign bits are unchanged. The blend variant interpolates corner dot products in x, y, z order. The binary16 probe rounds the two products of spectral amplitude and footprint weight via pack2x16float and unpack2x16float. This tests portable conversion and precision. It cannot measure a native half arithmetic pipeline. The fused variant accumulates log LUT reads before one vector exponential.

All five retain median / p99 differences of 8 / 25 at Sun and 1 / 6 at disc60 against the fine reference. The worst binary16 outlier was in the arm view. The apparent speed gains are within the variation between controls or inconsistent across cameras. Keep the original arithmetic.

## Depth sampling, cooperation and attenuation

| Variant | Sun | Close | Face | Max change DPR1 / native | Pixels above two DPR1 / native |
|---|---:|---:|---:|---:|---:|
| Control A | 319.25 | 339.04 | 80.07 | | |
| Reuse within 0.015 periods | 340.90 | 352.23 | 83.77 | 1 / 4 | 0 / 4 |
| Reuse within 0.05 periods | 339.49 | 354.03 | 84.46 | 4 / 46 | 37 / 941 |
| Shared gradient IDs | 473.21 | 476.62 | 108.90 | 1 / 4 | 0 / 5 |
| Zero transmission | 321.37 | 344.03 | 90.29 | 1 / 4 | 0 / 1 |
| Zero cavity factor | 314.82 | 334.64 | 80.38 | 1 / 4 | 0 / 1 |
| Control B | 312.03 | 336.44 | 78.90 | | |

Depth reuse holds only octave zero within the specified radius in the rotated lattice. Each single-system span without a screen starts fresh. All weights, other octaves and Beer integrals remain per step. The local transport integral is exact for the modified piecewise density. Reusing a sample cannot preserve the original unknown optical depth between anchors.

The 16 × 2 workgroup shares a 4 KiB direct-mapped cache. One atomic word holds a valid bit, three nine-bit biased signed vertex coordinates and four gradient bits. A collision or out-of-range coordinate falls back to the original hash. Threads can never pair a new key with a stale gradient. This preserves the gradient IDs while floating-point contraction may change. The shared lookup cost more than direct evaluation on every camera.

The display terminates above optical depth seven in the least extinct band, well before numerical zero transmission. Even small nonzero transmission may expose an arbitrarily bright background. This zero-limit probe gives no useful cutoff. The zero cavity factor can safely suppress the local disc contribution but offers little opportunity. A useful nonzero bound would need remaining source strengths, spectral attenuation and the display response including exposure.

## Cavity bounds and pending screens

A closest-point test in local xy rejects spans that miss both the solar blend and the shell. The padded support radius is the larger of twice the in-plane radius and that radius plus half the shell width. A possible intersection retains the exact local wall and layer evaluation at every sample. Overlapping systems use the original path. A separate experiment caches the next sorted hit depth and enters the event loop only at a crossing. It retains a scalar comparison per step.

| Variant | Sun | Close | Face | Max change DPR1 / native | Pixels above two DPR1 / native |
|---|---:|---:|---:|---:|---:|
| Control A | 312.65 | 323.77 | 81.50 |  |  |
| Cavity support | 314.10 | 329.49 | 83.50 | 1 / 1 | 0 / 0 |
| Next depth | 319.94 | 333.48 | 82.09 | 1 / 1 | 0 / 0 |
| Both | 313.36 | 333.35 | 77.78 | 1 / 1 | 0 / 0 |
| Control B | 310.14 | 330.43 | 76.05 |  |  |

The combined Sun and close times exceed both controls. Face falls within the spread. Keep both original paths. The cost of compiling out primitives includes sorted lists and event integration. The support test and next-depth cache cannot reclaim all of that time.

## Source spectra and vertical profiles

The three changes use the same two controls as the cavity test. The first loads the eight spectra once per ray. The second caches geometry and diffuse ionized gas data until the active system changes, evaluates three vertical profiles as a vector and reuses the molecular factor for clumps. The third skips the unused analytic spheroid or peanut solution when the bulge weight is exactly zero or one.

| Variant | Sun | Close | Face | Max change DPR1 / native | Pixels above two DPR1 / native |
|---|---:|---:|---:|---:|---:|
| Spectra | 346.79 | 357.56 | 86.69 | 1 / 3 | 0 / 3 |
| Geometry and gas | 314.47 | 346.08 | 79.21 | 1 / 1 | 0 / 0 |
| Bulge endpoints | 311.01 | 335.60 | 76.74 | 1 / 1 | 0 / 0 |
| All three | 337.39 | 354.27 | 83.72 | 1 / 3 | 0 / 4 |

Together the changes cost 8.5% more at Sun, 8.3% at close and 3.7% at face against the pooled control medians. The tests retain position-dependent scale heights. They do not establish a closed-form integral along a general chord with varying radius, sources and attenuation.

## Merged transport across rigid placements

The CPU test compares a single tree cursor with a direct sum over three analytic discs on six rays. Two supports overlap and one lies across a gap. The direct sum reconstructs local coordinates independently. Optical depths and intensities agree to five decimal places at spacing 1/2048 in both directions, including a band with zero opacity.

In a separate preview, each rigid system uses a local root grid from the same node pool, with a layer for its stellar map and a block of spectra. Density and emission are combined in world depth. The GPU comparison replaces cached dense lookup with containment checks and root descent over all systems at every dense sample. Both sides retain the same span schedule, gap treatment, lighting, events and thin-span approximation. These checks cannot detect missing support skipped by both paths.

Taking a direction from the first system and a step hint from the last produced a diagonal error at native antennae. A second probe transforms the direction per system and takes the tightest local constraint at entry and at each sample. The table gives median native ns/texel from one interleaved run. Maxima compare each variant with its corresponding dense scan.

| Scene | Original preview | Tightest step | Tightest step, scan | Original max DPR1 / native | Tightest max DPR1 / native |
|---|---:|---:|---:|---:|---:|
| triple | 203.18 | 207.46 | 220.18 | 1 / 1 | 1 / 2 |
| antennae | 530.17 | 533.81 | 597.50 | 2 / 19 | 1 / 1 |
| minor | 477.90 | 483.35 | 534.93 | 1 / 2 | 1 / 1 |

The tightest-step experiment removed the 1,445 native antennae outliers above two. This is a three-scene diagnostic. The initial preview also changed eight single-system pixels by more than two at native and raised Sun flight cost from 306.81 to 354.18 ns/texel. The existing three group views lack stellar fields and cannot serve as two-level targets for restored light. The preview still needs a geometric parent, reliable source ownership beyond static assembly, independent illumination checks, and a matching CPU overlap limit. Keep it out of production.

## Repeated production flight and fixed-camera ladder

The renderer is unchanged. The first three columns in each ladder cell are samples per ray, ns/texel and effective ns/step. All measurements are native. Compiling out work changes register allocation and sometimes the number of samples.

| Rung | sun steps / ns per texel / ns per step | close steps / ns per texel / ns per step | face steps / ns per texel / ns per step |
|---|---:|---:|---:|
| walk | 196.45 / 8.70 / 0.044 | 205.14 / 13.68 / 0.067 | 66.04 / 5.29 / 0.080 |
| bare | 190.90 / 14.22 / 0.074 | 188.02 / 19.03 / 0.101 | 66.04 / 8.44 / 0.128 |
| smooth | 164.07 / 68.58 / 0.418 | 186.02 / 86.66 / 0.466 | 41.49 / 20.92 / 0.504 |
| gamer | 165.61 / 205.08 / 1.238 | 185.45 / 213.89 / 1.153 | 41.49 / 45.47 / 1.096 |
| light | 165.61 / 223.04 / 1.347 | 185.45 / 234.64 / 1.265 | 41.49 / 50.20 / 1.210 |
| hits | 165.34 / 266.62 / 1.613 | 185.15 / 268.67 / 1.451 | 41.49 / 64.66 / 1.559 |
| gap | 165.34 / 264.64 / 1.601 | 185.15 / 278.01 / 1.502 | 41.49 / 67.43 / 1.625 |
| stars | 165.34 / 306.49 / 1.854 | 185.15 / 324.05 / 1.750 | 41.49 / 76.23 / 1.837 |
| full | 165.34 / 311.02 / 1.881 | 185.15 / 329.86 / 1.782 | 41.49 / 79.02 / 1.905 |
| fullNoGamer | 163.79 / 164.30 / 1.003 | 185.68 / 190.59 / 1.026 | 41.49 / 51.70 / 1.246 |

The GAMER increments are 0.820, 0.687 and 0.592 ns/step, averaging 0.700. Disabling it in the full Sun kernel still costs 164.30 ns/texel against a 5.6 budget. The small negative Sun gap increment is within timing noise.

On the frozen DPR1 displays, Sun median / p99 errors against the fine reference are 8 / 25 for the octree and 4 / 42 for live. At disc60 they are 1 / 6 and 3 / 21. Against live the octree scores 10 / 40 and 3 / 21 respectively at DPR1, 10 / 38 and 3 / 20 at native. No native fine display was available.

March p50 and flight fps. Steps count vt_sample calls per half-resolution texel at three flight quartiles, median, excluding gap-only stellar work. Effective ns/step includes other march work. Placed rows remain invalid for visual comparisons.

| Scene | Canvas | Steps/ray | ns/step | ns/texel | March ms | fps |
|---|---|---:|---:|---:|---:|---:|
| sun | dpr1 | 165.82 | 1.859 | 308.32 | 84.85 | 10.53 |
| arm | dpr1 | 146.28 | 1.783 | 260.83 | 71.78 | 12.60 |
| disc | dpr1 | 127.81 | 2.606 | 333.12 | 91.67 | 10.61 |
| close | dpr1 | 183.97 | 1.812 | 333.43 | 91.76 | 9.78 |
| edge | dpr1 | 66.70 | 2.330 | 155.42 | 42.77 | 18.23 |
| i60 | dpr1 | 109.37 | 1.923 | 210.29 | 57.87 | 14.26 |
| face | dpr1 | 39.61 | 1.852 | 73.38 | 20.20 | 30.17 |
| antennae | dpr1 | 59.10 | 1.710 | 101.06 | 27.81 | 25.19 |
| minor | dpr1 | 66.60 | 1.701 | 113.27 | 31.17 | 24.20 |
| triple | dpr1 | 44.69 | 1.561 | 69.77 | 19.20 | 33.48 |
| sun | native | 165.47 | 1.854 | 306.81 | 438.38 | 2.13 |
| arm | native | 145.96 | 1.793 | 261.76 | 374.01 | 2.50 |
| disc | native | 128.03 | 2.734 | 350.08 | 500.20 | 2.03 |
| close | native | 181.99 | 1.773 | 322.74 | 461.15 | 1.93 |
| edge | native | 65.48 | 2.052 | 134.39 | 192.02 | 4.29 |
| i60 | native | 108.59 | 1.916 | 208.09 | 297.32 | 2.90 |
| face | native | 40.78 | 1.780 | 72.58 | 103.71 | 6.96 |
| antennae | native | 58.24 | 1.614 | 94.02 | 134.33 | 5.63 |
| minor | native | 66.41 | 1.722 | 114.35 | 163.39 | 5.08 |
| triple | native | 42.55 | 1.687 | 71.78 | 102.56 | 6.96 |
