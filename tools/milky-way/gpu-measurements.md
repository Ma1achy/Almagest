# Milky Way GPU measurements

The rows below include every failure in either run and all twelve extinction medians. Errors are signed relative to the same lock in both runs. Log scatter (dex), dark fraction and counts per square degree use absolute differences. The other errors are percentages. The values and tolerances in the spec are unchanged.

## What the measurements cover

* **Extinction.** The old volume march stopped at a band-dependent optical depth even for the column tap. That clipped the bright end of the column distribution, decreased log scatter and broadened the half-maximum contour, particularly near the Galactic centre. The column tap now continues in both the tile raster and the volume. The harness uses the same central 20° strip, |offset| < 5° core, 240 × 160 tangent-plane centres and upper medians as [sky.py](sky.py). The input to the statistics is 1.086 times the total V-band optical depth. Sampling every fifth pixel of a finer render keeps the same centres while reducing the two-pixel march footprint from 31.3 to 6.26 arcminutes at the centre. Bilinear reconstruction still differs from the GNILC beam. The ±20° widths measure the **edge** of the plane at the frame boundary, so one row changes the result by about 0.23°.
* **Local material.** The analytic gas model passes the polar pencil-beam checks. Sparse packet centroids displaced past the cavity wall leave holes in the interpolated volume. The march now reconstructs the four continuous diffuse phases locally, blending back to packet densities over one to two in-plane Bubble radii. Resolved complexes still contribute their own columns. The nearby Sco-Cen envelope supplies much of the +20° column. Its peak is specified as a median, whereas the turbulence cascade has unit mean. The cloud modulation estimates the variance between the cloud and pixel footprints before applying the log residual.
* **Line emission.** The difference of F658N and F625W includes the slope of the stellar continuum. The new observed line tap transports the nebular blend alone with F658N extinction. The unattenuated line tap remains available for ISM. The original packets confined diffuse emission to an 85 pc dispersion near each ionizing source. The Milky Way now uses the gas model's diffuse photon fraction and matches the midplane density and integral of its 1 kpc exponential with Gaussian packets. This approximation does not specify the actual locations and luminosities of the nearby ionizing associations in the Finkbeiner sky.
* **Stellar light.** Gaia G and BP/RP still measure the integrated scene in the three registered passbands. The model includes unresolved light. Gaia flux maps sum catalogue detections. The simulated bar, arm tangencies and foreground clouds differ from the observed ones, so changes to the central denominator also propagate to all relative brightnesses.
* **Star counts.** The 1° × 1.5° field with 384 × 256 pixels had 378 × 250 eligible centres. Strict maxima cannot be adjacent, giving an upper bound of 189 × 125 / 1.5 = 15,750 per deg² across **all** bins. The G = 16–18 lower bounds at +5° and −5° alone are 32,959 and 67,623. The revised measurement uses a 0.2° radius cone with a margin for background subtraction. The scene's [importance-sampled stars](../../src/makers/galaxy/scene/stellar-luminosity.ts) are luminosity tracers. Low-mass stars represented by diffuse light cannot be recovered by peak detection. Four faint-bin locks are Gaia counts while the other bins still use legacy peak statistics, as documented in [locks.md](locks.md).

## Remaining discrepancies

An independent CPU integration of the smooth gas phases on a one-degree sampling of the central strip gave median diffuse extinction of 6.86, 6.94 and 5.50 mag at longitudes 90°, 180° and 270°. The outer HI peak had also become a dust peak. The MW model now caps the outer dust column using the combined 6.6 kpc scale length in [Zhang et al. 2026, §4.3](https://arxiv.org/pdf/2601.02724), normalized at the solar circle and limited by available metals. The corresponding estimates are 5.34, 3.92 and 3.70 mag before clumps. The anticentre remains high even in this independent calculation.

The measured polar density peaks from [Edenhofer et al. 2024](https://doi.org/10.5281/zenodo.10658339) now mark the middle of the transition. A fixed physical thickness replaces a fractional width that depended on direction. Both GPU polar columns pass. At +20° the median passes but the covering fraction above one magnitude is still low. At −20° there is too much foreground extinction. The inner disc profile remains too sharply peaked with too much log scatter. The old clipped profile concealed some of this excess.

The narrow cone contains no detected G = 16–18 sources for any of the four Gaia count locks. The H-alpha model has 148 diffuse packets in the default CPU catalogue, the nearest roughly 1.65 kpc from the Sun. Their extended kernels leave the outer-disc and polar fields particularly faint. A line-only measurement exposes failures that a continuum contribution masked. Neither a catalogue selection function nor the actual local ionizing-source distribution is represented.

## Per-check results

| Galactic (l, b) | Quantity | Lock | Before | Error | After | Error | Result |
|---|---|---:|---:|---:|---:|---:|---|
| 0,0 | bOverR | 0.2361 | 0.1723 | -27.01% | 0.1789 | -24.21% | Fail |
| 0,0 | fwhmDeg | 1.043 | 5.99 | +474.3% | 0.782 | -25.02% | Fail |
| 0,0 | logAvStd | 0.4057 | 0.186 | -0.2197 | 0.4448 | +0.03905 | Pass |
| 0,0 | medianAv | 5.056 | 6.096 | +20.56% | 5.804 | +14.79% | Pass |
| 0,0 | counts2 | 15756 | 0 | -15760 | 0 | -15760 | Fail |
| 30,0 | sb | 0.4319 | 1.509 | +249.3% | 1.683 | +289.6% | Fail |
| 30,0 | fwhmDeg | 4.429 | 4.95 | +11.76% | 1.303 | -70.57% | Fail |
| 30,0 | logAvStd | 0.3948 | 0.2682 | -0.1266 | 0.4832 | +0.08839 | Fail |
| 30,0 | medianAv | 4.452 | 5.33 | +19.72% | 4.598 | +3.273% | Pass |
| 30,0 | halpha | 0.2923 | 0.8894 | +204.3% | 0.4296 | +46.97% | Pass |
| 90,0 | sb | 0.4093 | 0.2891 | -29.37% | 0.2515 | -38.55% | Fail |
| 90,0 | fwhmDeg | 7.806 | 7.029 | -9.956% | 5.47 | -29.93% | Fail |
| 90,0 | logAvStd | 0.2815 | 0.1971 | -0.08443 | 0.2334 | -0.04806 | Pass |
| 90,0 | medianAv | 6.032 | 8.729 | +44.71% | 6.589 | +9.237% | Pass |
| 90,0 | halpha | 1.433 | 0.0921 | -93.57% | 0.002345 | -99.84% | Fail |
| 180,0 | sb | 0.2446 | 0.1688 | -30.97% | 0.1559 | -36.26% | Fail |
| 180,0 | medianAv | 2.963 | 6.998 | +136.2% | 4.157 | +40.3% | Fail |
| 180,0 | halpha | 0.3029 | 0.03962 | -86.92% | 0.001115 | -99.63% | Fail |
| 270,0 | fwhmDeg | 5.469 | 7.029 | +28.53% | 4.689 | -14.25% | Pass |
| 270,0 | medianAv | 4.631 | 7.871 | +69.96% | 5.761 | +24.41% | Pass |
| 270,0 | halpha | 2.08 | 0.09057 | -95.65% | 0.004017 | -99.81% | Fail |
| 330,0 | sb | 0.6484 | 0.9779 | +50.82% | 0.6334 | -2.306% | Pass |
| 330,0 | bOverR | 0.3191 | 0.2764 | -13.39% | 0.2612 | -18.16% | Fail |
| 330,0 | fwhmDeg | 0.782 | 4.949 | +532.9% | 1.043 | +33.33% | Fail |
| 330,0 | logAvStd | 0.2698 | 0.2436 | -0.02618 | 0.4347 | +0.1649 | Fail |
| 330,0 | medianAv | 5.043 | 5.466 | +8.382% | 5.419 | +7.46% | Pass |
| 330,0 | halpha | 0.8574 | 0.5405 | -36.96% | 0.2044 | -76.17% | Fail |
| 330,0 | counts2 | 16894 | 0.6667 | -16890 | 0 | -16890 | Fail |
| 0,5 | sb | 1.061 | 1.259 | +18.71% | 1.576 | +48.51% | Fail |
| 0,5 | fwhmDeg | 1.035 | 5.941 | +474% | 0.7756 | -25.06% | Fail |
| 0,5 | logAvStd | 0.4053 | 0.3143 | -0.09095 | 0.468 | +0.06265 | Fail |
| 0,5 | medianAv | 2.981 | 2.946 | -1.158% | 2.234 | -25.06% | Fail |
| 0,5 | halpha | 0.7618 | 0.9846 | +29.24% | 1.242 | +63.1% | Fail |
| 0,5 | counts2 | 65938 | 0.6667 | -65940 | 0 | -65940 | Fail |
| 0,-5 | fwhmDeg | 1.294 | 6.206 | +379.6% | 0.7762 | -40.01% | Fail |
| 0,-5 | logAvStd | 0.3492 | 0.3566 | +0.007391 | 0.5443 | +0.1951 | Fail |
| 0,-5 | darkFraction | 0.7112 | 0.9116 | +0.2004 | 0.8225 | +0.1113 | Fail |
| 0,-5 | medianAv | 3.026 | 2.977 | -1.616% | 2.55 | -15.72% | Pass |
| 0,-5 | counts2 | 135266 | 24 | -135200 | 0 | -135300 | Fail |
| 0,20 | sb | 0.1351 | 0.3444 | +154.9% | 0.2357 | +74.48% | Fail |
| 0,20 | bOverR | 0.4246 | 0.389 | -8.385% | 0.3708 | -12.67% | Fail |
| 0,20 | fwhmDeg | 0.4624 | 2.813 | +508.4% | 0.2309 | -50.08% | Fail |
| 0,20 | darkFraction | 0.7463 | 0.582 | -0.1643 | 0.638 | -0.1083 | Fail |
| 0,20 | medianAv | 1.406 | 1.057 | -24.82% | 1.171 | -16.75% | Pass |
| 0,20 | halpha | 0.7035 | 0.1195 | -83.02% | 0.04348 | -93.82% | Fail |
| 0,-20 | sb | 0.2292 | 0.6164 | +169% | 0.4747 | +107.1% | Fail |
| 0,-20 | fwhmDeg | 0.4624 | 3.052 | +560% | 0.4624 | -0.006397% | Pass |
| 0,-20 | medianAv | 0.2623 | 0.3323 | +26.7% | 0.3584 | +36.65% | Fail |
| 0,-20 | halpha | 0.07477 | 0.1489 | +99.17% | 0.1253 | +67.53% | Fail |
| 0,90 | sb | 0.04939 | 0.07718 | +56.27% | 0.05902 | +19.5% | Pass |
| 0,90 | bOverR | 0.6602 | 0.5568 | -15.67% | 0.553 | -16.23% | Fail |
| 0,90 | medianAv | 0.04027 | 0.008232 | -79.56% | 0.03141 | -21.99% | Pass |
| 0,90 | halpha | 0.01466 | 0.01403 | -4.277% | 0.0009174 | -93.74% | Fail |
| 0,-90 | medianAv | 0.03936 | 0.02817 | -28.42% | 0.03964 | +0.7198% | Pass |
| 0,-90 | halpha | 0.01543 | 0.01549 | +0.4038% | 0.00002664 | -99.83% | Fail |
