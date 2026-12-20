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
