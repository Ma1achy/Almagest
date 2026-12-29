# Field population replay at 4c2a2941

The expert survey harness requests `enableDeepField: j.part === 'deep field'`. That switches off the Galactic foreground too. A rerun with that setting still omits the catalogue. For this comparison, enable the field on **both** sides. Keep the isolated switch available for subtraction and laboratory tests.

## Matched survey fields

34 of the 40 S01–S05 IDs were present in the 112-job comparison capture (426d44199c). Use its raw reference arrays, coordinates and job parameters. Rerender both versions with the experimental flags on, the default 0.35 density, frozen detector noise and the job's literal grid, filter exposures and distance. Supply `setCamera({galacticLatitudeDeg: b})` along with the job's inclination and position angle. The old shader ignores latitude. For ICRS positions in degrees, use the spherical dot product with the Galactic pole (192.85948°, 27.12825°) and take the arcsine.

Apply the comparison harness's match to [reference, before, after] together, with no injected background. Median matched r FWHM and reference high-pass MAD were 1.203″ and 0.00217 nMgy/pixel for Legacy, 1.376″ and 0.00507 for PS1. Use the same stretch (PS1 limits from reference), Lanczos to 256², JPEG quality 93 at the sheet row offset of 26, then inset 8 px. Count maxima per outskirts.py on the decoded luminance (9² window, σ1.5 minus σ6 >25, radius >94, both absolute coordinates <115). These include host structure. For linear margins outside 0.46 image widths, subtract a σ2 Gaussian from the RGB mean. Report the horizontal lag-one product divided by mean square and the percentage beyond ±5 robust σ. Each table cell gives **before / after / telescope**. These are in-sample checks, with substantial sampling error for PS1.

| Survey | Median peaks | Mean peaks | Empty fields | Median lag | Median tail (%) |
| --- | --- | --- | --- | --- | --- |
| Legacy, 29 | 1 / 3 / 3 | 0.69 / 2.90 / 3.00 | 13 / 5 / 2 | .458 / .615 / .624 | 0 / .379 / .395 |
| PS1, 5 | 1 / 8 / 5 | 1.0 / 8.4 / 6.2 | 2 / 0 / 0 | .349 / .873 / .828 | 0 / .371 / .275 |

For Legacy below |b|=45° the median peak counts were 0.5 / 4 / 4 (10 fields), above it 1 / 1 / 2 (19). PS1 has just one lower-latitude field, with 1 / 11 / 13. The other four gave 0.5 / 6.5 / 5. Replaying outskirts.py on the historic grids reproduced 28/40 empty renders. Legacy had 24/35 empty against 2/35 and PS1 had 4/5 against 0/5. Their median peak counts were 0 vs 3 and 0 vs 5 respectively. These grids mix historic versions and differ from the enabled-sky baseline.

### What produces the correlation?

Clipping linear high-pass residuals to ±2σ before the lag statistic gives .455 / .457 / .459 for Legacy and .345 / .364 / .387 for PS1. Much of the apparent deficit therefore comes from bright structure. Before matching, pooling the separately high-passed bands after clipping at three median absolute residuals gives .294 / .277 / .224 and .181 / .179 / .124. Residual covariance is still too high. Clipping retains some confusion. The smaller registration footprint only reweights noise close to native pitch. The full overlap still integrates source profiles, wings and blends before the detector. Other survey modes and the Ideal Auto toe are unchanged.

## Galactic foreground

Use [Gaia DR3](https://gea.esac.esa.int/archive/) phot_g_mean_mag < 21, cones of radius 0.5° about (287.44, −63.86) and (202.47, 47.195) and each survey job position. Counts per deg² in G bins ending at 14, 16, 18, 19, 20 and 21 follow. These are catalogue entries without a star classifier or completeness correction. The two endpoints set the inverse CDF. The intermediate curve approximates the survey sightlines. A missing latitude defaults to 55°. Beyond the measured range the latitude law saturates and the faint counts are extrapolated. Stellar colours approximate G by an anchor at 0.64 μm.

| Sightline | <14 | 14–16 | 16–18 | 18–19 | 19–20 | 20–21 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| NGC 6744, −26.1° | 409 | 1309 | 4195 | 3946 | 5795 | 8252 |
| M51, +68.6° | 81 | 200 | 438 | 382 | 593 | 1273 |
| 34-field Gaia median | 122 | 309 | 695 | 605 | 940 | 1484 |
| Model median | 133 | 318 | 708 | 603 | 911 | 1431 |

On 800 × 640 press frames at those latitudes, count outer elliptical-radius >0.9 maxima with σ1 minus σ6 >70 levels. Euclid yielded 100 / 118 / 152 and ACS 95 / 98 / 4. This includes galaxies, diffraction and arm knots. The release images differ in framing, host, sampling and stretch. These mixed peaks cannot validate individual star counts.

### Integrated field regression

The default 720 × 450 ACS F606W on-minus-off check at 1.15 zoom passes its peak and pair-correlation bounds but measures .239 nMgy per expected HDF source against the old upper limit of .12. That sum includes bright foreground stars and the new bright galaxy population. One 11 × 11 aperture at (493,195) contains 46 of 144 nMgy. Changing only latitude from 55° to 69° reduces that aperture to 22 nMgy. The original flux assertion remains in place. An extragalactic flux test would need a common magnitude selection and a foreground mask.

Resolution. Milky Way stars now have their own switch (`enableForegroundStars`, default on, in permalinks and the Scene node), so the deep-field toggle subtracts galaxies only. With stars off the frame still gave .151. Of its 91.3 nMgy, 53 came from the bright extension and 22.7 from one V≈19 galaxy at (690,75); `local_group` contributed 0.5. The bright extension is not too high. Against [Metcalfe et al. 2001](https://arxiv.org/abs/astro-ph/0010153), Table 9 (WHT r, per deg² per mag), 21–22 / 22–23 / 23–24 give 5100 / 12750 / 32700, against 4910 / 13660 / 37130 for the model in F606W. Brighter than 21 the model falls below the R slope of ≈0.37 given there. The model mean is .074 nMgy per census source (.030 in 23.5–28.5), and a random 1.65 arcmin² frame exceeds .12 about 5% of the time, mostly through one V<21 galaxy. The HDF fields were chosen to avoid such galaxies. The test therefore normalised a census of 23.5–28.5 by flux from every magnitude. It now assigns pixels above the web floor to maxima by steepest ascent and drops segments brighter than 23.5, and the .015–.12 bounds are unchanged. This frame measures .061.

PS1 split. The five PS1 fields were rerendered at the merged head with stars on and then off (same harness, outskirts.py peaks). Reference / on / off: PS1_4089 5/5/2, PS1_324171 2/5/3, PS1_307536 5/8/7, PS1_417347 6/13/8, PS1_61736 13/11/3, giving totals 31/42/23. Stars add 19 peaks. Against the per-field Gaia DR3 cones in gaia.csv, the model/Gaia count ratios for these five fields span 0.93–1.34 for G<20 and 1.09–1.86 at 20–21, where Gaia completeness falls. The excess of 11 (about 2σ for n=5) is concentrated in PS1_417347 and PS1_324171. In both, stars-off already meets or exceeds the reference (8 vs 6, 3 vs 2), so the excess is not a star problem. No PS1-specific mechanism was found and nothing was changed for PS1. Legacy margins were not re-measured after the merge.

## Deep and diffuse light

Run field-render.ts for XDF and JADES, then field-compare.py against the segmented mosaics. Use the resulting CSV detections brighter than 26.5 with finite values for magnitude, green minus red, fitted radius and apparent axis ratio. Standardise by the survey standard deviations. The energy statistic (twice mean cross-sample Euclidean distance less both within-sample mean distances, diagonals included) fell from .096 to .082 on XDF and .092 to .045 on JADES. XDF median radius stayed .247″ against .320″. JADES moved from .247″ to .281″ against .247″. Counts after were 174 versus 201 and 157 versus 109. The population still differs from the mosaics.

In the 900² centre panels smooth RGB by σ1. For 11² maxima above 50 mean codes, use 29² patches with at least 55 pixels between max(42, 35% of peak) and 210. Divide each RGB vector by its mean. Median norm of the three within-patch channel standard deviations rose from .143 to .172 (XDF .182) and .119 to .136 (JADES .158). Neighbouring objects and noise contribute. The knots share the galaxy's band flux with wavelength-dependent weights.

Ideal scene tap, 800 × 640, seed 628, sky off, zoom .75 / 1 / 1.5, gains 1 / 8 / 64. Lower-right quadrants show no obvious disc boundaries. RGB-mean arrays were identical across versions. This does not rule out support truncation in the separate display raster path. No raster thresholds changed.

## Verification

Build and typecheck passed. All 34 WGSL files validated. The unit suite passed 528 of 530 cases with two case timeouts and worker reporting timeouts under concurrent load. Both timed-out cases passed in isolation. All eight GPU comparison scenes passed.

The 32-case browser run passed 28 initially. The S5 dust check passed on the corrected wide-angle background. The three remaining failures were the ACS integrated flux above, the five-minute desktop v4 gallery timeout (also on retry), and mobile WebKit Herschel PACS/SPIRE. For the latter the test predicts 0.0 sources to one decimal place, finds three pre-optics maxima in large apertures and no visible contrast above eight codes. The isolated baseline and final checks gave 0/0 and 3/0 linear/visible respectively. The test includes the sky pedestal across the aperture. The origins of those three maxima were not isolated.
