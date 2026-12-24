# Structure round 10

## Experimental design

Both sides use ISM round 8. The control is 49cc8fc7, including its
repinned gas digests and its own Python conditioning code. The baseline
passed 523 unit tests before any edits. Neither the frozen gallery nor
any digest or test threshold changed here.

The [tuning panel](results/round10/targets.csv) contains the previous
107 objects. For the [holdout](results/round10/held-out/targets.csv),
`holdout.py` excludes the entire frozen gallery and selects single SGA
spirals outside S0, with axis ratio at least 0.55, diameter 0.72–1.35
arcmin, 0.008 < z < 0.06, 130° < RA < 235° and 5° < Dec < 30°. Take
the first 48 matches within five arcseconds of GZ2, ordered by SGA ID.
The table includes Legacy DR10 cutout URLs, reference hashes and GZ2 IDs.
No held-out object supplied tuning feedback. The galaxies are held out,
but each reconstruction still takes that galaxy's image measurements and
available votes as inputs. This measures transfer of a fixed inverse
mapping to new subjects. It cannot estimate blind prediction accuracy.

Run `./morphology.sh` with the local X10 Pro reference tree, its Roman
Astropy environment, SciPy, NumPy, Pillow, scikit-learn, Chrome and the
photoreal packages. It fetches the same pinned GZ2 and S4G tables as
[round 9](MORPHOLOGY.md) and the independent Legacy cutouts. The two
results directories contain every triplet at the same stretch with 0.85
pixel display smoothing. Sky noise and foreground stars remain in Legacy.
All captures use literal angular scale, WebGPU optics, gas and potential
enabled, 8,400 stellar macros and identical seeds, bands and exposures.

## Estimator and model

* Keep the round 9 r-band measurement unchanged on all three images.
  The fixed catalogue ellipse and original scale h determine every
  aperture. Coherent inner A2 ≥ 0.12 flags a bar. Search m = 1…6 and
  both winding signs from 7° to 38° on a logarithmic radial grid from
  1.35 to 3.4h. Require amplitude ≥ 0.045 for a detection. For pitch
  require a reference amplitude ≥ 0.06 and an interior upper optimum.
  A missed detection fails. One-sided light and an oval can win this
  statistic even when people see several arms.
* The old mapping replaced reliable slopes with categorical votes.
  Where the fit resolves winding, give the measured angle 84% weight
  when winding votes exist, with a correction for the steeper launch.
  Retain a clear modal count over a lone m = 1 residual. At the search
  boundary use winding votes and retain the voted count when definite.
  Narrow-arm edits now change both the scatter of stellar centres and
  the cross-arm Gaussian width. Spiral contrast still has its own input.
* GZ2 asks about bar presence. Weak and strong bars here are model
  regimes, not separate GZ2 labels. The live mapper and reconstruction
  share a continuous vote response with separate seed draws for length
  and trapping. The latter uses surviving stellar mass, with deprojected
  A2 support in the replay. A physical size prior tempers the length in
  extended discs. The length mix is 68% prior and 32% image extent where
  available. S4G component shares retain precedence. These priors are
  heuristic. The tabulated input semi-length is distinct from the
  image proxy, whose search ends at 1.55h plus a tip allowance.
* Disc effective bulge size uses the fitted compact component. For
  discs without S4G constraints the assumed scale and intrinsic luminosity
  increase by 11% and 12–36% respectively to allow for the outer break
  and attenuation. This changes the mass budget and is a reconstruction
  assumption, not a display gain. Spheroids use a broader scale. In
  disturbed barred spirals, measured m = 1 amplitude drives more local
  phase drift and a larger share of short arcs. No target names or
  image-side rules enter the generator.
* For the separate surface brightness check, estimate r seeing from
  peripheral round peaks, falling back to 0.95 arcsec when absent.
  The DECam optics model gives 1.146 arcsec in r. Convolve to 1.05
  times the worse FWHM by adding Kolmogorov widths in 5/3 power.
  Compare sky-subtracted median mag/arcsec² inside 0.2h and in
  0.2h-wide rings at 1, 2 and 3h. Contrast is the median upper/lower
  quartile ratio in thin rings at 2–3.5h. Detail is the robust scatter
  after subtracting a 0.13h Gaussian smooth, subtracting the sky variance
  in quadrature and dividing by median light at 2–3.4h. These measures
  still include residual field contamination. Unusable flux is blank.

## Tuning panel

[Full scores](results/round10/summary.txt) ·
[Length and strength distributions](results/round10/bars.txt)

| Criterion | Eligible | Round 9 on ISM 8 | Round 10 |
|---|---:|---:|---:|
| GZ2 bar incidence | 49 | 34 | 42 |
| Legacy dominant arm mode | 54 | 25 | 39 |
| Legacy pitch within 5° | 33 | 15 | 24 |
| Legacy bar flag | 60 | 48 | 40 |
| Compact fraction within 0.10 | 107 | 54 | 59 |
| GZ2 modal arm count | 32 | 26 | 24 |
| GZ2 winding proxy within 5° | 44 | 39 | 25 |

The historical round 9 sheet used the previous ISM. Recapturing after
the merge shifts the GZ2 bar score from 33 to 34 and Legacy count from
26 to 25. All 18 GZ2-positive subjects now clear the image threshold,
along with seven false positives. The overall score remains below the
earlier 45/49. The four previously missed bars are visible.

| Target | Legacy A2 | Round 9 | Round 10 |
|---|---:|---:|---:|
| PGC033028 | .114 | .053 | .173 |
| PGC040202 | .061 | .018 | .164 |
| PGC039560 | .129 | .047 | .197 |
| UGC04200 | .096 | .083 | .282 |

The NGC 7479 two-arm amplitude moves from .310 to .250 against .170.
Pitch moves from 32° to 30° against 34°. The stream on the left breaks
into shorter arcs but the galaxy remains too symmetric. The median
opposite-pixel residual at 1.5–3.5h falls from .172 to .168 against .356.

For the 60 eligible discs, matched median absolute surface brightness
errors at the core, 1h, 2h and 3h change from 0.56, 0.22, 0.27 and 0.26
to 0.21, 0.11, 0.16 and 0.22 mag/arcsec². Only 34 of 107 images have a
usable peripheral seeing estimate.

## Held-out reconstruction

[All measurements](results/round10/held-out/targets.csv) ·
[Summary](results/round10/held-out/summary.txt) ·
[Length and strength distributions](results/round10/held-out/bars.txt)

| Criterion | Eligible | Round 9 | Round 10 |
|---|---:|---:|---:|
| GZ2 bar incidence | 46 | 30 | 40 |
| Legacy dominant arm mode | 45 | 23 | 34 |
| Legacy pitch within 5° | 28 | 10 | 21 |
| Legacy bar flag | 48 | 39 | 27 |
| Compact fraction within 0.10 | 48 | 39 | 35 |
| GZ2 modal arm count | 36 | 31 | 27 |
| GZ2 winding proxy within 5° | 42 | 36 | 23 |

The Legacy detector agrees with 26/46 GZ2 bar decisions and the Legacy
pitch fit falls within 5° of the vote proxy on 13/42. These objectives
conflict. In particular, the new bars are often too prominent. In the
50–75% and ≥75% vote groups, median rendered A2 is 0.198 and 0.295
against 0.109 and 0.107 in the corresponding Legacy images. Median
input semi-length is 6.79 and 7.97 kpc, or 1.16 and 1.33 model disc
scale lengths. These are 10 and 11 targets respectively.

For context, the 555 quality ≥3 S4G decompositions with one exponential
disc of axis ratio ≥0.5 and one Ferrers bar give 10th, 50th and 90th
percentiles of 0.56, 1.02 and 1.71 for truncation radius divided by
disc scale. The 21 GZ2-positive models give 1.09, 1.22 and 1.50.
The sample lacks short bars and has a narrower distribution. This
comparison uses a different selection and IR decompositions. The
current mapping does not reproduce the entire S4G population.

| Matched r statistic | Legacy median | Round 9 median | Round 10 median | Paired median absolute error, 9 → 10 |
|---|---:|---:|---:|---:|
| Core, mag/arcsec² | 19.45 | 20.00 | 19.45 | 0.51 → 0.17 |
| 1h | 21.92 | 21.97 | 21.87 | 0.15 → 0.15 |
| 2h | 23.29 | 23.32 | 23.07 | 0.18 → 0.25 |
| 3h | 24.88 | 24.89 | 24.48 | 0.28 → 0.44 |
| Outer contrast | 1.95 | 1.58 | 1.69 | 0.30 → 0.35 |
| Outer detail | 0.111 | 0.061 | 0.056 | 0.047 → 0.056 |

Seeing came from field sources for 27/48 subjects. The central profile
improves substantially. The disc correction overshoots in the outskirts.
Median contrast moves towards Legacy while individual errors grow.
The small-scale deficit persists after atmospheric matching.

## Edit path

The ridge search skips spur Cartesian frames and tangents, caching the
launch coefficients only for stellar curves. Relocated gas feathers
recompute their geometry. A deformation pass now owns a reusable polar
decomposition workspace and fixed Jacobi pair order. A catalogue worker
on ≥4 logical cores can hand the companion's complete emission, star
sampling and deformation to a single nested worker. Both use the same
module URL. The primary solves the dynamics once and joins the results
in catalogue order. A serial fallback handles missing worker support.
The helper costs an extra JS heap. No budget or cache limit changed.

A production Chrome comparison of serial and parallel paths at seeds 3,
7 and 323, mass ratios 0.75, 1 and 0.4 and times 6, 6.1 and 7 checked
every splat, residual and resolved-star word plus the anchor lists.
All matched, including 26,000 base stars per scene.

## Validation

The TypeScript check, production build, 34 WGSL checks, 525 unit tests
including the repinned digests and 14 Python tests passed. Playwright
passed 29/32 initially. Both missing-fixture cases passed on rerun with
Galaxy-JEPA parity_v1 (eight scenes and integer ABI). The remaining
failure was the existing v4 gallery frame budget. Orbit averaged 41.15 ms
against 16.67 ms, deep zoom 163.14 ms and flight 36.32 ms. Orbit CPU
time was 1.67 ms. Catalogue latency and continuous rendering are separate
measurements. The viewer still misses the frame target.

For edit latency use production previews with Chrome WebGPU and
`tools/perf/stellar-edits.mjs`. Mobile is a 390 × 844 viewport, DPR 3
and 4× CPU throttling on the host, without phone GPU emulation. Measure
through GPU completion on the first settled frame. Skip iteration zero
and the warm scene, leaving 24 edits per viewport per run. Every row
keeps the full 8,400 stellar budget. FRESH=1 varies physical scale per
iteration. Test fresh scenes twice in opposite build orders and pool the
48 latencies for each build. Repeats use one run. Concurrent work on the
host can affect timings.

| Settled ms | Round 9 median / p90 / max | Round 10 median / p90 / max |
|---|---:|---:|
| Desktop fresh | 65.2 / 86.4 / 117.7 | 59.8 / 71.9 / 82.1 |
| Mobile fresh | 74.8 / 113.3 / 139.9 | 68.8 / 91.4 / 114.7 |
| Desktop repeated | 22.1 / 30.9 / 32.8 | 18.6 / 31.0 / 36.5 |
| Mobile repeated | 29.8 / 40.9 / 44.0 | 27.1 / 37.5 / 44.0 |

The historical fresh mobile result was 85/136 ms. In these paired runs
38/48 control edits and 47/48 new edits settled below 100 ms. The one
exception was a preset switch. The p90 goal holds in each run (86.2 and
91.7 ms), with no guarantee of a 100 ms maximum or instant cold start.

[Control fresh](results/round10/before-fresh.csv) ·
[Fresh](results/round10/fresh.csv) ·
[Control repeats](results/round10/before-edits.csv) ·
[Repeats](results/round10/edits.csv)
