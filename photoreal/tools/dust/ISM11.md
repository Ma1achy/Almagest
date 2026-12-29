# ISM round 11

Reference commit 426d4419. Both original catalogue hashes reproduced. The candidate also applied cleanly to 073148e4 in a separate checkout. All 68 ISM continuity tests passed there with the same two new hashes.

## What changed

* A cold packet represents a group of clouds. Add a mixing length and a mass-dependent area in quadrature before applying the existing aspect cap and optical-depth normalization. Reduce angular scatter and the share of coherent turbulent variance towards the centre. Keep the existing sheared Cartesian texture. The angular field is still driven by the host, with no imposed nuclear arm count.
* A cleared sibling gets 12% of the coeval continuum instead of 40%. The rest stays with the main fronts. Add 12 pc dispersion to the projected sizes of grouped fronts. Recombination, line fractions, total continuum, DIG and OB donor positions are unchanged. Pink depends on including Hα. F555W is not an Hα filter.
* Keep the extraplanar mass and height distribution. Give the lifted packets inclined major axes with transverse Gaussian σ of 42.5–75 pc before the renderer floor. The width, launch angles, mixing lengths and continuum split are modelling choices. The existing warp still applies to every phase.
* The underlying gas profiles determine whether a settled disc exists. A pure stellar spheroid with supplied gas now uses the same dust and absorbed-energy calculation as an S0. Zero gas still disables dust. The default elliptical is dust-free. Mergers and disturbed non-equilibrium hosts retain their own paths.
* In the outer disc, redistribute more of the cold HI vertical variance into centroid motion. A nearby partial sightline samples less of a cloud, so raise the local projected scatter through the same density mips. No added texture reads, splats, quality reductions or new edit-time solves for gas-backed discs.

## Nuclei and arms

Follow [ISM9](ISM9.md) for the 900² linear ACS F814W/F555W/F435W and optical-depth readbacks at 15.77 Mpc. Run the existing morphology.py and check-periodicity.mjs as in [ISM10](ISM10.md). Counts use a 4 kpc square at 16 pc sampling, σ = 30 pc and the original 64 pc component cut. Widths use the original 1.2–4.2 kpc radial cuts.

| Model | Dark regions | Median peak B deficit, mag | Median B−I / B−V width, pc |
| --- | ---: | ---: | ---: |
| Spiral 10 | 47 | .341 | 157 / 306 |
| Spiral 11 | 35 | .310 | 194 / 340 |
| Barred 10 | 49 | .321 | 144 / 270 |
| Barred 11 | 29 | .316 | 188 / 336 |
| [NGC 1566](https://archive.stsci.edu/hlsps/phangs-hst/ngc1566/) | 12 | .215 | 140 / 147 |

I remeasured the central 2400² pixels of the PHANGS–HST v1 WFC3 science images in F438W, F555W and F814W, binned 4×4 at 17.7 Mpc. The five-field round 9 range was 9–32 detections. The spiral remains high. Wider colour features are the main regression. Peak radial, angular and aligned-gradient statistics were .942 / 1.346 / 23.0% and 1.108 / 1.840 / 22.9%. Both pass the ring guard.

For a second check, use literal 800² linear scenes at zero redshift, ideal space, no deep field, centred with PA and azimuth zero. Set pixel scale in arcsec to 206265 × width in kpc / 15770 / 800. Use the default spiral at 30° inclination. Inspect 32, 8.24, 2, 1 and .5 kpc widths, plus 6 kpc at pan [1,0,0]. Match the 8.24 kpc model and HST image at 20 pc Gaussian σ and 600² samples. In the 100–500 pc annulus, the fraction with B deficit above .10 mag and B−I excess above .06 mag against a 200 pc background fell from 13.4% to 6.3%. NGC 1566 gives 39.4%. Its bright active nucleus affects this background. The centre can look too smooth at 500 pc. A low count alone does not establish realistic covering area.

For the 32 kpc view, smooth at 40 pc σ and measure 3.2–9.4 kpc deprojected against a 200 pc background. Count 5×5 blue maxima brighter by .65 mag. The ACS count fell from 55 to 46 and DECam grz from 45 to 40. Red dips (blue deficit >.12 mag and blue minus red residual >.06) fell from 14.70% to 14.23% and 11.69% to 11.53% respectively. Speckle persists. On 900² Chrome Hubble ACS + Hα display captures at zoom .27 and frozen detector noise, cyan pixels (B > 200, G−R > 30, B−R > 50) fell from 114 to 78. Pink pixels (R > 200, R−G > 35, B > G) rose from 1175 to 1427. These are display diagnostics, not source counts.

## Edge-on and early types

Measure median contiguous full width above unit V optical depth around each column maximum at projected radii 2–4 and 6–8 kpc. Use the same 800² geometry, 32 kpc wide except 25 kpc for 5866. Inclination broadens these widths, which are not vertical scale heights.

| Analogue | Host and overrides | Widths 10 → 11, pc |
| --- | --- | --- |
| edge_on | edge_on, 90° | 1080 / 1120 → 1040 / 1080 |
| 4565 | spiral, seed 4565, warpStrength .4, 87° | 2260 / 2080 → 2200 / 2120 |
| 5746 | barred, seed 5746, 86° | 1960 / 1800 → 2000 / 1760 |
| 5866 | quenched_s0, dust .65, 89° | 531 / 312 → 500 / 312 |
| big-bulge S0 | quenched_s0, dust .7, bulge .74, 84° | 2080 / 1520 → 2040 / 1220 |

The edge_on view shows slight flaring. At pan [1,0,0] and 6 kpc width, the 99th percentile of τV at absolute heights .6–1.5 kpc rose from 1.23 to 2.25. Area above .2 fell from 26.9% to 24.0%. The resulting dark features still look detached and less intricate than the high-latitude dust seen in [NGC 4013](https://esahubble.org/images/opo0107a/) ([Howk & Savage 1999](https://arxiv.org/abs/astro-ph/9810438)). (The 891 and 4594 analogue rows and the NGC 891 image first used here were renamed or removed on 19 Dec 2026: both galaxies are held out for evaluation.) With a 48 kpc frame, warpStrength .75 and warpAngleDeg 90, optical-depth-weighted heights at ±17–19 kpc are −1.78 and +1.76 kpc. Both are within 51 pc of the plane with the warp disabled.

Compare [Legacy Survey cutouts](https://www.legacysurvey.org/viewer/) at 40 pc per pixel using 17.7, 11.9 and 26.6 Mpc for 1566, 4565 and 5746. Match sampling only. Seeing, saturation, sky and JPEG stretches differ. Rotating 4565 and 5746 by −45° and −82°, the strongest log((R+1)/(B+1)) peak near the plane has median half-prominence width 1317 and 1208 pc respectively at 2–4 kpc. Model grz gives 597 and 725 pc after an asinh display stretch. Use σ = 2 px smoothing, prominence ≥.12 and minimum width 3 px in the central 180 rows. The raw τ widths and displayed colour widths are different observables.

For the early-type image comparison turn off the S0 AGN and inspect [NGC 5866](https://esahubble.org/images/opo0624a/). The Sombrero (NGC 4594) is held out for evaluation and is not a reference. Use elliptical, gasFraction .06, dust .8, nDustEmit 4000, 20 kpc at 78° and 86°. The central round patch gives way to a projected layer. This models settled material and misses the disturbed geometry of [Centaurus A](https://esahubble.org/images/heic1110a/). These Hubble comparisons are morphological.

## Inside the disc

Use the S5 pose from tests/dust.spec.ts, seed 628, at 68° and 32° square. Reproject the [Gaia EDR3 colour panorama](https://www.esa.int/media/the-colour-of-the-sky-from-gaia-s-early-data-release-3) assuming a Hammer projection centred on the Galactic centre. Credit ESA/Gaia/DPAC with acknowledgement to A. Moitinho, [CC BY-SA 3.0 IGO](https://creativecommons.org/licenses/by-sa/3.0/igo/). Gaia measures integrated stellar light and uses its own stretch.

On 800² display images take the standard deviation of the difference of σ = 2 and 14 px Gaussian smooths divided by the mean intensity, using mean RGB in columns 100–699, rows 200–339 and 460–599. Off-plane contrast rose from .039 to .071 at 68° and .037 to .058 at 32°. Gaia gives .060 and .062. The central strip remains too dark and straight. Mean brightness in rows 390–409 relative to 330–469 is .37 and .38 versus Gaia .86 and .87. The separate 512² S5 display test now passes without changing its brightness anchor.

## Verification

The production build, TypeScript, 526 photoreal unit tests, 34 WGSL validations and 20 Python tests passed. Root tests passed 970 with one skip. In the temporary root copy only, cpu-core and export-source decoded their URL pathnames to handle the space in the volume name.

The 32 Playwright cases used separate production servers and the Galaxy-JEPA 048f4d3 parity fixtures. Both builds passed all eight GPU parity scenes and both iPhone WebKit cases. Baseline passed 29. The S5 anchor, viewer device selection and gallery timing failed. Candidate passed 30 on the first run. The desktop ALEXA survey found two visible peaks out of ten, requiring more than 2.5. This also happened on the baseline in isolation. The full desktop survey rerun passed with three. No test thresholds changed.

The gallery still fails 16.67 ms per frame. On this shared host, baseline → candidate times in ms were 42.50 → 43.46 orbit, 163.18 → 174.72 deep zoom, 38.27 → 66.49 flight and 48.28 → 51.66 scrubbing. These runs overlapped other workloads.

Run tools/perf/ism-edits.mjs twice with the two production URLs in opposite orders. Each build got 42 edits per viewport. Warm excludes the first seven per page. These measure time to first completed GPU submission, including generation but excluding OS presentation. The phone viewport uses the host GPU.

| Viewport | Median ms 10 → 11 | p90 | Warm median | Warm p90 |
| --- | ---: | ---: | ---: | ---: |
| Desktop | 39.2 → 39.5 | 127.6 → 159.7 | 33.7 → 33.8 | 46.0 → 46.2 |
| Phone | 32.9 → 35.0 | 174.7 → 157.4 | 26.5 → 24.7 | 34.6 → 40.7 |

I repeated just the gallery benchmark in fresh pages in both orders. The last baseline page lost its GPU instance and ran again in a fresh browser. Flight took 41.60 and 37.61 ms on baseline, 36.29 and 38.95 ms on candidate. The 66.49 ms flight result did not repeat. Deep zoom remained slow at 152.72 and 157.55 ms versus 197.48 and 157.85 ms. These timings do not establish a speedup.
