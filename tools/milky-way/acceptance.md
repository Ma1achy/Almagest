# Milky Way acceptance from the Sun

**84/120 → 88/120.** The spec still fails. All reference values, tolerances and bounds are unchanged. The baseline is e85d9bc1.

| Quantity | Failures before | Failures after |
|---|---:|---:|
| sb | 5 | 5 |
| bOverR | 5 | 6 |
| fwhmDeg | 6 | 7 |
| logAvStd | 4 | 3 |
| darkFraction | 0 | 0 |
| medianAv | 3 | 2 |
| halpha | 9 | 5 |
| counts0 | 0 | 0 |
| counts1 | 0 | 0 |
| counts2 | 4 | 4 |

The tables include every check that failed in either run. Coordinates are Galactic longitude and latitude in degrees. Surface brightness and Hα are relative to the central box. Colour is linear BP/RP. Column statistics use degrees, dex, fraction and V-band magnitudes. Count bins are G < 14, 14–16 and 16–18 in stars per square degree. Survey measurements come from [sky.py](sky.py) and the Gaia DR3 cones recorded in [the spec](../../tests/milky-way.spec.ts). All pass decisions use unrounded measurements.

## Ionized gas

| l,b | Check | Lock | Survey | Before | After | Result |
|---|---|---:|---:|---:|---:|---|
| 30,0 | halpha | 0.2923 | 0.2923 | 0.4501 | 0.46684 | Fail → Fail |
| 90,0 | halpha | 1.433 | 1.433 | 0.0029641 | 1.0589 | Fail → Pass |
| 180,0 | halpha | 0.3029 | 0.3029 | 0.0017871 | 0.048328 | Fail → Fail |
| 270,0 | halpha | 2.08 | 2.08 | 0.0043868 | 1.239 | Fail → Pass |
| 330,0 | halpha | 0.8574 | 0.8574 | 0.28286 | 0.32985 | Fail → Fail |
| 0,-5 | halpha | 0.7894 | 0.7894 | 1.3649 | 1.3243 | Fail → Fail |
| 0,20 | halpha | 0.7035 | 0.7035 | 0.023714 | 0.65412 | Fail → Pass |
| 0,-20 | halpha | 0.07477 | 0.07477 | 0.11061 | 0.1934 | Pass → Fail |
| 0,90 | halpha | 0.01466 | 0.01466 | 0.001637 | 0.01687 | Fail → Pass |
| 0,-90 | halpha | 0.01543 | 0.01543 | 2.8737e-05 | 0.0078991 | Fail → Pass |

## Dust geometry and column

| l,b | Check | Lock | Survey | Before | After | Result |
|---|---|---:|---:|---:|---:|---|
| 30,0 | fwhmDeg | 4.429 | 1.303 | 1.3033 | 1.3033 | Fail → Fail |
| 90,0 | fwhmDeg | 7.806 | 5.725 | 5.2097 | 5.4696 | Fail → Fail |
| 180,0 | fwhmDeg | 9.881 | 9.881 | 9.6221 | 22.121 | Pass → Fail |
| 330,0 | fwhmDeg | 0.782 | 0.782 | 1.0427 | 1.0427 | Fail → Fail |
| 0,5 | fwhmDeg | 1.035 | 1.035 | 0.77559 | 0.77559 | Fail → Fail |
| 0,-5 | fwhmDeg | 1.294 | 1.294 | 0.77621 | 0.77621 | Fail → Fail |
| 0,20 | fwhmDeg | 0.4624 | 0.4624 | 0.23085 | 0.23085 | Fail → Fail |
| 30,0 | logAvStd | 0.3948 | 0.3948 | 0.47858 | 0.48344 | Fail → Fail |
| 330,0 | logAvStd | 0.2698 | 0.416 | 0.4419 | 0.44645 | Fail → Fail |
| 0,-5 | logAvStd | 0.3492 | 0.529 | 0.59032 | 0.60731 | Fail → Fail |
| 0,-20 | logAvStd | 0.1722 | 0.21 | 0.23475 | 0.21827 | Fail → Pass |
| 180,0 | medianAv | 2.963 | 2.963 | 4.0489 | 3.5359 | Fail → Pass |
| 0,-5 | medianAv | 3.026 | 1.644 | 2.1258 | 2.0602 | Fail → Fail |
| 0,-90 | medianAv | 0.03936 | 0.03936 | 0.023651 | 0.02366 | Fail → Fail |

## Stellar light and foreground attenuation

| l,b | Check | Lock | Survey | Before | After | Result |
|---|---|---:|---:|---:|---:|---|
| 30,0 | sb | 0.4319 | 0.4319 | 1.3032 | 1.3195 | Fail → Fail |
| 90,0 | sb | 0.4093 | 0.4093 | 0.22019 | 0.25368 | Fail → Fail |
| 180,0 | sb | 0.2446 | 0.2446 | 0.12706 | 0.14637 | Fail → Fail |
| 0,-5 | sb | 1.247 | 1.247 | 1.829 | 1.8759 | Fail → Fail |
| 0,-20 | sb | 0.2292 | 0.2292 | 0.42409 | 0.42195 | Fail → Fail |
| 0,0 | bOverR | 0.2361 | 0.2361 | 0.17872 | 0.17452 | Fail → Fail |
| 180,0 | bOverR | 0.4604 | 0.4604 | 0.48036 | 0.51426 | Pass → Fail |
| 330,0 | bOverR | 0.3191 | 0.3191 | 0.27622 | 0.28429 | Fail → Fail |
| 0,-5 | bOverR | 0.2444 | 0.3004 | 0.2769 | 0.27946 | Fail → Fail |
| 0,20 | bOverR | 0.4246 | 0.4246 | 0.34636 | 0.35341 | Fail → Fail |
| 0,90 | bOverR | 0.6602 | 0.6602 | 0.55126 | 0.55361 | Fail → Fail |

## Resolved stars

| l,b | Check | Lock | Survey | Before | After | Result |
|---|---|---:|---:|---:|---:|---|
| 0,0 | counts2 | 15756 | 15756 | 0 | 0 | Fail → Fail |
| 330,0 | counts2 | 16894 | 16894 | 0 | 0 | Fail → Fail |
| 0,5 | counts2 | 65938 | 65938 | 0 | 0 | Fail → Fail |
| 0,-5 | counts2 | 135266 | 135266 | 0 | 0 | Fail → Fail |

## Survey values outside legacy bounds

Passing the survey through the same inequalities rejects 13 of 84 non-count values and 32 of 36 count values. This is a consistency check, independent of the renderer. The non-count values below were measured on the harness grid using Planck PR2 GNILC, LAMBDA Finkbeiner and Gaia DR3 linear flux. The catalogue comparison uses the spec's stored cone counts. No new Gaia archive query was made.

| l,b | Quantity | Lock | Allowed range | Survey |
|---|---|---:|---:|---:|
| 0,0 | counts0 | 0.7 | 0–11.05 | 1321 |
| 0,0 | counts1 | 1.3 | 0–11.95 | 4687 |
| 30,0 | fwhmDeg | 4.429 | 3.3218–5.5363 | 1.303 |
| 30,0 | medianAv | 4.452 | 3.339–5.565 | 6.211 |
| 30,0 | counts0 | 0 | 0–10 | 462 |
| 30,0 | counts1 | 0 | 0–10 | 2626 |
| 30,0 | counts2 | 16.7 | 0–35.05 | 13130 |
| 90,0 | fwhmDeg | 7.806 | 5.8545–9.7575 | 5.725 |
| 90,0 | counts0 | 0.7 | 0–11.05 | 1401 |
| 90,0 | counts1 | 0 | 0–10 | 5387 |
| 90,0 | counts2 | 0 | 0–10 | 19950 |
| 180,0 | logAvStd | 0.09654 | 0.03654–0.15654 | 0.1629 |
| 180,0 | counts0 | 0 | 0–10 | 684 |
| 180,0 | counts1 | 0 | 0–10 | 1814 |
| 180,0 | counts2 | 0 | 0–10 | 6454 |
| 270,0 | bOverR | 0.514 | 0.4626–0.5654 | 0.4548 |
| 270,0 | counts0 | 0.7 | 0–11.05 | 390 |
| 270,0 | counts1 | 0.7 | 0–11.05 | 844 |
| 270,0 | counts2 | 0 | 0–10 | 3135 |
| 330,0 | logAvStd | 0.2698 | 0.2098–0.3298 | 0.416 |
| 330,0 | counts0 | 0 | 0–10 | 844 |
| 330,0 | counts1 | 0.7 | 0–11.05 | 3971 |
| 0,5 | sb | 1.061 | 0.7427–1.3793 | 0.5375 |
| 0,5 | counts0 | 0.7 | 0–11.05 | 915 |
| 0,5 | counts1 | 1.3 | 0–11.95 | 9319 |
| 0,-5 | bOverR | 0.2444 | 0.21996–0.26884 | 0.3004 |
| 0,-5 | logAvStd | 0.3492 | 0.2892–0.4092 | 0.529 |
| 0,-5 | medianAv | 3.026 | 2.2695–3.7825 | 1.644 |
| 0,-5 | counts0 | 0.7 | 0–11.05 | 3756 |
| 0,-5 | counts1 | 1.3 | 0–11.95 | 27844 |
| 0,20 | logAvStd | 0.166 | 0.106–0.226 | 0.2275 |
| 0,20 | counts0 | 0 | 0–10 | 366 |
| 0,20 | counts1 | 0 | 0–10 | 1170 |
| 0,20 | counts2 | 0 | 0–10 | 4584 |
| 0,-20 | counts0 | 0 | 0–10 | 422 |
| 0,-20 | counts1 | 0 | 0–10 | 1798 |
| 0,-20 | counts2 | 0 | 0–10 | 6677 |
| 0,90 | logAvStd | 0.1305 | 0.0705–0.1905 | 0.2085 |
| 0,90 | counts0 | 0 | 0–10 | 127 |
| 0,90 | counts1 | 0 | 0–10 | 159 |
| 0,90 | counts2 | 0 | 0–10 | 438 |
| 0,-90 | bOverR | 0.6049 | 0.54441–0.66539 | 0.7187 |
| 0,-90 | counts0 | 0 | 0–10 | 159 |
| 0,-90 | counts1 | 0 | 0–10 | 215 |
| 0,-90 | counts2 | 0 | 0–10 | 350 |

## Source and transport model

The previous catalogue emitted from 148 groups. The nearest diffuse donor was about 1.65 kpc away. A 1 kpc vertical layer attached only to those groups left large holes near the Sun. The new quadrature assigns a share of the same OB photon budget to the azimuthal mean of the molecular SFR. It uses 116 kernels in six annuli out to 15 kpc. Their in-plane FWHM equals the 2.5 kpc cell spacing. The Gaussian vertical dispersion matches the midplane density and integral of a 1 kpc exponential. [Hill et al. 2008](https://arxiv.org/abs/0805.0155) measure mean log₁₀(EM sin |b|) of 0.146 with 0.190 dex spread in the diffuse sample. The corresponding lognormal has a median of 1.40 and an arithmetic mean of 1.54 pc cm⁻⁶. Integration of the model layer at the solar circle gives about 1.6. The full two-sided recombination column is 2 αB EM. This assignment draws about 9.3% of the Galactic rate from the existing diffuse budget. The brighter association envelopes retain the balance. The code preserves the existing line template capacity limit.

Six local nebulae take their share from compact sources and scale with the same absorbed ionizing rate. Their positions and dimensions are in the galaxy's frame. Their projected second moments approximate filled spheres and shells. These are line sources with no second allocation of stellar continuum. They use spare slots only when the complete set fits. Small and exact-budget catalogues retain the previous sampling.

* [McCallum et al. 2025, §§3.2–3.3](https://arxiv.org/pdf/2503.14348) give the local geometry, Sh 2-117's ionizing rate and a 64% dense-gas absorption fraction for the ensemble. Applying that ensemble fraction to Bajamar is an assumption. [Wood et al. 2005](https://arxiv.org/abs/astro-ph/0506340) give the Sh 2-27 rate. [Şahan & Haffner 2016](https://doi.org/10.3847/0004-6256/151/6/147) give the λ Ori rate.
* [Purcell et al. 2015](https://doi.org/10.1088/0004-637X/804/1/22) give the Gum geometry. For Gum and Orion-Eridanus the adopted rates use the apparent Finkbeiner excess within the outer radius, rounded to two significant figures. The Orion A rate assumes a factor of two foreground loss. The apertures include projected neighbours, with possible overlap in Orion. These are estimates. Reproduce them with [ionising-sources.py](ionising-sources.py) and the earth-view directory and LAMBDA FITS file as arguments. The central 10° CAR square gives 27.56 R in WHAM and 31.59 R in Finkbeiner. The spec's Finkbeiner tangent-plane mean is 31.70 R. Only the relative line ratios are tested.
* The volume multiplies both dust and embedded emission by the neutral cavity mask and turbulent field. That suppresses nearby ionized emission, especially Sh 2-27 inside the wall. Smooth kernels use the existing Gaussian chord integration and foreground dust transmittance. Their deposit slots are cleared so the volume cannot count them again.

## Vertical structure and extinction

The pressure model plus shock cooling assigned about half of the outer H I to the cold phase. [Dickey et al. 2009](https://arxiv.org/abs/0901.2379) measure 15–20% for a 50 K cold phase. The new pressure normalization accounts for the already cold, captured shock component. It transitions over 1 kpc beyond the solar circle, retaining arm pressure contrasts. The profile gives about 17–19% at R = 10–15 kpc. Equal numbers of cold and warm packets previously had equal weights. In the measured outer disc their dust now follows the phase fractions and the existing warm-phase depletion. This shifts dust between the two hydrostatic thicknesses while retaining the integrated dust budget. The atomic and CO velocity dispersions, stellar disc heights, warp and flaring law stay fixed.

A trial applying lower Mach contrast to the warm and lifted phases at the Local Bubble reduced polar scatter to 0.047 and 0.028 dex versus 0.209 and 0.116 in Planck. It was removed. Applying the phase weights to the inner disc as well as the outer disc reduced the +5° dark fraction from 0.898 to 0.814 versus 0.938 measured. The outer-disc prescription is therefore limited to the domain of the 21 cm measurement. The shell position, transition width and polar checks are unchanged.

## Stellar population handoff

The Gaia linear flux maps sum catalogue detections. The viewer integrates sources below the catalogue limit and scattered light as well. A change in central attenuation affects every relative G measurement. Gaia BP/RP and G are already registered passbands. The survey comparison alone does not identify a unique change to the stellar height, warp or scattered fraction.

At revision 92a534f6 of arch/mw-stars2, src/makers/galaxy/scene/star-counts.ts already tabulates a solar-neighbourhood G luminosity function. The branch allocates the resolved component in tile-radiative-raster.wgsl and draws it in sky-layers.wgsl. This branch's tracer peaks cannot substitute for that population. No second handoff was added. After integration, validate the luminosity function separately for thin disc, thick disc and halo against the apparent magnitude distribution with distance modulus, foreground extinction and selection applied once per population, following [Robin et al. 2003](https://doi.org/10.1051/0004-6361:20031117). Confirm that the resolved population reaches the linear measurement tap before comparing counts.

Only four of the 36 count locks are Gaia catalogue densities. For example, at (0,−5) the three Gaia DR3 densities in the spec are 3756, 27844 and 135266 per square degree. The locked values are 0.7, 1.3 and 135266. At (90,0) they are 1401, 5387 and 19950 versus 0.7, 0 and 0. The 32 legacy peak checks all exclude the corresponding stored catalogue densities. A catalogue that matches the survey across all magnitude bins would therefore fail those checks. See [lock provenance](locks.md).

## Regressions and limitations

Seven checks recovered and three regressed. Both poles, Sh 2-27, Gum and Cygnus now pass the relative Hα check. The central normalization still couples every field to a few bright associations. At −20° the added ionized emission exacerbates an existing excess. The anticentre and 330° fields remain too faint. The data do not support assigning residual flux by sky direction.

The anticentre median Aᵥ improved from 4.049 to 3.536, but BP/RP moved from 0.480 to 0.514, beyond the 0.4604 ±10% lock. Its main contiguous half-maximum interval spans rows 61–101, or 10.40°. The spec counts the full span of **all** rows above half peak. Row 148, at −17.31°, has median 2.196 mag against a 2.155 mag threshold, so the measured width is 22.12°. Planck gives 1.434 mag in that row and a 4.486 mag peak. This is a foreground discrepancy. An alternative using annular phase weights instead of the local pressure response gave 23.58° and the same 88 passes. It was discarded. The metric was left intact.

The ±20° widths sample the edge of the plane. The inner-disc widths differ by just one or two rows in several boxes. The south polar column remains low. The six local emitters and the molecular-SFR quadrature do not reconstruct the full 3D distribution of gas and young stars. No independent change to the stellar scale heights, flare, warp or scattering law was justified by this comparison.

## Verification

Tests used source copies on X10 with unchanged test files and isolated build outputs. Each GPU run acquired the shared lock with a 420 s alarm. Camera-name filters split the 224 entries across six holds. All three failed Milky Way trials and the baseline completed their measurements.

| Check | Result |
|---|---|
| Typecheck and production build | Passed |
| WGSL | 46 validated |
| Unit | 786 passed, 3 skipped, clean run with three threads |
| Milky Way | 88/120, spec failed |
| Dust | 4 passed |
| ISM | 3 passed, 1 optional skip |
| Field | 2 passed |
| Stellar | 224 camera entries and both speckle tests passed |
| Observe | 15 passed |
| Film-bag | 3 passed, desktop development edit missed the 100 ms limit |
| Gas maps | Passed, exclusive preview 30.5 ms, settled 551.5 ms |

Film-bag's first desktop development edit took 364.2 ms under contention and 341.9 ms in an exclusive hold. The same desktop test on the unmodified e85d9bc1 spiral also failed in an exclusive hold at 151.6 ms. The existing timing issue and the slower candidate measurement both warrant investigation. Gas-map timings measure the producer's desktop cold path and do not establish full-viewer latency.
