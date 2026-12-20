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
