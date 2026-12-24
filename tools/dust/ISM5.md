# ISM round 5

## Ruler

47bd75cc integrates df6775a7 and 1bb4c034. For barred 1300 the aged
disc has effective r-band M/L 2.704575. The bulge contributes 24% by
mass and 13.29% by light. Inverting the mixture at the preset luminosity
gives 7.405471 × 10¹⁰ solar masses. The seeded spiral halo spin prior
gives Rd = 2.945565 kpc. G2 conditions that size and the atomic gas
draw on the HI to optical diameter ratio. The hydrogen-only draw is
1.54855 × 10⁹ solar masses. The posterior atomic mass including helium
is 4.24438 × 10⁹ and the molecular mass is 1.62181 × 10⁹ solar masses.
The resulting Rd = 2.589199 kpc gives **4.707634 kpc per scene unit**
at 0.55 units per Rd.

7.448189 is the same stellar budget with G2 disabled, a single gas disc
and the angular momentum integral. 4.43428 used the previous stellar
mixture. These are conditional model predictions. No preset length
override is needed. At zero gas the potential had reverted to the legacy
integral while the camera kept the spin prior. Both now retain that prior
or a supplied measured size. Recompute the pin if stellarBudget changes.

## Matched render

Compare 47bd75cc with the visual pass. Spiral 628, G1b and G2 on,
900 square, 15.77 Mpc, z = 0, 15.27 pc per pixel, inclination 44.7°,
azimuth 25°, PA 0°, ideal space Auto, HST true Hα, weight 1,
frozen noise, deep field off. Set the survey before the camera and
use a .05 s adaptation time for the pair. The fly pair uses the
round 4 solar orientation and field at [1.72, −.008, .010] to follow
association 282. Its centre moved from [1.394, −.286] to [1.429, .048]
in the plane during integration. The standard solar view no longer
contains those two bright regions.

The first trial projected the full vertical width. The lanes fragmented
into spots. Red peaks stayed at 32. A narrower component and less dense
primary fronts gave 38. The last pass retains a broad envelope, projects
a finite cold layer with varying width and column fraction and reduces
residual log-density scatter where a coherent ridge is resolved. The
pixel term restores the compressed part of the existing filter variance.
The displaced Gaussian has unit integral relative to its parent marginal
before finite truncation and turbulence. Widths, bends, scatter and
front densities are modelling choices. The revised secondary allocation
and Strömgren radii keep the same total photon supply. Compact H II
packets now have at least 0.55 px Gaussian filtering. The subpixel
test evaluates the untruncated Gaussian, excluding the raster taper.

| Measurement | Integrated | Visual pass |
|---|---:|---:|
| A_V p10 / median / p90 / p99, mag | .113 / .343 / 3.327 / 13.009 | .129 / .450 / 3.308 / 11.689 |
| p99 absolute horizontal A_V step, mag | 7.82 | 3.39 |
| A_V peak width p10 / median / p90, pc | 44 / 58 / 112 | 48 / 72 / 158 |
| B−I excess peak width p10 / median / p90, pc | 112 / 226 / 618 | 100 / 208 / 537 |
| Median B−I peak prominence, mag | .143 | .156 |
| Red display maxima | 32 | 40 |
| Mean display RGB | 56.36 / 52.49 / 44.23 | 56.48 / 52.20 / 43.74 |

Use projected elliptical radii 1.2–4.2 kpc with axis ratio .711.
Use 1.086 τV and smooth at .85 px only for peak finding. Take
2.5 log10(I/B) of the linear scene bands smoothed at 30 and 300 pc
and difference the colours. Use [round 2](ISM2.md) radial sampling
and peak cuts and [round 4](ISM4.md) red maxima. The archived
[PHANGS-HST](https://www.stsci.edu/hst/phase2-public/15654.pdf#page=162)
NGC 4535 comparison uses F438W/F555W/F814W plus MUSE line overlay.
The ACS analogue uses F435W/F606W/F814W. The observed 120 pc median
colour width remains narrower. The reference has more continuous
arm dust and stronger colour separation. Stellar colour gradients and
foreground light affect this proxy. It cannot give an independent
optical depth distribution without a geometry and intrinsic SED.

## Colour and grain

With scattering off the final mean is 56.68 / 52.43 / 43.98. With
dust off it is 55.51 / 53.10 / 46.74. Dust reddens the disc. This
capture did not reproduce the earlier blue cast even at integration.
The old sheet has a different display level. No white balance change.

Measure median absolute display luminance residual from a one-pixel
Gaussian divided by local smoothed luminance in the same annulus.
At the metered 1200 s visit this was 5.67% at integration, 5.61% with
stack count 100, .83% in a diagnostic build omitting the unresolved
stellar fluctuation term and .70% with both interventions. The
dominant grain comes from modelled SBF. Its amplitude is uncertain.
The ISM pass alone gives 5.54%. A separate scratch combination with
the stellar sources from 4307bb28 gives 2.26%, 41 red peaks and
4.737964 kpc per unit for spiral. That calibration remains on structure.

## Replay and editing

Use the twelve frozen indices and procedure in phase0/stellar.py.
All twelve G1b/G2-off optics arrays matched byte for byte. The matched
background can still change with the active arm. Median enabled arm
and interarm g−r went from .673 / .683 to .671 / .669 versus .612 /
.674 observed. Median r contrast went from 2.058 to 2.061 versus
1.845. The large-scale colour and contrast differences persist.

Both revisions passed typecheck, production build, 34 shader checks,
all 44 desktop fields and all 57 unit files (495 then 496 tests).
The eight Phase 0 Python tests passed. The additional Chrome dust
density test passed. The S5 display test failed on both revisions.
Band means were 17.85 and 16.56 against 84.7 ± 6. A final G2-off
probe gave 31.15. The directional check passed. Keep the historical
brightness target pending independent recalibration.

Repeat the round 4 subdivision scan using frame, component, archetype
and seed. Both revisions flag prolate, polar and collisional rings,
ram pressure, merger mass ratio, pericentre and tilt. No new flags.
Run perf/ism-edits.mjs plus gas fraction .32 after mass, twice for
six alternating pairs per viewport. These are host queue times under
contention. Phone denotes a viewport at DPR 3 on the same host.

| First completion, ms | Median before | Median after | p90 before | p90 after |
|---|---:|---:|---:|---:|
| Desktop | 100.9 | 100.8 | 136.3 | 131.1 |
| Phone | 75.2 | 76.2 | 100.4 | 99.3 |

Settlement followed within .11 ms. Desktop seed median rose from
103.7 to 112.9 ms. The results do not establish instantaneous editing
or parity on every control. No sampling or quality tier was reduced.
