# ISM round 8

I reproduced the two merged catalogue hashes at d35f585d before editing. The comparisons use that commit, including structure rounds 6 and 7.

## Geometry and contrast

The launch sequence now accumulates independent seeded intervals along each arm. A separate draw gives the radial reach of 0.48–1.66 kpc before the corotation taper. Two interleaved sets of parcels can follow distinct neighbouring trajectories. The capture fades when the sheared trajectory approaches its perturbed parent from the trailing side, and again before half an arm spacing. The bar keeps its existing spine. Material intended for feathers can still join that spine inside the bar.

The continuity test probes both windings. Outside a 150 pc tolerance around the arm it finds no strong upstream captures in the sampled spiral. The round 7 two-point support test finds 17/24 and 13/24 trajectories on the two spiral arms, 3/8 and 4/9 on the barred arms. Median changes in pitch by halfway are 18°, 20°, 25° and 23°. These are model trajectories. The test does not identify individual feathers in an image.

For the surface density ratio I used a 1 kpc full-width mask around the kinematic spiral, from the larger of 2 kpc or 1.1 effective bar lengths to corotation. The test integrates the H₂ field on a 64 × 128 polar mesh with area weights. It separately assigns each dust packet's integrated column to its centroid. The latter includes atomic and lifted gas. The comparison with a CO contrast of 2–5 is approximate. No CO line transfer is involved.

| Arm / interarm | H₂ before | H₂ after | Dust before | Dust after |
| --- | ---: | ---: | ---: | ---: |
| Spiral | 4.23 | 4.74 | 3.39 | 3.82 |
| Barred | 3.35 | 3.71 | 2.60 | 2.65 |

The barred ratio changed little. Much of the difference in appearance comes from changing the projected shape and variance of diffuse clouds. A curved narrow component shares the column with the original Gaussian wings. The model retains the draw count, texture lookups and dust mass. The interarm region still contains individual dark knots.

## H II association

Gas intercepts a greater share of ionising photons near a compressed birth cloud. I used a Gaussian covering factor with 210 pc dispersion in the disc plane plus a diffuse floor. The width, relative gain and floor are modelling choices. Normalisation retains the total rate. No donor moves in order to match a measured lane.

I used the round 6 definition with 1,520 nebular and 4,600 dust slots, excluding the central 0.35 scene units. Measure the share of intrinsic compact line luminosity within each radius of an elongated diffuse H₂ centre. This excludes the natal GMC. A quarter-turn of each emitter provides a control at the same galactocentric radius. Values are medians over seeds 628, 1300, 1365, 3627, 4535, 1566, 715 and 42.

| Preset | Radius | Before | After | Rotated after |
| --- | ---: | ---: | ---: | ---: |
| Spiral | 150 pc | 42.0% | 66.1% | 1.0% |
| Spiral | 300 pc | 66.8% | 88.4% | 2.8% |
| Spiral | 500 pc | 81.4% | 94.7% | 5.2% |
| Barred | 150 pc | 17.7% | 47.3% | 0.3% |
| Barred | 300 pc | 36.2% | 80.5% | 0.6% |
| Barred | 500 pc | 50.3% | 89.2% | 1.4% |

At 300 pc individual seeds range from 73–93% and 56–88%. The original 68% is not a per-galaxy lower bound. I also rounded projected coordinates to 0.20″ pixels at 9.84, 11.32, 15.77, 17.7 and 19.57 Mpc before deprojecting at 44.7° and 24°. Median association ranges from 87.9–88.7% and 79.7–80.6%. This checks sampling only. Extinction, detection and blending of real sources are outside this statistic.

## PHANGS–HST

I repeated the [round 7 method](ISM7.md) on the [MAST science images](https://archive.stsci.edu/hlsp/phangs/phangs-hst), including NGC 1566 at [17.7 Mpc](https://academic.oup.com/mnras/article/520/4/4902/6987280). The central 2400 × 2400 detector pixels are binned 4 × 4. The central crop is centred on the file, which can be offset from the nucleus. Differential E(B−V) is the 30 pc B−V colour minus the 300 pc local reference, after smoothing each band's flux. Population gradients and foreground light contribute. No absolute reddening calibration is implied.

Run `python3 tools/dust/morphology.py DIR before after` from photoreal with the inputs specified in ISM7.md and the additional 1566_f438w, 1566_f555w and 1566_f814w arrays. These are half-prominence widths of colour peaks in pc, including interarm features. The final two columns describe local B−V residual power on 120–600 pc scales.

| Field | Median B−I | Median B−V | Slope | Q |
| --- | ---: | ---: | ---: | ---: |
| NGC 1365 | 129 | 130 | −3.17 | .063 |
| NGC 3627 | 158 | 192 | −3.51 | .216 |
| NGC 4535 | 113 | 105 | −2.11 | .085 |
| NGC 1566 | 140 | 147 | −3.30 | .128 |
| Spiral before | 245 | 373 | −2.87 | .076 |
| Spiral after | 223 | 310 | −3.07 | .109 |
| Barred before | 222 | 376 | −3.04 | .180 |
| Barred after | 215 | 326 | −2.84 | .086 |

_NGC 628 is held out for evaluation, so its row was removed from this table (19 Dec 2026). The other fields are unchanged._

**Widths remain above the reference range.** In the same 1.2–6.5 kpc deprojected annulus the median of τV after 2-pixel Gaussian smoothing falls from 0.497 to 0.419 and 0.357 to 0.285. This includes the arms. The fraction above unit optical depth changes from 28.3% to 28.1% and 17.1% to 15.7%. Strong knots remain. Median local coherence rises from .278 to .523 and .184 to .439. This statistic includes coherent filaments as well as unwanted stripes.

I inspected the spiral and barred display and extinction pairs through the iterations. Heavy two-axis compression produced speckles despite reducing the intrinsic extinction widths. Straight transverse compression of every elongated packet produced scratches. Very broad diffuse envelopes increased the barred B−I width to 308 pc. Giving atomic and molecular parcels the same narrow width pushed the S5 fly-through band to 131 against 124 ± 6. The selected intermediate atomic envelope gives 127, with centre 72 and a vertical to horizontal gradient ratio of 1.013. No tolerance changed.

## Verification

The production build, TypeScript, all 34 WGSL files, 518 photoreal unit tests and 11 Python tests passed. The root run passed 970 tests with one skip after decoding the space in the volume path in two tests in a temporary copy. The repository still has the original root tests.

Playwright passed 25/32, including S5, detector footprints and both iPhone WebKit cases. All seven desktop failures reproduced on d35f585d. They cover HDR equality after device loss, PNG metadata, kernel uploads, a conditional control timeout, PyTorch flux parity, 32× zoom brightness and the gallery timeout. With the ABI v2 fixtures from Galaxy-JEPA 048f4d3 the first elliptical band had a 2.204% integrated flux error on both builds against a 1.5% limit. Reproducing a failure does not imply identical results on every frame.

The production edit benchmark alternated the two builds for three sets of seven edits per viewport at unchanged quality. Median latency to first completed GPU submission was 74.4 → 75.6 ms desktop and 57.6 → 58.3 ms phone-sized. The corresponding 90th percentiles were 105.1 → 96.7 and 82.8 → 76.6 ms. These are host measurements with viewport emulation. They do not establish frame rate on a physical phone.
