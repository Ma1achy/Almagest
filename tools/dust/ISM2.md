# ISM and structure integration

The two parents are 30dad89 and 6fb3688. Gas hosts now draw the structures first. H II emission consumes their ObRootDonorCapture records (including metallicity, 3D displacement, age and r luminosity). Standalone gas studies use the same emitter in a private buffer. Only the first 512 stable candidate ranks are traced. Ionising weights taper to zero by 12 Myr. The effective rate per region assumes eight regions per complex. This is a prior, not a measured ionising spectrum. The recombination budget is still set by H₂. Swept shells and local heating join by candidate rank, since a compacted list of young regions has gaps.

The complex geometry, stellar time, smooth corotation and cached column responses come from the structure parent. Both fractional gas endpoints evaluate integral patterns. The upper endpoint used to inherit a fractional phase. Gas-free isolated hosts bypass the logarithmic HI size prior and emit no dust or H II. Non-equilibrium progenitors retain the historical dust treatment. These are outside the scope of the equilibrium solver.

## Catalogue pins at integration

* Spiral 8dedd664 → a7bd3fc24d6bc9984b36f48dd7f810642f431d4ea461811458dc39975cdf8257. The shared SSP mass budget, evolving wave and new shock coordinates replace the old logarithmic ridge and independent cluster draw. Seed 628 now has 77 active OB parents, 8,674 packed records and a 4.71551 kpc unit.
* Barred 45880b81 → 675253ce06accfa2309f30b3fa079f09c6bbb8f1e1eaff92228586646efafd95. The new bar potential, ring geometry and corotation move shock sites. OB ages and the molecular parent join change heating and extinction. Seed 1300 now has 9,514 records and a 4.43428 kpc unit.

Both hashes include the OB-before-HII draw order. No image anchors or legacy hashes were regenerated. Direct whole-buffer SHA comparisons against 6fb3688 with g2=0 matched spiral, barred, elliptical and Antennae. With g2=1 elliptical still matches. Antennae differs from forced G2 because the new isolated-host condition excludes merger dust from that flag. The default merger remains on the legacy path.

## Integration checks

The 44 desktop survey/hardware views ran through field.spec.ts. TypeScript and 34 shader validations passed. The first unit pass hit host contention and timeouts. Separate retries passed. ism-continuity.test.ts checks donor coordinates at three epochs, phase mass ranks, the empty endpoint and local edits. For a separate combined scan we compared packed positions and softplus luminosities using frame, component, archetype and seed ID. Change is absolute flux change plus common flux times displacement in scene units, divided by initial luminosity. Steps were 0.001 × max(0.1, parameter), halved twice. All 33 isolated numeric probes and merger time converged. Seed, winding, toggles, tiers and categorical choices are discrete. The three other merger probes failed on both branches with identical values. Mass ratio .7 gave .0178/.0183/.0719, pericentre 1.2 gave .0673/.0396/.0342 and tilt 25 gave .0167/.0232/.0147. Arm count at 2 improved from .2176/.2173/.2172 to .000482/.000242/.000120. These local measurements cannot establish global continuity.

Production Chrome, three alternated pairs using ism-edits.mjs plus a direct gas fraction edit to .32 after mass. Each sequence below reports median first queue completions in ms for preset, mass, gas fraction, knots, bar, arms, seed and merger time. Phone means host GPU at 390 × 844 DPR 3. Cost variance was high on this shared machine.

| Configuration | Desktop | Phone viewport |
|---|---|---|
| 6fb3688 default | 85 83 69 62 68 66 78 109 | 64 54 46 51 51 52 58 84 |
| Combined default | 94 83 96 84 73 88 96 108 | 77 69 70 68 59 56 75 88 |
| 6fb3688 forced G2 | 150 110 129 100 92 120 111 140 | 120 91 93 112 87 83 84 92 |
| Combined paired with forced G2 | 107 132 124 97 92 102 114 133 | 101 92 100 96 82 81 101 102 |

The default change costs real time. The forced-G2 comparison is mixed. The latency gate remains open.

## Visual round against 8a2d4dd

### Catalogue changes

* Spiral a7bd3fc2 → 6ddb930c98cdfbc75e26ffdca88b062d29f5aa4575a94414cb56bcb2ebde9ad5. Ring-preserving transport concentrates molecular sites and cold atomic gas at the corrugated shock. Spur entrainment bends the cold sheet. The enriched neutral mixture changes the extinction and reradiated energy. The larger donor prefix, increased density and separate compact line and envelope budgets take the H II count from 308 to 572.
* Barred 675253ce → 5367de113585a75440a961609466d4f6b2c9f1f2f038f76863975f5e9336e92d. The same transport fades inside the bar, moving the outer OB and cloud sites together. Atomic dust enrichment, revised shell radii and the 960-rank ionising sample change heating and take H II from 276 to 468.

Compared packed buffers by archetype. Diffuse light is byte identical in both discs. Only OB, dust and H II changed. Elliptical and Antennae match across all records. Phase mass errors are below 8e-14 and integrated IR ratios differ from unity by less than 2e-9 for these discs. The trial neutral fraction approaches 1% dust by mass at the reference setting. It raises spiral dust mass from 13.53 to 36.29 million solar masses. The fitted dust scale increases from 1.15 to 5.15 disc scale lengths, a concern for the outer profile. This is a single-view calibration.

### Inside the disc

Seed 628, 900 × 600, same camera and renderer settings on both sides. These baselines are remeasured after integration. Median extinction uses 1.085736 τV smoothed at σ = 0.85 px. The slope fits mean horizontal Hann-windowed power of log column between 0.25 and 3 cycles per degree. Granularity is the standard deviation of linearised sRGB luminance divided by its σ = 2 px Gaussian mean minus one, clipped to the 1st and 99th percentiles.

| S5 | Integrated | Revised | Reference |
|---|---:|---:|---:|
| Median A_V in mag | 0.351 | 1.798 | 2.03 |
| Granularity | 0.103 | 0.315 | 0.381 |
| Power slope | −2.10 | −2.24 | −2.10 |

The 90th percentile of extinction rises from 4.12 to 11.09 mag. In pixels gaining over 2 mag, bright 5 × 5 local maxima fall from 747 to 222. Elsewhere they fall from 393 to 376. The threshold is linear luminance above 0.25 and twice the local mean. Exposure and blending affect these counts. They measure visible peaks rather than identified stars.

### NGC 4535

Compared five revisions using a matched field at 15.77 Mpc and inclination 44.7°. Legacy uses 512 px at 0.262 arcsec, Phase 0 DECam zrg detector visits (270 s, stack 3), sky from brick 332761 and the replay PSF/noise matching and picture stretch. The separate frozen replay uses NGC 2676. [PHANGS-HST](https://stdatu.stsci.edu/hlsp/phangs/phangs-hst) F438W, F555W and F814W were binned to 0.20 arcsec over 900 px. The red overlay projects [PHANGS-MUSE catalogue](https://vizier.cds.unistra.fr/viz-bin/VizieR?-source=J/A+A/658/A188) Hα fluxes with 0.56 arcsec FWHM. The comparison lacks direct HST narrowband imaging. Model line overlay uses positive F658N minus 0.8 F625W and 0.2 F775W, smoothed to that width. Separate asinh stretches scale each band to its 99th percentile and line to its 99.95th. The native HST display separately estimates the rest-frame blend from the coarse spectral cell above adjacent continuum, weighted by ACS throughput. This display approximation leaves detector integrations alone.

Each cell below gives median half-prominence width in pc, signed radial offset in pc and peak contrast in mag. The colour excess proxy subtracts the 300 pc smoothed colour from B−I at 30 pc or g−z at 52 pc. The two model column rows use the corresponding difference of A_V maps. Their amplitudes are not directly comparable to colour excess. Sample 360 projected radial cuts every 10 pc from 1.2 to 4.2 kpc. Require height 0.05 mag, prominence 0.07, width 40 pc and spacing 120 pc. Match the nearest I or z ridge within 600 pc using the 160 to 550 pc smoothed light ratio. Negative is inward.

| Map | Observed | Integrated | Revised |
|---|---|---|---|
| HST colour | 120 / −150 / .332 | 186 / +60 / .401 | 173 / +10 / .392 |
| Legacy colour | 219 / −70 / .295 | 298 / −50 / .337 | 305 / −30 / .318 |
| HST scale A_V | — | 125 / −50 / .581 | 148 / −100 / .886 |
| Legacy scale A_V | — | 169 / −80 / .504 | 207 / −140 / .858 |

The shock is visible against the inner light. Colour lanes remain too wide and the HST offset is missed. Interarm feathers are weak and both the bright haze and isolated points remain visible.

Within 6 kpc, merge model compact packets greedily within 43 pc in descending order of nebular luminosity excess near 654 nm. Compare the top 50 to the top 50 extinction-corrected Hα sources in the deprojected catalogue (approximate PA 180°). Fit differential α = 1 + 1 / mean(ln(L / Lmin)). Median in-plane nearest-neighbour distance approximates chain spacing. The sample uses equal ranks without a common completeness limit. The blended spectral bin, aperture and approximate orientation limit interpretation.

| H II proxy | Integrated | Revised | MUSE |
|---|---:|---:|---:|
| Regions | 110 | 271 | 843 |
| Differential α | 1.61 | 2.05 | 2.45 |
| Spacing in pc | 94 | 260 | 285 |

### Final verification

TypeScript, 484 unit tests across 57 suites, 34 WGSL validations and the desktop field test (44 views) passed. The frozen replay reproduced the real and disabled-model PNGs byte for byte. The same 37-control scan passed 34, with the same three merger failures and values as at integration. Arm count now gives .000401/.000201/.0000995.

First queue completion medians in ms. The five paired runs against round 1 omit the gas edit. The nine paired runs against the merge include it. First and settled medians agree. Columns within each sequence follow the integration order above.

| Build | Desktop | Phone viewport |
|---|---|---|
| 30dad89 | 99 86 — 90 92 90 89 316 | 85 75 — 75 68 74 83 308 |
| Revised vs 30dad89 | 101 92 — 85 75 83 96 108 | 81 66 — 68 59 67 77 99 |
| 8a2d4dd | 94 84 96 83 82 89 94 108 | 77 68 68 66 59 67 76 92 |
| Revised vs 8a2d4dd | 100 88 92 92 91 83 101 108 | 78 67 73 66 59 67 75 91 |

An initial three-pair phone arm result of 51 → 67 ms did not repeat. The longer run shows desktop knots and bar edits up 9 ms and phone gas up 5 ms. This does not establish latency parity. No rendering tier or sampling budget was reduced to offset these costs.
