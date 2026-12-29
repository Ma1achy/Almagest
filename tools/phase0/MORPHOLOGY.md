# Structure round 9

## Diagnosis

In the frozen gallery, every Legacy spiral or barred job overlays only
`seed`, `intrinsicLum1e6LsunR` and `kpcPerUnit`. Sky position, PA,
inclination, redshift and extent reach the observation. The Hubble string
only chose a recipe. Both recipes use two arms. The spiral starts at bar
0.12, the barred recipe at 0.92 with a 1.18-unit bar and inner ring.
S0 was treated as spiral. Several of the reviewer's weak-bar examples
carry SB labels. The live GZ2 mapper was never called on these jobs.
Its old bar transform also jumped from 0.128 to 0.558 around 32% votes.

The isolated generator accepts other counts. However, even a modest bar
fully locked the launch by 0.32, extra winding began at 0.15, and almost
all cold-disc crowding, narrowing and knot strength required trapping.
In potential mode a missing pitch edit left the residual at zero.
Two-arm defaults in the merger adapter and the static companion harmonic
were real problems, but neither path explains the isolated sample.

The new scene keeps an independent spiral response, fades the bar lock
through 0.65 and reserves extra shear for strong bars. It limits phase
scatter relative to arm spacing, reduces the one-sided mode in crowded
patterns and disperses the stream between associations on either side
of a strong bar. No screen-space left/right rule is used. The same
stellar sampling lanes, budget, worker and cache policy remain in place.

## Paired experiment

This is a separate **conditioned reconstruction**. It uses input images
and classifications, so the agreements are in-sample. The frozen
112-galaxy classifier protocol and its hashes are unchanged.

* Select all 104 frozen Legacy cutouts under 600 pixels, including the
  original twelve, two edge-on recipes, E, E-S0, S0 and S0-a. Add three
  SGA I/IB hosts with complete DR10 brick cutouts. Their control uses
  the spiral fallback. The new version uses dwarf irregulars. Their
  distances use Planck18 redshift and their light uses aperture sums.
  Peculiar velocities and foreground sources can bias both.
* Join the [Hart et al. GZ2 table](https://data.galaxyzoo.org/) to the
  nearest centre within 5 arcsec. 93 matches. Require ten responses per
  question and use raw fractions. The modal answer sets multiplicity,
  with 5 representing more than four. An uncertain count permits a
  fragmented multi-arm pattern. Strong tight votes preserve coherent
  ridges even when the count is ambiguous. The winding proxy averages
  11°, 20° and 32° with the votes. These degree values are modelling
  assumptions. GZ2 does not measure pitch in degrees.
* Combine bar incidence with coherent inner r-band m=2 amplitude and
  radial extent. Use photometric winding sign, and fall back to the
  strongest log-spiral mode for missing counts. Use radial profiles for
  disc scale and compact light, with bulge prominence votes if present.
  A heuristic correction allows for compact disc and bar light.
  Invert the model's stellar population budget to get mass B/T, then
  apply the absolute pitch edit against the final potential.
* Use [Salo et al. S4G Table 8](https://www.oulu.fi/astronomy/S4G_PIPELINE4/MAIN/)
  by exact designation where Q ≥ 3. NGC 7479 has 3.6 μm bulge and bar
  shares 0.083 and 0.238 and disc scale 37.3 arcsec. ESO359-029 and
  UGC09979 have single discs. These are IR priors, with no claim of
  identical optical B/T.
* Capture both builds at literal scale through the WebGPU optics tap,
  potential and gas enabled, with 8,400 macro stars. Use the same seed,
  exposure, band order, orientation and distance. Display all three
  columns with identical 0.85 px smoothing and Legacy stretch. Survey
  frames retain their detector noise and foreground sources. This test
  isolates morphology and does not replay the detector or homogenise PSFs.

## Reading the measurements

Use the same catalogue ellipse and original h = 0.55 scene units in all
three frames, even when the model scale changes. Measure in r, remove the
corner median and smooth by max(0.8 px, 0.05h). Winsorise each annulus
at the 5th and 95th percentiles. Flag a bar at coherent |A2| ≥ 0.12
over 0.45–1.55h. Search log-polar Fourier modes 1–6 over 1.35–3.4h,
both signs and 7–38° in 1° steps. Strength below 0.045 is undetected.
Score reference pitch only at strength ≥ 0.06 below the upper search
boundary. No detection on the rendered side counts as a miss. Limit
angular scores to S-family objects with b/a ≥ 0.5. Bars, sky residuals,
wrong PA and one-sided light can all produce spurious modes. Smooth
S0 images can return an apparent two-arm mode at the pitch boundary.

B/T is an aperture proxy from nonnegative exponential plus n=2 Sérsic
fits to median annular light through 3.8h, with radius-weighted residuals.
The disc scale grid runs from 0.6 to 1.6h. Compact effective radii are
0.15, 0.3, 0.55 and 0.85h. Bars and seeing are not separate components.
The fit is particularly uncertain for spheroids and edge-ons. Keep the
model's intrinsic light fraction and the image estimate separate.

## Northern z-band check

[Legacy DR10](https://www.legacysurvey.org/dr10/description/) includes
DECam south and uses the earlier BASS/MzLS imaging in the north of this
panel. Compare the same twelve centres to [Pan-STARRS1 stacks](https://ps1images.stsci.edu/).
Use the same angular sky aperture and elliptical annuli. Keep negative
fluxes. At 3h all seven northern fields have higher PS1 z flux. Median
paired PS1 minus Legacy differences in z and r are +0.119 and −0.012
nMgy/arcsec². At 4–4.5h they are +0.045 and −0.00009. Median north
r−z is 0.091 in Legacy and 0.410 in PS1. The five southern fields give
0.502 and 0.474. The matched-band check supports a northern z deficit
consistent with sky over-subtraction. It cannot isolate the pipeline
step. Passbands and sky processing differ, and PS1 also loses outer
light around NGC 7479.

Exclude indices 38, 66, 84, 88, 89, 99 and 107 only from the paired
absolute outer r−z products at ≥3h. Preserve raw signed photometry,
differential diagnostics, r morphology and all historical results.

## Measured agreement

[Per-target table](results/round9/targets.csv) · [Population](results/round9/population.json) · [Sky](results/round9/sky.csv)

| Reference and criterion | Eligible | Round 8 | Round 9 |
|---|---:|---:|---:|
| Legacy bar flag | 60 | 41 | 47 |
| Legacy dominant arm mode | 54 | 33 | 26 |
| Legacy pitch within 5° | 33 | 11 | 15 |
| Legacy compact fraction within 0.10 | 107 | 29 | 54 |
| GZ2 bar fraction ≥ 0.5 | 49 | 45 | 33 |
| GZ2 modal arm count | 32 | 17 | 27 |
| GZ2 winding proxy within 5° | 44 | 1 | 39 |

B/T mean absolute error fell from 0.227 to 0.150. Blanks indicate
ineligible measurements. The table records the control preset, conditioned
inputs, actual mass fraction, image estimates and separate agreement flags.

| Frequency | GZ2 population | Matched GZ2 | Round 8 | Round 9 |
|---|---:|---:|---:|---:|
| Bar | 26.8% | 18/49 | 22/49 | 10/49 |
| Two arms among definite counts | 80.4% | 18/32 | 21/32 | 19/32 |
| Three or more | 13.9% | 11/32 | 0/32 | 9/32 |
| Tight / medium / loose | 28/62/10% | 24/19/1 | 0/4/40 | 17/23/4 |

For the population require ≥0.5 features and non-edge-on fractions
and ten responses per question. For count and winding also require
≥0.5 spiral. There are 52,397 bar decisions, 32,205 definite counts
(11,314 uncertain removed) and 43,519 winding estimates split at 16°
and 26°. The matched columns use the eligible replay subsets above.
The cutout size limit and morphology mix make this a selected sample.

The new panel overrepresents tightly wound and multi-arm patterns relative
to the full catalogue and misses some voted bars. The Legacy bar detector
itself agrees with only 35/49 GZ2 decisions. Four of the six weak-bar
examples reach at least 50% bar votes. All six renders now fall below
the image bar threshold. Dominant image modes also disagree with human
counts on 16/32 reference frames. NGC 6038 returns three arms at 12°.
UGC 10241 requests five but returns m=1 at 36°. A fitted harmonic can
follow asymmetry instead of individual arms.

NGC 7479 uses measured asymmetry to drive the one-sided perturbation
and stronger variation in trapped arms. The left stream breaks up but
remains too regular. The median opposite-pixel difference divided by
median r light at 1.5–3.5h went from 0.196 to 0.174 against 0.356 in
Legacy. This global symmetry diagnostic regressed. Noise and field
sources contribute to the Legacy value.

## Validation and reproduction

Run `./morphology.sh` here with the local X10 Pro reference tree,
its Roman Astropy environment, Python with SciPy, NumPy and Pillow,
installed photoreal packages and Chrome with WebGPU. The script
prints its external working directory, checks the two catalogue hashes,
archives 9120b75e, and writes the original twelve and nine sheets covering
all 107 objects to its results directory. Preserve results before removing
the temporary work directory. The script requires network access for
the catalogues and PS1. The replay uses measured inputs separately
from the interactive raw-vote mapper, which lacks pixel information.

The base passed 514 unit tests before edits. The final build passed
517 including continuity, 34 shader checks, 13 Python tests, typecheck
and all eight GPU parity scenes. Updated packed and dust mass pins were
rechecked without widening tolerances. Playwright passed 30/32. The
inspector passed in isolation. The existing gallery frame limit still
failed at 42.33 ms against 16.67 ms.

Production Chrome preview, 8,400 stars, 24 settled edits per cell after
excluding warm-up and iteration zero, measured after the browser suite.

| Median / p90 ms | Desktop | Mobile emulation |
|---|---:|---:|
| Repeated | 21 / 32 | 29 / 40 |
| Fresh | 60 / 83 | 85 / 136 |

All repeated edits and 15/24 fresh mobile edits finished below 100 ms.
Fresh mobile merger and time edits took 135 / 154 ms. Under concurrent
test load only 9/24 fresh mobile edits finished below 100 ms. The
uncached mobile tail remains outside the target.
