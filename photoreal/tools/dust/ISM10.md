# ISM round 10

## Diagnosis

At 90ffa8a7 both packed catalogue SHA-256 checks pass. The structure update moved the default spiral B−I width from the previously reported 163 pc to 155 pc. The measurements below use this merged baseline throughout.

The shared foreground sampled a periodic cube at (.25x, .25y, r + displacement) / .087. The last coordinate changed four times as fast as the others and stayed nearly constant around a circle. The displacement folded the bands. Saturating the difference of two such samples made their edges conspicuous. The cube's .087 scene-unit extent corresponds to 412 pc for this spiral and 386 pc for the bar. It was never an exact radial period because x, y and the displacement also changed.

Setting just the shared modulation to unity removed the rings but widened the cuts to 255 and 382 pc. I inspected whole discs and nuclear crops as I changed the shear, spatial scales and amplitude. Weak shear left broad lanes. A finer texture alone washed out at the 30 pc measurement scale. I also tried dispersing the central packets and reverted that change.

The final field backtraces a softened differential rotation in the plane with the disc's winding sign. Radius controls the amount of shear and nuclear dilution. All three lookups use Cartesian positions. An oblique large-scale displacement bends two differently oriented slices of the existing turbulent cascade. The power law has finite inner and outer cutoffs. The underlying cube still tiles, but the slices have no common translation across the disc. The shear profile and contrast weights are modelling choices. The same three filtered reads run once per eligible pixel. Winding occupies one float in the existing uniform padding. No changes to catalogue size, refinement, fly sampling or detector quality.

## Periodicity regression

From photoreal, run the following against a production preview with Chrome, NumPy and SciPy installed. The first command renders fresh V-band optical depths and exits nonzero on failure. The second exercises synthetic broadband noise, regular rings, spokes and irregular arcs.

```sh
node tools/dust/check-periodicity.mjs http://127.0.0.1:4173
python3 -m unittest discover -s tools/dust
```

The test samples 512 rays and 128 circles in each of two deprojected annuli, 250–1,850 and 1,850–3,450 pc. Smooth at σ = 16 pc. Subtract each line's mean, apply a Hann window along rays and use complete circles without taper. Scan modes 6–20 along rays and 6–80 around circles, retaining wavelengths ≥80 pc. Compare each power bin with bins two and three places to either side. Divide by the mean of all five bins, average over lines and take the maximum. A perfect isolated line approaches five. The narrow peak test alone misses the old broadband ripples.

Also subtract a 45 pc Gaussian background and count gradients within 15° of radial, using equal weight per polar sample. Isotropic orientations give 1/6. The regression limits are 1.5 radial, 2 azimuthal and 25% aligned. These allow scatter beyond the reference measurements. They are engineering thresholds, not confidence intervals. The test does not cover every spatial scale, seed or viewing angle.

For the observational comparison use the [round 9 layout](ISM9.md) and run `python3 tools/dust/periodicity.py DIR PREFIX`. The [PHANGS-HST v1 fields](https://archive.stsci.edu/hlsps/phangs-hst/) use −ln(B/I) in the inner sky aperture. Colour mixes extinction and stellar populations. Mask gaps and omit incomplete cuts. Model results below are maxima across both annuli from the automated preview test.

| Field | Radial | Azimuthal | Aligned |
| --- | ---: | ---: | ---: |
| NGC 1365 | 1.12 | 1.84 | 16.9% |
| NGC 3627 mosaic | 1.04 | 1.42 | 17.0% |
| NGC 4535 | 1.15 | 1.77 | 17.1% |
| NGC 1566 | 1.00 | 1.33 | 18.4% |
| Spiral r9 | 1.04 | 1.22 | 30.2% |
| Barred r9 | 1.17 | 1.67 | 29.5% |
| Spiral r10 | 1.02 | 1.25 | 23.8% |
| Barred r10 | 1.09 | 1.87 | 23.7% |

_NGC 628 is held out for evaluation, so its row was removed from this table (19 Dec 2026). The other fields are unchanged._

## Image checks

Run `python3 tools/dust/morphology.py DIR old new` with the same custom ACS I/V/B readbacks, geometry, arm masks and component thresholds as round 9. Counts cover the central 4 kpc square. Widths are medians on the original 1.2–4.2 kpc radial cuts.

| Disc | B−I pc | B−V pc | Dark components ≥64 pc | Median peak B deficit, mag | Interarm area above unit τ |
| --- | ---: | ---: | ---: | ---: | ---: |
| Spiral r9 | 155 | 282 | 52 | .365 | 10.8% |
| Spiral r10 | 157 | 306 | 47 | .341 | 9.3% |
| Barred r9 | 148 | 244 | 60 | .410 | 3.8% |
| Barred r10 | 144 | 270 | 49 | .321 | 3.0% |

The centres still have more dark features than the five observed fields (9–32), and their median contrasts exceed the observed .215–.311 mag. B−V widths increased. Interarm detections below 128 pc increased from 139 to 188 and 49 to 56. The ≥.5 mag counts decreased from 39 to 37 and 11 to 9. The stronger shear increases local alignment along the lanes while reducing alignment with circles.

I compared 800² linear scene renders at 32, 2 and .5 kpc across, using the same display mapping within each pair. I also checked an offset field and compared nuclear views with native NGC 1566 BVI at matched 6 pc Gaussian smoothing. The new spiral still has a prominent inner lane and the unsmoothed model looks grainy. The concentric bands and curled edges disappear.

## Verification

Both repins and all 523 photoreal unit tests passed. The production build, TypeScript check, 34 WGSL validations and 20 Python tests passed. The root suite passed 970 with one skip. In the temporary root copy only, I decoded the volume path in cpu-core and export-source so their URL pathnames resolved on X10 Pro.

I ran tools/perf/ism-edits.mjs twice, swapping build order. Each build got 42 edits per viewport, including a merger time change. The table gives time in ms to first completed GPU submission. Warm samples exclude the first seven edits per page. The machine was also running browser tests, so these times do not demonstrate a speedup. The phone viewport runs on the same host GPU.

| Viewport | Median r9 → r10 | p90 | Warm median | Warm p90 |
| --- | ---: | ---: | ---: | ---: |
| Desktop | 43.6 → 39.7 | 160.7 → 151.9 | 38.7 → 35.0 | 48.1 → 45.5 |
| Phone | 29.8 → 25.1 | 151.8 → 143.3 | 19.2 → 17.3 | 33.7 → 31.8 |

Playwright used production previews on separate ports with Galaxy-JEPA 048f4d3 parity fixtures. Both runs passed 30 of 32 tests, including both iPhone WebKit cases and all eight GPU parity scenes. Both builds failed the same two desktop checks.

* S5 fly-camera centre brightness differed from its reference by 7.135 codes on both builds, above the six-code limit. The extinction and directional assertions passed.
* The gallery requires less than 16.67 ms per frame. Baseline → candidate means in ms were 43.08 → 42.23 for orbit, 161.43 → 146.97 for deep zoom, 39.18 → 38.34 for flight and 49.44 → 47.57 for scrubbing. Sustained 60 fps remains unmet.
