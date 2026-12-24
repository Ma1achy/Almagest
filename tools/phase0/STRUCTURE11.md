# Structure round 11

## Paired reconstruction

The control is 073148e4 with ISM 10. Both captures use the same gas,
potential, seeds, 8,400 macros, literal angular scale and DECam optics.
The [round 10 split](STRUCTURE10.md) is unchanged. The tuning panel has
107 galaxies, including 60 discs at q ≥ 0.5. The independent panel has
48 discs. The inverse mapping uses the subject's Legacy measurements and
available votes in both sets. The held-out score tests the transfer of
that mapping. It does not test blind prediction. No image, object ID,
catalogue lookup or search over candidate renders enters a live edit.

Reproduce with `./morphology.sh` on the reference Mac. For batch throughput
I also ran the harness with the display frame loop paused during readback
and the existing eight-entry angular pupil map retained across viewport
resizes. The first ten paired trial readbacks matched the ordinary harness
byte for byte. Detector integration, PSF, three hierarchy warmups and GPU
readback stayed the same. The edit benchmark runs the ordinary production
build. The sheets show Legacy, the control and this change from left to right
with identical stretch and 0.85 pixel display smoothing. Legacy includes
field sources and sky noise. Legacy Surveys images courtesy D. Lang and
the [Legacy Surveys collaboration](https://www.legacysurvey.org/acknowledgment/).

## Measurements

* The same r-band log-polar routine measures all three frames with fixed
  reference geometry. Retain the [round 10](STRUCTURE10.md) thresholds,
  modes, pitch search, missing detections and vote questions. A single
  pitch cannot be within 5° of two values separated by more than 10°.
  Blend overlapping estimates. At large disagreement favour the image
  except when the dominant mode is one-sided, which may reflect an offset
  disc. Strong bars get a launch correction. A winding vote can support
  arms in a transition S0. These are heuristic priors.
* Keep the historical inner A2 aperture for detection and conditioning.
  The original extent saturates at 1.63h. For a second length diagnostic,
  find the peak projection onto the inner bar phase at 0.45–1.55h. Trace
  its contiguous lobe out to 2.5h until the PA shifts by over 20°, or
  projection drops below half peak or 0.06. Report lengths in fixed h
  and in units of the reference r-band 25 mag/arcsec² isophote, limited
  to 3.8h. This is an observed r proxy for R25. The catalogue mixes D26
  and D25. Missing lobes are blank and excluded from paired length errors.
* Within the original extent, excluding the central 0.35h, compute
  1 − sqrt(transverse / longitudinal second moment) with clipped peaks
  and area weighting. Contrast is the median ratio of axial to transverse
  sector light within about 18° of each axis. These measure bar plus
  underlying disc and bulge. They are not decomposed Ferrers parameters.
  The model uses the observed extent at 68% weight when available and
  broadens weak bars through their stellar transverse dispersion.
  Bulge dilution, mass and A2 set trapping. The unconditioned vote mapper
  retains independent seed draws. S4G shares retain precedence.
* Fit a continuous pair of straight lines in negative log annular median
  intensity from 1.1 to 3.8h, searching breaks at 1.8–3.2h with at least
  0.55h of radial coverage beyond the break. Require 34 positive rings,
  a 30% improvement in squared residual and slope change ≥0.30/h in
  magnitude. Single, steeper and shallower outer profiles follow the
  [Type I, II and III convention](https://academic.oup.com/mnras/article/529/4/4879/7632772)
  of Pohlen & Trujillo and Erwin et al. The cutoffs here are operational
  choices. Finite depth, arms, bars and residual sky affect the result.
  A measured change sets the thin-disc taper continuously in strength.
  Break radius remains seeded. The third scale length constrains the
  scale and luminosity corrections in the input model.
* Keep the matched-PSF annular surface brightness and robust high-pass
  detail diagnostic from round 10. Also sample tangential differences
  separated by 0.12h at the brighter half of each ring from 2–3.4h.
  Subtract the sky 80th-percentile difference in quadrature from the
  ring 80th percentile, divide by median ring light and take the median.
  This edge statistic includes knots and foreground contamination.
  Narrowing cold stellar kernels affects both the width of the ridge
  and the distribution of interarm light.
* The lopsided mode couples a radial displacement, an azimuthal weight
  before mass normalization and a differential winding drift. The drift
  is zero with zero derivative at launch. Opposing tips see opposite
  signs. No stream changes seed, membership or side during this edit.
  This is a prescribed perturbation, not an inferred encounter history.

## Scores

[Tuning summary](results/round11/summary.txt) ·
[Tuning targets](results/round11/targets.csv) ·
[Held-out summary](results/round11/held-out/summary.txt) ·
[Held-out targets](results/round11/held-out/targets.csv)

| Criterion | Tuning 10 → 11 | Held out 10 → 11 |
|---|---:|---:|
| GZ2 bar | 42 → 42 / 49 | 40 → 41 / 46 |
| GZ2 winding within 5° | 25 → 31 / 44 | 23 → 29 / 42 |
| GZ2 modal count | 24 → 24 / 32 | 27 → 28 / 36 |
| Legacy pitch within 5° | 24 → 27 / 33 | 21 → 21 / 28 |
| Legacy mode | 39 → 42 / 54 | 34 → 34 / 45 |
| Legacy bar flag | 39 → 41 / 60 | 27 → 26 / 48 |
| Break type | 31 → 40 / 60 | 27 → 31 / 48 |
| Compact fraction within 0.10 | 58 → 61 / 107 | 35 → 32 / 48 |

Among subjects with both pitch criteria, 9/27 tuning and 5/26 held out
have target values over 10° apart. Winding remains below round 9. The
tuning bar confusion counts change from 18 true and seven false positives
to 17 and six. PGC023806 drops below threshold. Held out, the 19 true
positives are retained in aggregate and false positives drop from four to
three. PGC054433 and PGC033449 are missed by the new detector. The
Legacy threshold flags just 13/46 on the reference images against 21
positive GZ2 decisions. Calibrating toward GZ2 still leaves excess A2.

| Median absolute paired error | Tuning 10 → 11 | Held out 10 → 11 |
|---|---:|---:|
| Aligned semi-length / h | .30 → .20 | .20 → .20 |
| Aligned semi-length / r25 | .086 → .063 | .061 → .066 |
| Ellipticity | .100 → .054 | .105 → .055 |
| Bar contrast | 1.106 → .484 | 1.441 → .315 |
| Inner A2 | .122 → .063 | .103 → .069 |
| Core mag/arcsec² | .217 → .267 | .170 → .190 |
| 1h mag/arcsec² | .114 → .108 | .149 → .133 |
| 2h mag/arcsec² | .157 → .146 | .243 → .183 |
| 3h mag/arcsec² | .222 → .219 | .422 → .253 |
| Outer quartile ratio | .305 → .252 | .350 → .429 |
| Outer high-pass detail | .018 → .019 | .060 → .043 |
| Bright-side edge statistic | .054 → .074 | .091 → .115 |

Bar statistics use the 18 and 21 GZ2 positives. Length is measurable on
17 and 20 triplets respectively. The summary files include p10/50/90 for
every bar diagnostic. Held-out length/h now spans 1.34/1.45/1.65 versus
0.94/1.33/1.73 in Legacy. Short bars are still missing. Held-out median
contrast falls from 3.04 to 2.00 against 1.55. See also the physical
input lengths for [tuning](results/round11/bars.txt) and
[held out](results/round11/held-out/bars.txt).

Held-out Type I/II/III counts move from 16/29/3 to 10/30/8 against
8/34/6. Tuning moves from 22/27/11 to 23/27/10 against 14/34/12.
Held-out 3h brightness moves from 24.49 to 24.84 against 24.88.
High-pass detail increases from .050 to .079 against .111, while
bright-side edges overshoot, .160 to .232 against .171. The combination
of strong local gradients and low overall contrast suggests too much
detail is concentrated in isolated knots. Sharpening alone will not
recover the observed interarm distribution.

NGC 7479's opposite-pixel residual at 1.5–3.5h moves from .167 to .350
against .356. Its median outer A1 changes from .081 to .083 against
.087. Pitch remains 30° against 34°. Its coherent two-arm amplitude
actually grows from .254 to .260 against .170. The global asymmetry is
closer, but the ridges are still more regular than the reference.

## Editing

The existing nested worker on hosts with at least four logical cores can
resolve the isolated catalogue as soon as kind-1 cluster anchors are
complete. The parent continues with ionized regions, heating and dust.
The child sees a structured clone, so later kind-2 anchors cannot race
the reader. The serial path handles a missing or failed helper. Merger
jobs still use the same helper for the secondary. No extra worker,
smaller budget or preview substitution was introduced.

For the [worker check](results/round11/worker.csv) run the two production
catalogue modules in Chrome on separate blank pages. Alternate order
per pair and await the message containing all three buffers. Use the
control parameters of tuning rows 1, 4, 6, 10, 18, 22, 32 and 35
(zero based), cycling six times. Set armWidth .27 and lopsidedM1 zero
to isolate the execution change, multiply kpcPerUnit by 1 + .002 times
the zero-based iteration and disable star reuse. SHA-256 of the splats,
residuals and 26,000 resolved stars agreed on all 48 pairs. After the
first cycle the median fell from 62.1 to 51.0 ms and p90 from 80.5 to
63.4 ms. The new path won 35/40 pairs. This unthrottled worker transfer
ran under contention and excludes presentation.

For end-to-end edits use production builds, Chrome WebGPU and
`FRESH=1 node tools/perf/stellar-edits.mjs <preview-url>` in ABBA order.
Keep all raw rows. As in round 10, exclude iteration zero and the warm
scene, leaving 48 edits per viewport per build. The benchmark records
first and settled GPU completion. These are not scan-out times. Mobile
is a 390 × 844 viewport at DPR 3 and 4× CPU throttling on the Mac.
It does not emulate an iPhone GPU or measure physical iPhone latency.

During concurrent browser suites, [control](results/round11/before-loaded.csv)
and [new](results/round11/after-loaded.csv) desktop p90 were 106.7 and
90.8 ms. Mobile p90 rose from 207.2 to 217.7 ms. Only 15/48 new mobile
edits were under 100 ms against 11/48 control. Concurrent load varied
across the sequence. These runs do not establish a mobile tail improvement.

After the browser suite finished I repeated the same ABBA sequence.
First and settled times coincided for these edits. All used 8,400 stellar
macros. Other work on the shared Mac could still affect timings.

| Fresh edit ms | [Control](results/round11/before-fresh.csv) median / p90 / max | [New](results/round11/after-fresh.csv) median / p90 / max | Under 100 ms |
|---|---:|---:|---:|
| Desktop | 70.6 / 90.4 / 107.6 | 62.4 / 75.0 / 82.1 | 47 → 48 / 48 |
| Mobile proxy | 88.7 / 129.7 / 168.0 | 73.0 / 95.2 / 110.3 | 32 → 45 / 48 |

All measured warmed edits settled within their deadlines. A merger,
a preset switch and a time change missed the mobile first-update target.
Cold startup is excluded and can take seconds.

## Validation

* TypeScript, production build, 34 WGSL checks, 531 unit tests and 15
  Python tests passed. No digest or tolerance changed. The stellar
  tests measure retained component/seed IDs, displacement and flux
  under step subdivision including pitch +1°, bar width, scale, break,
  strength and lopsidedness. A separate test measures differential
  winding at the tips and in the outer disc.
* Playwright ran all 32 tests with two workers and Galaxy-JEPA parity
  fixtures. 29 passed, including all eight GPU parity scenes, the integer
  ABI, the iPhone WebKit field sweep and the mobile inspector. The
  desktop ALEXA field counted two visible sources against a >2.5 gate.
  Rerunning that survey alone counted three and passed.
* The S5 dust lane ratio was 7.135 against <6. The 073148e4 control
  reproduced exactly 7.135. ISM files were left alone. The existing
  v4 16.67 ms gallery frame gate also failed. Orbit, deep zoom and flight
  measured 43.05, 248.49 and 64.84 ms with 1.89, 2.43 and 2.56 ms CPU.
  These are sustained frames under load, separate from edit completion.
