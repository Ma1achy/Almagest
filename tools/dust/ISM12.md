# ISM round 12

The control is 4c2a2941. The older expert P01 and P02 crops motivated the tests. Re-rendering the control mattered. The current NIRCam field has an extensive smooth cyan component and fewer compact blue peaks than the release. The synthetic pink peaks already have substantial scatter about the lanes. These results do not support a single rigid offset or a simple excess of blue sources.

## Model changes

* Each OB rank keeps its mass draw and clock. Give the group a release time of 3 + √M Myr in the existing relative mass units and a persistent planar velocity dispersion of 7–21 pc/Myr. More massive groups disperse later. Extinction follows the foreground column at the new location. No additional screen is applied.
* Within each resolved H II complex, give the older group 18–32% of the continuum, an age lag of 0.5–3.5 Myr and a line share that decays over 2 Myr. Group size increases with lag. The main fronts have 9 pc dispersion plus the density-dependent Strömgren contribution. The line and continuum partitions each sum to one. The gas ledger still uses the parent photon supply. The stellar template at the older age can change broadband colours at fixed allocated r luminosity.
* A young bubble illuminates **all** nearby molecular packets. A compact quadratic shoulder peaks at the wind radius and fades to zero at twice the shell width. The source strength vanishes with shell area. The centre follows the warped plane. Bound the illuminated fraction where bubbles overlap, attenuate it with peak column and vary porosity by persistent packet rank. Redistribute the existing absorbed energy with these weights. No additional packets, texture reads, iterative solves or changes to rendering budgets.
* Stretch loose cold packets, reserve less weight for compact circular cores and narrow resolved fronts across the flow. Increase the correlation lengths of the two shared column samples. In the outer cold layer, mix the independent vertical draws with two bending waves in physical coordinates. Keep the host warp. Increase lifted transverse σ from 42.5–75 to 62–102 pc. All these scales and fractions are modelling choices.

## Display evidence

Run `python3 tools/dust/panel.py control candidate reference` with NumPy, Pillow, SciPy and scikit-image. Each directory contains nir.png, mir.png, acs.png, edge.png and fly.png. These comparisons use identical operations on all three images in each row. Different galaxies, source coverage, stretches, unresolved stars and native optical transfer functions confound inference. These are diagnostics on known images, with no new blind score.

Use Chrome WebGPU, spiral 628 at 23°, redshift zero, distance 15.77 Mpc, frozen noise frame 7. For nir and mir use the NIRCam and combined Webb press library views at 800 × 640 and zoom 4.3. For acs select Hubble ACS with Hα at 1000² and zoom 2.44. Keep the default orientation. Webb references are the full P01 source images ref1 and ref2 from the FEAST releases [potm2308b](https://esawebb.org/images/potm2308b/) and [potm2308a](https://esawebb.org/images/potm2308a/). ACS uses the 800² [M51](https://esahubble.org/images/heic0506a/) panel starting at (1624,54) in G2 r4 m51-disc.jpg.

| Observable | Before | After | Reference |
| --- | ---: | ---: | ---: |
| Blue peaks / local B−R rms in display codes | 1251 / 8.55 | 1274 / 8.85 | 2043 / 11.71 |
| Bright cyan area, % | 76.55 | 77.14 | 3.35 |
| Warm peaks / warm detail rms | 909 / 10.61 | 884 / 11.00 | 1366 / 12.31 |
| Largest connected share of warmest tenth, % | 19.2 | 16.5 | 18.2 |
| Pink peaks / median height in codes | 65 / 17.70 | 68 / 16.27 | 499 / 14.73 |
| Median pink half-height diameter, pc | 88 | 122 | 122 |
| Pink area, % | .817 | .847 | 13.700 |
| R−B excess at 0 / 52 / 105 pc from crest | 6.48 / 2.16 / −.91 | 7.36 / 1.75 / −1.76 | 6.34 / 5.17 / 2.65 |
| Dust junctions / terminal segments | 110 / 218 | 91 / 214 | 671 / 953 |
| Terminal length p90, pc | 210 | 210 | 245 |

The warm map breaks into smaller regions. Local colour scatter rises slightly but the broad cyan excess persists. The pink gain is fragile. Resample both ACS fields to 800² over approximately 14 kpc. Apply the same Gaussian σ of 1.4 px, detect 5 × 5 maxima of pink excess above 8 codes against a 9 px background, and measure half height on eight rays. At σ of 1, 2 and 3 px, counts are 84 → 83, 36 → 41 and 20 → 19 against 691, 304 and 147. At the main σ and a stricter 20-code cut, 28 → 20 against 113. Native PSFs cannot be reconstructed from these composites. The detections are colour candidates, not confirmed nebulae. Skeleton path lengths use pixel counts, with no diagonal correction. Both junction counts and shoulder reddening regressed. A narrower colour peak alone does not solve the dimple problem.

## Signed offsets

Use the outward curvature normal of the closest linear dark ridge within 35 pixels. Measure the signed projection from that ridge to each pink or blue maximum, splitting at 220 pixels. The two tracers are loose proxies for younger and older light. The signs do not identify the direction of rotation. Entries are 16th / 50th / 84th percentiles in projected pc.

| ACS tracer | Before | After | M51 |
| --- | --- | --- | --- |
| Pink inner | −112 / 34 / 146 | −133 / 40 / 127 | −98 / −26 / 92 |
| Pink outer | −118 / 47 / 147 | −144 / 41 / 155 | −93 / 15 / 115 |
| Blue inner | −317 / −107 / 127 | −336 / −99 / 175 | −155 / −5 / 149 |
| Blue outer | −172 / −39 / 167 | −164 / −46 / 142 | −146 / 0 / 154 |

Only 16 inner and 39 outer pink peaks qualify after the change. Use the independent donor test in ism-continuity.test.ts for actual ages. Project the displacement since birth on the local bent arm normal at birth. Split by natal radius at 3.85 kpc. The central 68% spans for ages under 6 Myr and 12–30 Myr are 255 → 256 and 1526 → 1518 pc inside, 190 → 220 and 1043 → 1203 pc outside. Old populations can cross several branches. The nearest visible ridge and natal site answer different questions. The broad inner blue distribution remains a mismatch.

## Linear images and vertical structure

Follow [ISM11](ISM11.md) for the 900² BVI and optical depth measurements, with the ACS custom bands, 0.2 arcsec pixels, PA and azimuth zero and literal geometry. Run morphology.py and periodicity.py. Re-read the central 2400² pixels of the three [PHANGS–HST NGC 1566](https://archive.stsci.edu/hlsps/phangs-hst/ngc1566/) v1 science files and bin 4 × 4.

| Field | Median B−I / B−V width, pc | Central dark regions | Median B deficit, mag |
| --- | --- | ---: | ---: |
| Spiral | 192 / 340 → 164 / 275 | 34 → 36 | .334 → .376 |
| Barred | 191 / 335 → 164 / 268 | 29 → 23 | .292 → .331 |
| NGC 1566 | 140 / 147 | 12 | .215 |

Both pass the polar artefact guard. The largest radial peak, angular peak and alignment across the two discs are 1.126, 1.620 and 23.3%.

For edge.png use edge_on at 90°, pan [1,0,0], 6 kpc across, 900². Apply asinh(6 × flux / per-band p99) divided by asinh(9). For the observed panel rotate the [NGC 4013 WFPC2 image](https://esahubble.org/images/opo0107a/) 37.4°, centre at (.62,.437) of the rotated image, and crop 6 kpc at 17 Mpc ([Howk & Savage 1999](https://arxiv.org/abs/astro-ph/9810438)) using 1.73 arcmin over 1041 pixels. At 10 pc sampling, count dark residuals 600–1500 pc off the plane connected to the inner 420 pc. Both models give 0%. The alternative red mask gives 100%, but its high-latitude area drops from 4272 to 171 pixels. The observed values first reported here came from NGC 891, which is held out for evaluation; they were removed on 19 Dec 2026, and NGC 4013 has not been measured with this test yet. In the raw τV maps the 99th percentile there drops from 2.25 to .75 and area above .2 from 24.0% to 17.7%. The most opaque detached spots diminish. This does not recover the observed high-latitude network.

For fly.png use the S5 camera from dust.spec.ts at 68° and 800². Use the 560² Gaia panel at (1174,100) of round 11 inside.jpg. Credit ESA/Gaia/DPAC, acknowledgement A. Moitinho, [CC BY-SA 3.0 IGO](https://creativecommons.org/licenses/by-sa/3.0/igo/). On a common 560² grid, trace the minimum of mean RGB blurred at σ 5 in the central 56 rows and 420 columns. Height standard deviation rises from 2.23 to 6.22 px against 13.79. Mean brightness in the central 14 rows relative to the central 98 rises from .476 to .506 against .846. The real sightline is still more irregular and less dark.

## Verification

Both 4c2a2941 catalogue digests reproduced in a temporary checkout. The new digests replay with the same packet IDs. The donor age test runs against both versions. Production Vite build, TypeScript and all 34 WGSL validations passed. All 529 photoreal unit tests passed. Two worker reporting timeouts on the first run led to a full clean repeat with `vitest run tests/unit --pool threads --maxWorkers 3 --no-cache`. No test thresholds changed.

Root tests passed 970 with one skip. As in round 11, the temporary copy decoded URL pathnames in cpu-core and export-source to handle spaces in the volume name. Python 3.12 with NumPy 1.26.4 passed all 21 tests. The separate Galaxy-JEPA Python 3.11 environment with NumPy 2.4.6 scored 215 instead of 213 in the frozen phase0 baseline replay. No phase0 inputs or tests changed.

Both production builds ran the 32 Playwright cases with the Galaxy-JEPA 048f4d3 fixtures. Both passed all eight WebGPU parity scenes. The control passed 29 cases, missing the S5 centre anchor by .03 code beyond tolerance, viewer device selection and gallery timing. The candidate passed 29 initially. The desktop ALEXA test saw 2 of 10 linear peaks and required more than 2.5. It saw 5 on full survey retry. WebKit lost the GPU during a readback and passed the entire survey on retry. Both phone cases then passed.

The candidate gallery hit the five-minute timeout twice. Repeating just the original knot sweep and synchronised benchmark in fresh pages gave monotone blue flux on both builds. At knots .12 / .14 / .16 the new display means were 46.139 / 46.089 / 46.013. Both builds failed 16.67 ms. Orbit, deep zoom, flight and scrubbing took 51.25 / 195.55 / 45.87 / 53.68 ms before and 51.02 / 195.96 / 45.75 / 56.47 ms after. These isolated runs omit prior gallery state.

Run tools/perf/ism-edits.mjs in both URL orders. Each build got 42 edits per viewport. Warm excludes the first seven on each page. Times cover the first completed GPU submission and the tool's refinement check, excluding OS presentation. The phone viewport uses the host GPU. These are shared-machine measurements.

| Viewport | Median first, ms | p90 first | Warm median | Warm max | First ≥100 ms | Max settled |
| --- | --- | --- | --- | --- | --- | --- |
| Desktop | 46.8 → 43.1 | 127.1 → 132.6 | 37.9 → 35.3 | 57.2 → 56.4 | 9 → 9 | 321 → 305 |
| Phone | 29.9 → 31.1 | 122.4 → 76.8 | 20.5 → 21.5 | 37.6 → 41.0 | 8 → 4 | 305 → 2280 |

The slowest candidate edit was the first phone-viewport switch to barred. All warm edits met the first-update target. The cold misses and phone outlier preclude claiming the contract is met.
