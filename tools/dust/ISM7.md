# ISM round 7

Only material strongly captured by the curved gas fronts gets the full 4:1 elongation. The rest now has seeded angular scatter. The shader replaces the thin oscillating stripe inside each packet with a mixture of Gaussian columns. A shock compresses one sky coordinate. A cold knot can compress both, fading back to the extended column for grazing views. Each component has unit integral before clipping and turbulent modulation. This keeps soft wings without changing the mass ledger, draw count or texture fetch count.

## What the images measure

I used the central 2400² pixels of the [PHANGS-HST v1 drizzled science images](https://archive.stsci.edu/hlsps/phangs-hst/) from MAST, averaging 4×4 blocks. The filters are WFC3 F438W, with F555W and F814W. Adopted distances in table order are 19.57, 11.32 and 15.77 Mpc. E(B−V) here is **local differential reddening**. I estimated intrinsic B−V from a 300 pc Gaussian and subtracted it from the 30 pc colour, smoothing flux before taking ratios. Stellar populations, foreground light and gaps affect the result. It is not an absolute dust screen measurement.

The first two columns give 16th, 50th and 84th percentile half-prominence widths in pc. I repeated the round 6 colour cuts with a fresh baseline at ab41d379. The cuts include interarm peaks. The last columns use a common central 4 kpc sky aperture. Fit log mean Fourier power against log spatial frequency in eight log bins over 120–600 pc wavelengths after removing the weighted mean and applying a Hann window. Q is the magnitude of the power-weighted mean of exp(2iθ) over that band. Zero indicates no net preferred axis. Opposite arms can give strong local alignment even with low global Q.

| Field | B−I widths | B−V widths | B−V slope | Q |
| --- | --- | --- | ---: | ---: |
| NGC 1365 | 69 / 129 / 296 | 70 / 130 / 298 | −3.17 | .063 |
| NGC 3627 mosaic | 87 / 158 / 312 | 109 / 192 / 361 | −3.51 | .216 |
| NGC 4535 | 67 / 113 / 220 | 65 / 105 / 203 | −2.11 | .085 |
| Spiral before | 141 / 250 / 482 | 225 / 411 / 889 | −2.98 | .061 |
| Spiral after | 136 / 245 / 446 | 211 / 359 / 773 | −2.87 | .072 |
| Barred before | 136 / 226 / 461 | 245 / 461 / 899 | −3.13 | .248 |
| Barred after | 127 / 215 / 443 | 201 / 417 / 809 | −3.08 | .186 |

_NGC 628 is held out for evaluation, so its row was removed from this table (19 Dec 2026). The other fields are unchanged._

The model colour spectra now fall within the reference range. **Colour peaks remain too broad** even though the thin, parallel marks are gone. In particular the barred disc still has isolated knots. Concentrating more mass into their cores reduced the measured width but made the disc visibly speckled. I retained extended wings. The intrinsic extinction readback (1.086 τV), measured separately with the ISM6 thresholds, gives the following results.

| Model | Aᵥ widths (pc) | Aᵥ slope | Q |
| --- | --- | ---: | ---: |
| Spiral before | 48 / 73 / 127 | −2.96 | .063 |
| Spiral after | 61 / 96 / 157 | −3.09 | .061 |
| Barred before | 59 / 82 / 156 | −3.91 | .253 |
| Barred after | 61 / 85 / 139 | −3.07 | .084 |

To repeat, run `python3 tools/dust/morphology.py DIR before after` from photoreal. Supply the binned maps as `1365_f438w.npy` etc. Use the field names in the script. Model inputs are `beforespiral.scene`, `beforespiral.tauV` etc., little-endian float32, 900² planar ACS I/V/B and one plane of τV. Use literal geometry at 0.20″ per pixel, 15.77 Mpc, z=0, no deep field, default presets at inclinations 44.7° and 24°, PA zero. Model cuts cover 1.2–4.2 kpc deprojected. HST cuts cover 0.3–4.2 kpc on the sky, stopping at 48% of the image width. Display comparisons use HST + Hα with an Ideal camera, gain .215, 600 s, fixed noise, zoom 2.45 and 2.30. The display is independent of the linear measurements.

## Feathers

[Mandowara et al. 2022, table 4](https://arxiv.org/pdf/2110.04108#page=18) remeasure the La Vigne et al. sample. I used a rising spacing prior with seeded scatter. It was first 0.38 + 0.16 R in kpc, informed by NGC 628's spacings; NGC 628 is held out for evaluation, so on 19 Dec 2026 it became 0.36 + 0.073 R, a least-squares line through the table's 46 spacings in the 12 galaxies that are not held out (NGC 628, 1300, 4736, 5055 and 5236 dropped; ranges at their midpoints; rms 0.32 kpc). This is an interpolation choice across discs. The arm-to-arm separation is a different length.

The continuity test measures each model arm from its launch boundary to corotation using the logarithmic spiral arc. Count outward trajectories with at least 300 pc radial travel. The supported subset has aligned molecular centres within 150 pc at both one-quarter and halfway along the trajectory. These counts measure model support, not independently traced sky detections. Angles are relative to the nominal host pitch at launch. The pitch difference decreases by a median 22–24° by halfway.

| Arm | Arc (kpc) | Launches / supported | Launches per kpc | Gap p16 / median / p84 (kpc) | Median pitch excess | Median chord to halfway (kpc) |
| --- | ---: | ---: | ---: | --- | ---: | ---: |
| Spiral 1 | 22.14 | 20 / 9 | .90 | .44 / 1.19 / 1.63 | 46° | 1.09 |
| Spiral 2 | 22.14 | 19 / 9 | .86 | .53 / 1.10 / 1.39 | 44° | 1.22 |
| Barred 1 | 14.81 | 9 / 2 | .61 | .89 / 1.34 / 2.53 | 45° | 1.21 |
| Barred 2 | 14.81 | 9 / 3 | .61 | 1.07 / 1.49 / 1.94 | 43° | 1.17 |

## Structure integration

I tested a temporary source merge with 7ec0c7da. The changes leave the stellar halo, lighting, observation controls and shared structure interface alone. Median B−I widths with both changes were 245 and 222 pc. The 59 ISM checks passed after resolving the catalogue hash conflict with the following combined SHA-256 values.

- Spiral `7ca405f4347f7ce41f62047c8478d3d4fcb10ca608865fca4e3a817343bf5333`
- Barred `b1fc8ebc553436e380879f8e266612c11e8b364268a1ccede7d2ad7bb37fdda3`

## Local alignment and editing

The structure tensor measures local combing even when orientation varies around the disc. I measured gradients of log(1 + τV) after Gaussian smoothing at σ = 1 pixel and averaged the tensor at σ = 8 pixels. In the 1.2–4.2 kpc sky annulus with smoothed τV above .1, median coherence fell from .627 to .278 for the spiral and .498 to .184 for the bar. The fraction of pixels above .6 fell from 53.7% to 14.9% and from 33.5% to 4.7%. This diagnostic includes the lanes themselves.

I alternated production builds on the same host using `tools/perf/ism-edits.mjs` with three sets of seven edits per preset and viewport at unchanged quality. Median time to the first completed GPU submission went from 102.8 to 92.5 ms on desktop and 68.3 to 66.9 ms at phone viewport size. This measures submission latency on the test host. It does not establish sustained frame rate or performance on physical phones.

## Verification

TypeScript, production build, 34 WGSL validations, 507 photoreal unit tests and 11 Python tests passed. The root suite passed 970 tests with one skip after decoding the volume path in two tests in the temporary copy. The repository retains those original tests. Both WebKit cases passed. The S5 extinction and display checks passed standalone and with structure round 7.

Desktop Playwright passed 22 of 30 cases after supplying the missing parity fixtures. All eight remaining failures reproduced at ab41d379. They cover device-loss HDR equality, HDF area, PNG camera metadata, kernel upload count, a hidden read-noise control, PyTorch flux parity (2.689% on both builds), 32× zoom brightness and the v4 gallery. With the gallery timeout extended, the isolated E0 sky corner reached 58 before and 79 after against a limit of 2. Reproduction establishes a baseline failure, not identical output. No acceptance limits changed.
