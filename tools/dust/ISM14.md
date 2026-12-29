# ISM 14 · Catalogue integration and inside-disc views

## Placement

The companion receives a synchronous snapshot after cluster emission.
Only kind-1 anchors from a gas-backed system are eligible. The snapshot
omits the gas tables and feedback shells. The child returns just
the transferred stellar buffer. Meanwhile the primary emits the diffuse
disc, appends the staged records in serial order, rebases donor and anchor
indices and finishes the vertical solve and dust. A failed dispatch falls
back to the completed local catalogue.

A merger uses the same child for the second progenitor. Its star placement
can reuse the progenitor structure because the dynamical branch has no
equilibrium gas birth sites. Each population is mapped once before the
two packed arrays are joined. This saves two structure builds per merger.

[Timing comparison](results/ism14/placement.csv) on the integrated control
before changing the gas geometry or shrinking the snapshot. Compare
post-vertical-solve dispatch with post-birth dispatch including round 12
staging. Use tools/phase0/placement_worker.mjs with generated spiral,
barred, edge_on, elliptical, flocculent, clumpy_vdi, spiral, barred inputs.
Use seed 628 plus the panel index, stellarMixing 1 and kpcPerUnit 4 before
the harness scale perturbation. Chrome, two production previews, alternating
order. After one eight-scene warm-up, early placement won 28/40 pairs.
Median, p90 and maximum were 48.4, 65.3, 83.5 ms early and 51.6, 66.8,
89.4 ms late. All 48 paired hashes matched.

[Final serial check](results/ism14/serial.csv) uses a single production
bundle. Run `node tools/phase0/placement_worker.mjs --serial <origin> /assets/catalogue-worker-<hash>.js`.
The harness supplies one and eight logical CPUs to the two worker instances.
All 48 scenes including 12 tidal snapshots matched in SHA-256 separately
for splats, residuals and resolved stars. Unit tests also compare donor
records and anchors, including small budgets.

## Dust

The wider outer mixing length fills gaps between narrow fronts. A larger
fraction of the vertical variance stays in individual cold packets. Warm
HI participates weakly in the corrugation. Lifted packets are narrower.
The packet mass and energy budgets still use the same normalisation.
The fly view samples two sheared scales with a displaced vertical coordinate
and a smaller component in each packet frame. The thinnest packets have
less extra contrast. Brightness and directional tests retain their original
limits. No stellar PSF, resolution, camera or exposure tuning was applied.

Raw presets retain the round 12 legacy mixing weights. Their existing
ISM digests still passed immediately after integration. Changing cloud
sizes, centres, orientations and optical depths changed the packed gas
records. Two independent Vitest processes on the final geometry produced
identical spiral and barred SHA-256 values, beginning 247352e7 and 3c5a2a69.
Only those two witnesses were updated. The hashes verify replay, while the
column, energy, continuity and placement tests constrain the physics.

### Inside the disc

Use the ISM13 angular protocol for Spiral 628. Compare the earlier
ISM 13 renders, the integrated control with the flux-resolved stars,
and the revised ISM. In the central 60° × 40° samples take the mean
within 8° longitude and 2° to 8° absolute latitude. Display codes are
sensitive to automatic metering. These are descriptive colours and
brightnesses, not stellar masses or calibrated photometry.

| Radius | Mean RGB, ISM 13 / control / final | R minus B, ISM 13 / control / final |
| --- | --- | --- |
| 1.2 | 137.9 / 142.4 / 148.5 | 1.6 / 0.7 / 5.6 |
| 1.9 | 184.9 / 181.8 / 172.3 | 15.8 / 14.4 / 18.3 |
| 2.6 | 191.8 / 180.1 / 190.3 | 2.7 / 3.4 / 4.8 |

The bulge shoulders are warmer at each radius but dimmer at 1.9.
Some large paired lobes have broken up. The main lane still looks too
straight. The grain and star clouds in the [Gaia colour map](https://www.esa.int/media/the-colour-of-the-sky-from-gaia-s-early-data-release-3)
and [Brunier panorama](https://www.eso.org/public/images/eso0932a/) are
missing. The base disc catalogue still has 26,000 resolved stars.
Review the luminosity function and the number and spatial distribution
of bright tracers in a separate stellar pass. Keep faint light integrated.

For the comparison sheet the Gaia crop is reprojected from ESA/Gaia/DPAC,
acknowledgement A. Moitinho, CC BY-SA 3.0 IGO. The ESO/S. Brunier
panorama is reprojected under CC BY 4.0.

## Independent break check

Run tools/phase0/morphology.sh. As in round 12, use 63949c45 for
the control, Legacy DR10 grz cutouts, 8,400 stellar macros, both
G1b and G2, and the WebGPU optics tap. Use the original fit and
classification on annular median r flux. Input conditioning includes
the reference photometry and Galaxy Zoo votes. This measures
reconstruction on fresh targets, not blind recovery of unknown profiles.

Before scoring, take the first 48 Galaxy Zoo matches in SGA ID order
from isolated, non-S0 spirals outside the gallery with angular diameter
in (1.35, 2.1] arcmin, axis ratio ≥ 0.55, 0.008 < z < 0.06, 0° < Dec
< 30° and 115° < RA < 250°. The original validation panel stopped at
1.35 arcmin. No target names or vote IDs overlap the archived round
9–12 targets. Image digests also differ from both round 12 panels.
The diameter selection changes the sampling distribution. Do not
interpret differences from the old split as changes on matched galaxies.
The prior panel remains historical evidence only.

Legacy Surveys imaging courtesy D. Lang and the
[Legacy Surveys collaboration](https://www.legacysurvey.org/acknowledgment/).

[Break measurements](results/ism14/breaks.csv) for all 48 galaxies.
Type I is a single exponential, II bends down, III bends up.

| Sample | I / II / III | Agreement | Median absolute slope-change error |
| --- | --- | --- | --- |
| Legacy | 10 / 20 / 18 | — | — |
| 63949c45 | 12 / 28 / 8 | 28/48 | 0.373 |
| Integrated | 7 / 27 / 14 | 35/48 | 0.294 |

The integrated set still overproduces downbends. No break changes were
made after seeing the replacement panel.

## Checks

All 550 photoreal unit tests, 17 Python tests and 34 shader validations
passed. TypeScript and production build passed. The unchanged root
project had 970 passing tests and one skip across runs. The external
scratch checkout needed URL decoding of the volume name in the
cpu-core and export-source harnesses. The first cpu-core run could
not find assets under the percent-encoded path.

Dust, field, observe and stellar passed on their configured projects.
The initial stellar captures included blank frames on both browsers.
Waiting for the first telemetry resolved the blanks. On WebKit at
distance −0.18 the mean was sometimes below 55 after 45 callbacks.
At fixed pose another diagnostic measured 57.4 → 73.0 → 75.0 → 75.2
while the meter adapted. The test now requires a positive meter reading
changing by less than 5% in ten callbacks after the original 45, with
a bounded wait and GPU completion. Both projects passed on rerun.
All brightness and speckle limits are unchanged. These are settled views.

## Editing

Use production Chrome WebGPU with tools/perf/stellar-edits.mjs,
DIRECT_GAS=1. Run fresh, repeat, repeat, fresh in separate browser
processes. Set FRESH=1 only on fresh passes. Each pass uses 1280 × 800
desktop and a 390 × 844 touch viewport at DPR 3 with 4× CDP CPU throttling.
Both use the Mac GPU. Each set covers preset, mass, gas fraction, bar,
arm count, seed, merger preset and merger time. As in round 11, omit
iteration zero and the warm scene. The files retain all observations.
Use linear percentiles of 48 edits per cell. Time to the first detected
GPU completion includes polling, excludes compositor scan-out and
does not establish performance on iPhone hardware.

Three of four initial warmed misses were mergers. The tidal map now
keeps the interpolation endpoints in locals. All base stars of one
progenitor share the same canonical axes and rotation. Transform that
shape once and keep the full position stencil for every star. The 48
serial comparison hashes also match the preceding build, and a unit
test compares with independent per-star deformation in both progenitors.

Fresh maxima then reached 74.4 and 88.1 ms. Five repeat mobile edits
still exceeded 100 ms, all with one frame. A hit on the scene history
now schedules the same ready callback as a worker completion. This
lets the renderer start immediately after the input event with the
normal epoch and queue guards. Load varied between runs, so changes
in the observed maxima cannot be attributed solely to the optimisations.

The final isolated run followed all capture, scoring, unit and browser
jobs. All 15 configured browser cases passed together. First and settled
completion coincided. Times in milliseconds.

| Edit | p50 | p90 | Max | Under 100 ms |
| --- | ---: | ---: | ---: | ---: |
| Desktop fresh | 39.5 | 47.4 | 70.4 | 48/48 |
| Desktop repeat | 16.5 | 20.1 | 22.8 | 48/48 |
| Phone proxy fresh | 51.6 | 71.7 | 86.3 | 48/48 |
| Phone proxy repeat | 26.1 | 37.1 | 127.1 | 47/48 |

[Fresh 1](results/ism14/fresh1.csv) · [Repeat 1](results/ism14/repeat1.csv) ·
[Repeat 2](results/ism14/repeat2.csv) · [Fresh 2](results/ism14/fresh2.csv).

The first repeat of the phone merger took 127.1 ms in a single frame.
The other five repeats of that edit took 25.4–34.2 ms. Its cold run
took 3.061 s, over the 2 s phone limit. The second cold repeat run took
1.478 s. Cold desktop maximum was 857 ms. No attempt was made to remove
the outlier. The warmed settlement targets passed. The worst-case first
update and cold phone settlement targets remain open.
