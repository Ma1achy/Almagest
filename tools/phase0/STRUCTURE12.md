# Structure round 12

## Comparison

The control is 63949c45, including ISM 11. All 107 tuning and 48
held-out Legacy image hashes match [round 11](STRUCTURE11.md). As before,
the inputs include reference photometry and available votes. This tests
reconstruction on different galaxies. It cannot estimate a blind success
rate. The expert panel has not rescored these images.

Run `./morphology.sh` on the reference Mac. As in round 11, the batch
captures here paused display frames and retained the same angular pupil
cache during resizes. Optics readback used WebGPU, G1b and G2 with 8,400
stellar macros and unchanged camera sampling per target. Legacy Surveys
images courtesy D. Lang and the [Legacy Surveys collaboration](https://www.legacysurvey.org/acknowledgment/).
Each triplet shows Legacy, 63949c45 and this round on the same stretch.
Sky, field sources and detector noise differ between Legacy and the optics
tap. The existing matched-PSF diagnostics and classification rules are unchanged.

[Summary](results/round12/summary.txt) ·
[Targets](results/round12/targets.csv) ·
[Local measurements](results/round12/tells.csv) ·
[Held-out summary](results/round12/held-out/summary.txt) ·
[Held-out targets](results/round12/held-out/targets.csv) ·
[Held-out local measurements](results/round12/held-out/tells.csv)

## Measurements and model

* The bar ends at the first loss of phase coherence or half amplitude
  beyond the inner aligned m=2 peak. The old input estimator stopped
  searching at 1.55h. The new input uses the same 2.5h search as the
  output measurement. Correct for the scene scale and retain a small
  mass and size prior. The shared h is the original aperture scale.
  R25 here is the reference r-band 25 mag/arcsec² isophote, limited
  to 3.8h. Rd is the exponential scale fitted **separately** on each
  image alongside a compact Sérsic component. It is quantized in 0.1h
  steps. The ratios are sensitive to that fit.
* For each GZ2-positive bar, average r light from 0.93 to 1.22 times
  its measured length, using the short extent estimate if the lobe
  is missing. Search ±60° around each end after 6° angular smoothing.
  Report the absolute difference of the two offsets and the weaker
  peak divided by the stronger. These are projected light proxies.
  The survey cannot separate old ansae from star formation here.
* Displace the ends of the stellar bar in the same transverse direction
  with a quadratic bend, including its tangent. Reduce bending for strong
  bars, carry it into each stream, and modulate handle weights separately
  from launch crowding. The earlier high imbalance trial made the
  brightness discrepancy worse on several tuning targets.
* Link prominent angular peaks on 28 log-spaced rings at 1.45–3.4h.
  The peak must reach 1.12 times the annular median with prominence 0.23
  in median units. Link nearest first within 20°, without crossing a gap.
  Keep five or more rings. Report median and p90 arc length in h,
  within-track SD of unsigned three-step pitch (median over tracks),
  and median ring p90/median contrast. These distributions span distinct
  target seeds. Different galaxies also have different parameters.
  The local statistics use the same image smoothing in both columns.
  Noise and foreground contamination can fragment reference ridges.
* The new packet phase varies along each stream. Its envelope shifts
  the ridge, spreads older associations and reduces occupancy without
  reassigning stellar IDs. Reduce outer sharpening of both populations.
  The `stellarMixing` interpolation is enabled on live scenarios, default
  parameters and vote inputs. A raw legacy record with no mixing control
  retains its previous orbit weights and thickness. No image data enters
  the live generator.
* Break strength and transition radius are separate continuous inputs.
  Radii without a measurement retain seeded scatter. In a first pass
  tuning break agreement was 44/60 and held-out agreement was 32/48.
  Several of the shortest tuning downbends inverted when the thick sheet
  dominated beyond the transition. Preserve 1.15h of inner baseline above
  the 1.1h fit boundary for downbends. The held-out result was already
  visible at that revision, so the second score is a follow-up on the
  same split. Only the 22 tuning and 19 validation inputs affected by
  this bound required new captures.

## Companion and edge controls

S05 05/08 is 2MASXJ15071539-0244380. Its source catalogue labelled it
a merger but the replay selected an isolated spiral. In a labelled
merger field, look for a 7-pixel local maximum at 0.4–2.2h above 23%
of the central peak after smoothing by max(1.4 pixels, 0.08h).
Use its deprojected offset and peak ratio to set the existing static
companion geometry. Apply the same peak measurement to each output.
The measured separation was 1.51h in Legacy, 0 before and 1.39h after.
The equivalent circular radius above 4% of the central peak within 4h
was 1.80, 1.66 and 1.67h. The secondary is too blue and elongated.
This fits projected placement only. No dynamical stage follows from
one view. The second labelled merger has no peak in this window and
the more distant neighbour remains absent. The held-out selection
requires isolated groups and provides no merger test.

[Edge profiles](results/round12/edge.csv) use supplementary Legacy
DR10 grz images of NGC 4565 and 5746 outside both fixed panels. Both
were inspected during development. The panel selection does not supply
a held-out edge-on population. Use the edge-on preset at 87° and 85°
with approximate viewing geometry and size as recorded in
`edge_profiles.py`. These are structural comparisons at coarse sampling,
with different sky backgrounds and no fitted luminosity or inclination.
Smooth r by 1.1 pixels and median-stack across ±0.2h at ±1.5, 2.5,
3.25 and 3.75h. In |z| ≤ 1h record the light median, half the
16–84 percentile interval, and peaks separated by ≥0.0875h with
prominence ≥15% of the maximum.

| Galaxy | Mean half-width in h, Legacy / before / after | Multi-peak strips out of 8 |
|---|---|---|
| NGC 4565 | .192 / .336 / .305 | 1 / 5 / 4 |
| NGC 5746 | .248 / .370 / .334 | 0 / 3 / 2 |

A second control disabled the warp at 63949c45 with all other inputs
unchanged. NGC 4565 still had three split strips and mean width .326h.
NGC 5746 had two and .368h. The warp contributes to the split but
cannot account for the broad profiles or all secondary peaks. The new
model reduces the diffuse scale heights and flares the resolved populations towards the outer disc, keeping the
common warped midplane. Dust absorption can also split a light profile.
The residual is large and the original press-view tell remains open.

## Results

Each arrow compares the starting commit with round 12. The previous
published comparison predated the ISM merge. In particular, the 31/48
break score becomes 32/48 when recaptured at 63949c45.

| Agreement | Tuning | Held out |
|---|---:|---:|
| Break type | 42 → 47 / 60 | 32 → 41 / 48 |
| Legacy bar flag | 41 → 43 / 60 | 26 → 30 / 48 |
| Legacy pitch within 5° | 27 → 24 / 33 | 21 → 22 / 28 |
| Legacy mode | 42 → 42 / 54 | 34 → 34 / 45 |
| Compact fraction within .10 | 60 → 63 / 107 | 34 → 33 / 48 |
| GZ2 bar | 42 → 39 / 49 | 41 → 39 / 46 |
| GZ2 pitch within 5° | 31 → 29 / 44 | 29 → 32 / 42 |
| GZ2 mode | 24 → 23 / 32 | 28 → 28 / 36 |

| Median absolute paired error | Tuning | Held out |
|---|---:|---:|
| Bar length / reference h | .20 → .10 | .20 → .10 |
| Bar length / R25 | .063 → .027 | .066 → .031 |
| Bar length / fitted Rd | .324 → .293 | .374 → .240 |
| Bar end angular difference, degrees | 13 → 11 | 16 → 8 |
| End brightness ratio | .129 → .171 | .220 → .176 |
| Outer edge | .079 → .066 | .113 → .089 |
| r magnitude per square arcsecond at 3h | .213 → .286 | .252 → .234 |
| Arm p90/median contrast | .344 → .288 | .283 → .254 |
| Within-segment pitch scatter, degrees | 5.42 → 4.50 | 4.50 → 5.32 |
| Median segment length / h | .542 → .664 | .439 → .565 |
| p90 segment length / h | .829 → .976 | .661 → .946 |

The [tuning distributions](results/round12/tells.txt) and
[held-out distributions](results/round12/held-out/tells.txt) report
p10, median and p90 in reference, control, candidate order. The two
summaries include bar length on complete triplets. Of 18 and 21
GZ2-positive bars, 17 and 20 have lengths in all three images.
R25-normalized tuning widths (p90 minus p10) rose from .147 to .320
against .317 reference. Held-out widths rose from .162 to .206 against
.275. The fitted-Rd tail is still too short.

The original symmetry hypothesis is only partly supported. Angular
offset differences were small, but median weaker/stronger brightness
ratios were already **lower** than the references. Tuning medians are
.916, .855 and .799, held-out .938, .733 and .763. Do not assume the
two sides need more independent brightness scatter. GZ2 bar decisions
also lost accuracy as the over-strong light distribution softened.

The spiral sample excludes S0, E and irregular types and uses q ≥ .5.
One model per set lacks a five-ring segment. Median pitch scatter in
the tuning images rose from 12.12° to 13.06° against 13.87°. Held out
it went from 13.03° to 14.32° against 13.72°. The median of the held-out
p90 segment lengths moved from 2.71h to 2.44h against 2.43h, while the
upper tail grew and paired errors worsened. Long coherent arcs remain.

The [seed sweep](results/round12/seeds.csv) repeats the first six
non-merger two-arm controls with q ≥ .5 per split at seed offsets
0, 7919 and 15838. Take the median over seeds per target, then over
targets. Contrast fell from 2.18 to 1.98 against 1.48 on tuning and
2.05 to 1.97 against 1.49 held out. Median within-target contrast SD
changed little (.070 → .066 and .100 → .095). Pitch scatter moved
from 14.02° to 13.74° against 16.32° and from 12.84° to 15.85°
against 13.16°. Median segment length moved from 1.35h to 1.37h
against 1.67h and from 1.28h to 1.73h against 1.14h. Only the
contrast improvement held across both small samples.

## Interactive work

Resolved star placement can begin as soon as the cluster anchors exist.
Stage the compact populations in a separate writer for the worker only,
overlap the diffuse disc with resolved placement, then append the compact
records in the original order and rebase donor and anchor indices.
The broad and narrow spiral responses reuse exact wrapped angle
residuals. No count, precision or resolution reduction is involved.

For the [worker control](results/round12/worker.csv), run
`node placement_worker.mjs <panel> <origin A> <worker path A> <origin B> <worker path B>`
against production previews. The two workers receive identical original
inputs with no mixing parameter. Alternate order within and between
cycles. All 48 pairs match in SHA-256 for splats, residuals and 26,000
resolved stars. Excluding cycle one, median request time changed from
52.95 to 52.50 ms, p90 from 94.35 to 94.23 ms. The change won 24/40.
This does not establish an isolated throughput gain.

Run `FRESH=1 node tools/perf/stellar-edits.mjs <origin>` in ABBA order
with Chrome and production builds. Use the same warm-up exclusions as
round 11. There are 48 measured edits per viewport per build. First
and settled GPU completion coincided. This is a 390 × 844, DPR 3,
4× CPU throttling proxy on the Mac, without a physical iPhone GPU.
The concurrent set ran during browser tests. The repeat followed them.
Other work on this Mac varied throughout.

| First update ms | Median before → after | p90 | Maximum | <100 ms |
|---|---:|---:|---:|---:|
| Loaded desktop | 80.8 → 72.5 | 111.0 → 96.5 | 130.8 → 151.9 | 37 → 44 |
| Loaded mobile proxy | 195.2 → 124.4 | 280.8 → 240.6 | 348.6 → 469.5 | 0 → 16 |
| Repeat desktop | 64.0 → 80.9 | 88.2 → 101.4 | 116.4 → 120.0 | 46 → 42 |
| Repeat mobile proxy | 88.5 → 92.1 | 120.0 → 119.2 | 174.7 → 132.2 | 37 → 33 |

[Concurrent control](results/round12/before-loaded.csv) ·
[Concurrent candidate](results/round12/after-loaded.csv) ·
[Repeat control](results/round12/before-fresh.csv) ·
[Repeat candidate](results/round12/after-fresh.csv)

The concurrent p90s improved in this sequence, but repeat desktop p90
regressed. The loaded candidate used the new geometry before the legacy
interpolation was exposed. The repeat used the final build. The isolated
worker timings and changing external load preclude attributing the entire
difference to overlap. All warmed edits settled inside the limits.
The first update contract is missed. Including startup, the repeat
mobile merger reached 2.22 s in iteration zero. These results do not
certify iPhone performance.

## Checks

* All 539 unit tests passed together on two workers. An earlier run
  under contention exceeded the 30 s limit on one merger cache test.
  That test also passed separately.
* Built production assets externally, ran TypeScript, validated 34
  WGSL sources and passed 17 Python tests. All reference hashes match.
  Compared the batch emitter to the final parameterized emitter using
  the same input records, including the 41 radius revisions. All macro,
  residual and resolved stellar buffers were byte-identical.
* Preserved the G2 and pre-G2 hashes. Tested early and serial catalogue
  assembly including donor indices, anchors and packed bytes. Extended
  stellar edit subdivision to the mixing strength, transition radius,
  companion offset, angle and mass ratio. Checked outer resolved heights
  under combined thickness, warp amplitude and line-of-nodes edits.
* The 32-test Playwright run passed 29, including all eight GPU parity
  fixtures and the integer ABI. In a separate matched S5 fly-view check
  the display band missed the 124 anchor by 6.012 codes on 63949c45
  and 9.967 on the final production build against a limit of 6.
  The extinction and directional checks passed. The desktop v4 gallery
  timed out at 300 seconds during the survey loop on both attempts.
  The iPhone WebKit field test counted two ALEXA sources against
  a requirement of more than 2.5. Its retry timed out after 120 s
  reloading during SDSS graphics recovery, before reaching ALEXA.
  These are unresolved failures. No thresholds or expected hashes changed.
