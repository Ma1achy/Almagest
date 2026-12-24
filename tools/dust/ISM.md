# Gas-backed disc study

This branch starts from 0718d2d. It uses the existing neutral equilibrium model for isolated discs by default. The comparison switch is `?g2=0`. The potential flag is still independent. The changed scale is intentional. For example, seed 1300 now uses 4.434 kpc per scene unit from the gas and size prior. A merger's progenitors must still be constructed with `isolated=false`. The historical ABI and D1 tests explicitly run their original control, with additional hashes for the new spiral and barred catalogues in `ism-continuity.test.ts`.

## Physical scope

* The G2 xGASS/xCOLD GASS mass, metallicity, coupled size, hydrostatic height, pressure and shock tables were already in feat. Selected changes from 7515ad9 supply the narrow molecular front, fragmented neutral component, cold/warm HI approximation, feather alignment and conditional foreground turbulence. No change to the number of renderer samples, pixel resolution or star pools was used for speed.
* The 64 × 64 polar grid stores mean-one responses. Convex interpolation between radial centres and circular interpolation in azimuth preserve the angular mean. Sampling inverts the interpolated angular CDF with its mean displacement removed. The 95 pc front is a sub-grid prior. It is under-resolved in the outer disc. The two neighbouring integral patterns are mixed for fractional arm counts. This only operates where the caller passes fractional values.
* A seeded intermittent lognormal modulation redistributes each phase at fixed ring mass. The shader splits the conditional log variance between scales on the surviving sightline, with the same density multiplier for extinction and IR. The camera worker reads the coarse continuous prior. It does not see each displaced parcel, rim or turbulent peak. The analytical and packed sightlines are different estimators.
* GMCs use persistent ranks in a pooled truncated spectrum, molecular mass coordinates, pressure-dependent radii and environment-dependent lognormal virial parameters. The scatter approximates Rosolowsky et al. (2021). The finite prefix is not a complete local mass function. The pooled approximation sacrifices the old local Toomre truncation. A global cap leaves at least 15% of the molecular reservoir in the diffuse layer. Updating the realised cloud masses, radii and linewidths together avoids changing virial parameters under the cap. This conserves global phase masses, without enforcing per-cell closure.
* The provisional association adapter samples the same molecular parents. Its young-cluster mass law, O-star survival curve, rms density, ionising escape and wind power are approximations. At normal budgets 96 weighted associations represent a population, independent of the number of Gaussian packets. Below 96 slots the quadrature is incomplete. The radius uses a local Q, with population multiplicity setting luminosity. Case B at 10,000 K gives 1.37 × 10⁻¹² erg per absorbed ionisation in Hα, with intrinsic Hα/Hβ of 2.86. The diffuse share varies from 20% to 45% with age. The ledger is pre-template. It is not an independent dynamical mass term.
* The adapter uses the Kennicutt & Evans (2012) steady-formation calibration with 2.2 Gyr depletion and a trial 65% absorption by hydrogen. An 18 eV effective photon energy limits the interpolated FSPS nebular excess. The packed renderer still uses its broadband SSP template, including continuum and blends, and the existing stellar r-band reserve. It cannot resolve individual line profiles. The HST display supplement sends its measured narrowband excess to red only. The gas shader applies foreground extinction without a separate pink tint or zoom-dependent self-darkening.
* Scattering uses incident anchor spectra and the same dust population. Local IR weights include a contribution from the parent cavity and are normalised to the global sandwich absorption estimate. There is no full radiative equilibrium solve. The warm/cold HI split is equal mass. Bubble displacement and natal shell broadening conserve the opacity integral.

The equilibrium model does not describe stripped wakes, tilted secondary discs, expanding collision fronts or merger dynamics. Those and the spheroid fallback still use legacy emitters. HII and reflection are suppressed in the independent camera cell sampler for gas-backed hosts. Integration with the other job's actual stellar sites remains open.

## Measurement protocol

Use the external astro-audit/ism engine bundle with the checkout at each revision, adapting only bundle/output paths. The null and empty interventions use test.cjs, and pairs.cjs uses the VizieR J/A+A/658/A188 table, 19 PHANGS-MUSE hosts and three model geometries each. Both scripts enable g1b and g2. Count every emitted record including diffuse emission in the pooled size diagnostic. The Balmer statistic is a case-B screen integrated through the emitted oriented Gaussians, before the PSF. It is not a spectral extraction from an image.

Use the G2 512 px spiral_faceon camera with g2 alone and tools/dust/structure.py on the τV plane. Match the M51 z0MGS LOGSIGD map at 18 arcsec (0.75 kpc), then measure ln(column / annular mean) and Hessian ridge fractions on the same aperture. S5 uses the R5 equalideal camera at 900 × 600 with both flags, auto exposure, seed 628 and the original azimuth. Follow the external dustmodel/g2/r5/README.md for the SFD comparison and granularity. Values depend on exposure and the processed reference.

Run `node tools/perf/ism-edits.mjs BASE_URL CANDIDATE_URL` against two local production servers. The runner alternates order for three paired runs. It measures the time from setScene to GPU queue completion and to the end of spawning, budget exhaustion and fading. It holds detector noise and exposure fixed. This excludes OS compositing and exposure adaptation. A mass edit scales luminosity by 10^0.05. There is no independent isolated gas-fraction control, so knots is the gas-prior proxy. The timeline edit is on the long-tails merger. Mobile is a 390 × 844 Chrome viewport at DPR 3 with desktop content, on the host GPU. The project's throughput proxy multiplies those times by four. No physical phone is measured.

## Paired measurements

| Metric | 0718d2d | 9c11307 | Reference |
|---|---:|---:|---:|
| Unchanged HII after gas removal | 252/252 | 0/252 | 0 |
| Unchanged HII with empty gas | 252/252 | 0/252 | 0 |
| Median HII radius, pc | 84.11 | 20.03 | ~20 |
| Median Hα/Hβ, emitted screen | 2.963 | 3.687 | 3.68 |
| Median Hα/Hβ, coarse field | 2.986 | 3.072 | 3.68 |
| Median brightest-decile flux share, F658N model vs corrected Hα | .497 | .638 | .733 |
| Hα/Hβ above four, emitted | 5.58% | 40.41% | 29.8% |
| Hα/Hβ P90, emitted | 3.55 | 7.52 | 4.63 |
| Virial parameter P10 / P50 / P90 | .93 / .93 / .93 | .52 / 1.27 / 3.08 | |
| Matched log column width | .616 | .407 | .379 |
| Matched filament fraction | .741 | .509 | .654 |
| Matched power slope | −3.806 | −3.843 | −3.405 |
| S5 granularity | .06313 | .06331 | .381 |
| S5 full-frame median A_V, mag | .265 | .337 | 2.03 |
| S5 lane slope | −2.165 | −2.552 | −2.10 |

The matched pairs contain 13,410 and 19,302 model packets. These medians are sensitive to the chosen mixture of envelopes and compact regions. The high-opacity tail is too heavy. The virial diagnostic uses 27,748 and 49,140 clouds above 10⁶ solar masses from the first 144 run.cjs discs. The mass, opacity-area and IR ratios stay within 4 × 10⁻⁸ of one. Those ratios test internal closure against the adopted prior.

In the 512 px spiral the pink arc breaks up, but the arm contrast remains weak against the stellar continuum. On the solar camera the upper edge of the lane has more visible clouds. The broad latitude range still transmits too much light. The M51 width improves while the ridge fraction and slope move away from the reference. There is no demonstrated match to the Herschel filament distribution. The display comparisons with NGC 1097 and NGC 4535 are visual only. The reference files were checked against quality/excluded-images.json.

## Continuity checks

With seed 628, 380 HII slots, 100 luminosity units and 1,600 dust slots, compare common identifiers using first-catalogue luminosity weights for nebulae and unit weights for dust. The displacement is a mean Euclidean distance in scene units. Dust identity here means a stable quadrature slot. The H₂ seam statistic is the maximum absolute difference divided by the larger sample across 63 edges, 128 azimuths and offsets of ±10⁻⁸ kpc. This is a separate statistic from the audit's 68% figure.

| Perturbation | Before | After | After at 1% step |
|---|---:|---:|---:|
| Pitch +1° | .379 | .167 | .00547 |
| Bar +.02 | .310 | .0997 | .00216 |
| Bar length +.02 | .184 | .0508 | .00080 |
| Luminosity +2928 (~.05 dex) | .114 | .0113 | .000112 |
| Knots +.02 | .200 | .0299 | .000331 |
| Ring +.02 | 0 | .000171 | .00000173 |
| Worst H₂ seam | .996 | 1.42 × 10⁻⁷ | |

Minimum retention on the knots sweep rose from 99.74% to 100%. The automated test uses an additional flux and size sensitive metric, fixed slots, two step halvings and local probes including bar onset and 2.5 arms. It cannot establish continuity of every parameter across its full range. An isolated time control has no effect. Integer UI arm count, changing emitter budgets, host eligibility, stellar catalogues, merger time and seed changes lie outside this test.

Shared integration changes touch boot, galaxy-model, galaxy-field, camera-starfield, procedural, spectra, the tile shader and regression controls. The other checkout was left unchanged.

## Network test

The 36 fixed hosts from network.cjs use a 25 pc grid and the strongest tenth of Hessian ridge pixels inside 5.5 kpc. Rotation averages 15 nonzero shifts. Each cell gives the 0718d2d and 9c11307 medians. The script approximates orientations by in-plane rotation. The Gaussian packet count overweights associations with more components. The ridge estimator and the PHANGS-JWST segmentation differ.

| Smoothing σ | HII on ridges | Rotated | Column on ridges | Components | Largest area share |
|---|---|---|---|---|---|
| 25 pc | 18.2% → 98.2% | 13.3% → 13.6% | 35.5% → 36.4% | 624 → 776 | 1.7% → 1.3% |
| 50 pc | 18.8% → 96.8% | 13.2% → 14.0% | 36.3% → 37.2% | 502 → 630 | 2.4% → 1.7% |
| 100 pc | 19.5% → 85.5% | 13.7% → 15.1% | 35.5% → 34.6% | 218 → 299 | 6.1% → 3.6% |

There is no external target for this association share: the 75–80% figure used here before came from NGC 628, which is held out for evaluation. The shared-parent adapter places even the older association centres directly on the molecular mass ranks. There is no realistic age-dependent drift yet.

## WebGPU edit latency

Medians in milliseconds for first GPU completion / catalogue settled. Each cell gives the 0718d2d pair followed by the 9c11307 pair. The machine was shared with other jobs. Three repeats cannot resolve small changes reliably.

| Edit | Desktop | Phone viewport, host speed | Phone viewport, projected ×4 |
|---|---|---|---|
| Spiral to barred | 109.5 / 109.5 → 100.7 / 100.7 | 100.4 / 100.4 → 107.6 / 107.6 | 401.6 / 401.6 → 430.4 / 430.4 |
| Mass proxy | 88.7 / 88.7 → 90.7 / 90.7 | 75.1 / 75.1 → 82.2 / 82.2 | 300.4 / 300.4 → 328.8 / 328.8 |
| Knots (gas proxy) | 105.6 / 105.6 → 100.7 / 100.7 | 63.0 / 63.0 → 96.1 / 96.1 | 252.0 / 252.0 → 384.4 / 384.4 |
| Bar strength | 94.0 / 94.0 → 113.8 / 113.8 | 72.3 / 72.3 → 79.4 / 79.4 | 289.2 / 289.2 → 317.6 / 317.6 |
| Arm count | 95.7 / 95.7 → 105.4 / 105.5 | 88.0 / 88.0 → 95.0 / 95.0 | 352.0 / 352.0 → 380.0 / 380.0 |
| Seed | 101.9 / 101.9 → 106.0 / 106.0 | 89.9 / 89.9 → 87.8 / 87.8 | 359.6 / 359.6 → 351.2 / 351.2 |
| Merger time | 375.1 / 375.1 → 370.9 / 370.9 | 308.2 / 308.2 → 363.4 / 363.4 | 1232.8 / 1232.8 → 1453.6 / 1453.6 |

The release gate fails. The projected settle times fit the requested budgets under this definition of settling. First completion exceeds 100 ms for most desktop edits and for every projected phone edit. Bar strength on desktop and the phone gas proxy show clear median regressions in this run. The queue and catalogue signals cannot establish convergence of all displayed pixels. The paired run overlapped CPU processing of the golden diffs. Profiling isolated barred generation found appreciable cost in spur geometry, vertical equilibrium, allocation and garbage collection. The edit path still performs synchronous generation.

## Verification

TypeScript, all 34 shader checks and all 451 tests across 55 photoreal suites passed, including gas transfer, field and catalogue regressions. Existing ABI hashes were retained for the explicit control. The new gas-backed hashes cover the new default.

The external golden.py capture covered all 26 scenes. Comparison with the registered e5b3a1ac8db1 anchor failed all 104 image checks. All 52 optics conservation checks passed. Every comparison reports a change of resolved renderer state. Even the lone-star control uses different band IDs (F625W vs F814W in red), camera schema, Hα settings and metering. The old anchor cannot isolate this branch's effects. Intentional scale, colour, extinction and emitter changes also affect disc images. No golden pins were changed.

## Camera throughput

The standard orbit and fly paths ran on Apple M3 Pro in Chrome, one pass with 60 settling and 60 measured frames per path and viewport. This uses the project harness and its default resolution behaviour. The mobile figure includes the assumed fourfold cost. Each row shows the maximum of the p95 CPU and GPU costs. GPU timestamps sample only some frames. These shared-host snapshots cannot demonstrate sustained full-resolution performance. The runner records the harness checkout in both JSON files. The servers supplied separate production assets built from each revision.

| Path | 0718d2d ms | 9c11307 ms | Budget ms |
|---|---:|---:|---:|
| Orbit desktop | 100.7 | 128.4 | 16.7 |
| Orbit mobile | 118.8 | 158.3 | 33.3 |
| Fly desktop | 265.1 | 97.2 | 16.7 |
| Fly mobile | 250.8 | 95.2 | 33.3 |

Both runs missed all four budgets. The orbit regression and the variance on fly need investigation on an idle GPU before release.
