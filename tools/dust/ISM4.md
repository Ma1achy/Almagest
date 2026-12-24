# ISM round 4

## Integration and energy

44059828 joins 99c2994d and 81811a99. Apply the inverse-square mass distribution once, with the hot-spheroid gate before normalisation. Keep positive fading OB slots through the writer floor so the physical ruler cannot change the number of associations. The gas-free limit uses the halo radius prior without evaluating the gas profile. The external variance sum and immersed faint-star field both survive. The disabled raster reproduces the structure shader hash.

The table gives absorbed bolometric power in millions of solar luminosities with G2 on and the default potential flag. The old spiral and barred catalogue hashes reproduced before integration. The new hashes cover the OB and H II geometry, updated diffuse light and dust response. The second change moves cold sheet mass within each ring and redistributes line and continuum light among the same parents.

| Seed | 99c2994d | Integrated | Round 4 | Round 4 extrapolated optical depth |
|---|---:|---:|---:|---:|
| 628 | 24464.11 | 15464.83 | 15465.65 | 1.146 |
| 891 | 22893.59 | 16598.87 | 16599.26 | 1.498 |
| 1300 | 22690.55 | 15398.55 | 15399.92 | 1.257 |

The spiral drop is 36.8%. Summing softplus amplitudes of packed fractal dust gives IR / absorbed within 3e-9 of unity across these three seeds at both stages. Disabling camera stars changes absorption by less than 1e-8 in relative terms. This tests the catalogue energy budget. A finite raster aperture and a particular turbulent realisation need not preserve that ratio.

## Matched WebGPU views

Use spiral 628, g1b=1, g2=1, ideal space Auto, frozen noise, no deep field, HST true Hα with line weight 1, 15.77 Mpc, zero redshift. The orbit is 900 square, 15.27 pc per pixel, inclination 44.7°, azimuth 25°, PA 0°. The 900 × 600 fly view uses solarCamera, 30° vertical field, near clip .012 and in situ sky. Both sides were captured again with the same settings. Compare within this run.

Visual controls are the [round 2](ISM2.md) NGC 4535 [PHANGS-HST](https://stdatu.stsci.edu/hlsp/phangs/phangs-hst) composite with [MUSE](https://vizier.cds.unistra.fr/viz-bin/VizieR?-source=J/A+A/658/A188) Hα, the [Brunier panorama](https://www.eso.org/public/images/eso0932a/) and [Guisard Galactic centre](https://www.eso.org/public/images/eso0934a/). The filters, processing and viewing geometry differ.

| Measurement | Integrated | Round 4 |
|---|---:|---:|
| Mean extinction peaks per cut | 4.25 | 5.24 |
| Median half-prominence width, pc | 143 | 112 |
| Dust orientation coherence | .429 | .656 |
| Red maxima | 62 | 31 |
| Fitted dust scale / stellar scale | 3.66 | 3.67 |
| Inside median extinction, mag | 1.52 | 1.40 |
| Inside 90th percentile, mag | 8.49 | 8.49 |
| Inside visible maxima | 1094 | 1340 |
| Inside granularity | .421 | .420 |
| Horizontal log column power slope | −1.76 | −1.69 |

Use the round 3 cuts and luminance definitions with extinction pre-smoothed at σ = .85 px. Fit the mean horizontal power of Hann-windowed log(max(τV, .001)) from .25 to 3 cycles per degree after subtracting the row mean. Coherence uses the structure tensor of log(1 + τV) smoothed at 1.3 px, with tensor products averaged at 5 px. Divide the summed eigenvalue differences by the summed traces. Red maxima are 17 × 17 local peaks of display R−G above .18 after 1 px smoothing, excluding a 32 px border. These counts include blending and exposure effects.

An early thin-ridge trial reached .770 coherence but produced parallel stripes inside the disc. Retaining vertical dispersion for grazing rays and separating shock and feather material broke up the stripes. A trial entraining resolved clouds gave optical depth 1.50066 for 891, over the 1.5 ceiling. Resolved clouds retain their original shear response. The interarm web remains less continuous than PHANGS.

The prominent nearby knots belong to a single association, rank 282. The peripheral continuum now separates from the bright core. Blue light approximates cleared young stars. The model has no separate reflection-nebula transfer solver. Foreground extinction still comes from the gas catalogue. The brighter complex is more structured, though the smaller source remains fairly regular. Median extinction and the slope move away from the earlier reference values of 2.03 mag and −2.10.

## Structure interface

Mean display R/G/B in the external frame is 68.81/74.29/82.43. Disabling scattering gives 68.72/74.23/82.38. Removing dust gives 69.14/75.84/85.23. Dust reddens this image slightly. The disc remains cool. No global colour or stellar population changes were applied in the visual pass.

A separate scratch integration of the three stellar source changes from 1bb4c034 gave 69.23/73.92/81.17 and absorbed powers of 15087, 16360 and 15108 for 628, 891 and 1300. The spiral ruler changes from 4.716 to 5.014 kpc per unit. Recomputing solarCamera at the same physical solar radius no longer frames the nearby bright complex. This is a sensitivity check only.

## Validation and editing

Both builds passed typecheck, production build, 34 WGSL checks and all 44 desktop fields. The full unit suite passed 491 tests at integration and 492 after the visual pass with a 120 s test timeout. The camera, instrument and scene JSON matched exactly across the before/after captures.

The additional 37-control scan matches component and seed IDs and measures absolute luminosity change plus displacement weighted by common luminosity. Start at the spiral preset with gas fraction .25 and time 5 Myr. For the four dynamical controls use Antennae with mass ratio .7, pericentre 1.2, tilt 25 and time 10. Halve .001 × max(.1, |value|) twice. Flag any reduction smaller than 20% allowing 1e-6. The same seven flags remain at both revisions. Prolate is boolean. Polar ring, collisional ring and ram pressure switch models at zero. Merger mass ratio, pericentre and tilt do not converge here. These are local probes.

Production Chrome WebGPU with frozen noise and manual exposure. Follow tools/perf/ism-edits.mjs with a gas fraction edit to .32 after mass. Alternate order across six pairs and repeat with reversed launch order for twelve pairs in all. Report median first queue completion in milliseconds. Phone is a 390 × 844 viewport at DPR 3 on the host GPU. Desktop is 1920 × 1080.

| View | Revision | Preset | Mass | Gas | Knots | Bar | Arms | Seed | Merger time | Pooled |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Desktop | Integrated | 88.7 | 83.3 | 90.7 | 87.2 | 73.0 | 89.1 | 96.5 | 100.9 | 90.7 |
| Desktop | Round 4 | 92.7 | 83.5 | 90.3 | 90.0 | 69.4 | 88.3 | 100.9 | 107.9 | 91.5 |
| Phone | Integrated | 74.6 | 67.0 | 68.7 | 66.7 | 59.9 | 65.8 | 73.5 | 76.0 | 70.0 |
| Phone | Round 4 | 74.5 | 66.9 | 68.7 | 66.7 | 58.6 | 67.5 | 75.5 | 90.1 | 69.5 |

Every edit settled within 0.11 ms of first completion. The 90th percentile rose from 103.5 to 108.1 ms on desktop and 84.4 to 90.8 ms on the phone viewport. Merger time has the largest median increase. The runs measure regeneration through GPU completion on a shared machine and exclude display scanout. They do not demonstrate instantaneous editing or parity on every control.
