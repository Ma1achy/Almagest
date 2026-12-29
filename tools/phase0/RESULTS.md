# Phase 0 · development results

**Release blocked.** The single-pointing reconstruction meets the numerical limits. Population-wide equivalence remains unproven. The independent space-field control shows substantial position-dependent completeness, and every full-quality performance path misses budget.

## DECam calibration

[Visit data and measurements](results/gates.json) · [Methods, reference credits and replay](README.md)

|Largest absolute error|Measured|Limit|
|---|---:|---:|
|Encircled energy|0.83 percentage points|2 pp|
|CALSPEC colour, all grz pairs|0.0127 mag|0.02 mag|
|Integrated bright flux|0.567%|1%|
|Point-source completeness|0.0391|0.05|
|Adjacent correlation|0.0021|0.03|
|Fraction beyond 5σ|0.0000|0.002|
|Power, worst radial bin|2.65%|10%|

The native and viewer tests use a common set of exposures. A four-column registration correction in one cropped g visit uses the native coadd. The sky sample has only a few extreme pixels. The PSF is from visit models and the comparison is against the survey model. The colour test compares integrations of observed standard spectra, without a standard-star image through the entire detector. These tests establish local consistency. They do not establish independent survey accuracy.

![DECam visits, coadd, reconstruction, residuals and injected PSF](results/exposures.jpg)

Measured count rates replace generic fractional bandwidth and QE for DECam grz. Predicted single-visit RMS divided by survey SIG1 has medians 1.031, 1.040 and 0.996. A change in electrons per nMgy changes the shot variance and well headroom. The same conversion cancels for unsaturated calibrated mean flux.

## Independent space fields

The 128² pilot had completeness differences of 0.174 HST and 0.212 JWST. Extending the grid to the full 512² quadrants gave 0.030 and 0.434 for point sources and 0.036 and 0.462 for extended sources. Fitting an additional flat local background reduced the JWST point-source gap to 0.181. Masked sky-power differences were 6.8% and 3.7%. A similar background power spectrum is insufficient for equal recovery. This is a real-vs-real null with crowding and spatial variations, without a claim of telescope simulation accuracy.

## Full-resolution replay

[Before](results/before-perf.json) · [Calibrated build](results/perf.json). Apple M3 Pro, Chrome 158 WebGPU, valid timestamps, one repeat per cell, 60 settle and 240 measurement ticks. Desktop 1920×1080 DPR 1. Mobile 390×844 canvas DPR 3 using desktop content and the existing 4× projection. Heavy concurrent activity, no exclusive GPU lock. Timings support a feasibility warning only. A mobile device was not measured.

|Path|CPU p95 ms|GPU p95 ms|Presented p95 ms|Projected mobile cost ms|
|---|---:|---:|---:|---:|
|Orbit|2.01|104.49|83.4|110.39|
|Fly|51.23|430.92|266.6|726.93|
|Deep zoom|24.30|801.76|516.61|1216.42|
|Merger|3.50|346.90|251.66|84.68|
|Deep field|7.90|40.72|16.8|382.83|
|Survey|4.00|791.29|750.0|630.40|

All six desktop paths exceed 16.7 ms. All six projected mobile paths exceed 33.3 ms. No quality setting was reduced.

## Paired gallery

Correct classifications out of 224 with six unchanged PS1 control pairs. The original restricted score includes bright colours. The structure panel excludes them. [All scores and medians](results/scores.json) include a Legacy-only comparison.

|Features|Off before|Off after|On before|On after|
|---|---:|---:|---:|---:|
|All|213/224 (95.1%)|195/224 (87.1%)|214/224 (95.5%)|204/224 (91.1%)|
|Camera|198/224 (88.4%)|112/224 (50.0%)|194/224 (86.6%)|116/224 (51.8%)|
|Structure|178/224 (79.5%)|159/224 (71.0%)|169/224 (75.4%)|164/224 (73.2%)|
|Display|174/224 (77.7%)|184/224 (82.1%)|180/224 (80.4%)|187/224 (83.5%)|
|Counts|132/224 (58.9%)|118/224 (52.7%)|140/224 (62.5%)|120/224 (53.6%)|
|Restricted|195/224 (87.1%)|182/224 (81.2%)|181/224 (80.8%)|174/224 (77.7%)|

|Median|After real|After off|After on|
|---|---:|---:|---:|
|camera/noise.lag1|0.79092|0.76584|0.76212|
|camera/noise.tail_5sigma|0.00886|0.00596|0.00599|
|display.R-B_SB3_p10|0.00650|-0.31623|-0.23161|
|display.chroma_SB2_p90|0.25286|0.38988|0.49374|

The gallery median lag differences are −0.0251 and −0.0288. Both point estimates meet 0.03. The tails remain low by 0.00289 and 0.00287 against a 0.002 limit. On Legacy alone the deficits are 0.00226 and 0.00188. Neither lag nor tail is established equivalent across sky bricks. See the [95% block intervals](results/controls.json).

Before adding viewer resampling, the masked real-vs-real sky control classified 173/212 correctly. With the additional transfer it classified 122/212. Horizontal lag remains 0.153 versus 0.101 in those unmixed real corners. The low and middle power bins still differ by over 10%. Keep this as development evidence because the control motivated that change. The [first scores](results/first-scores.json), [control](results/first-controls.json) and [pairs](results/first-pairs.json.gz) preserve that comparison.

## Interpretation

The [linear diagnostic](results/controls.json) uses the brightest 1% by mean band flux. In those pixels the 10th percentile of (z−g)/(z+r+g) has a field median of 0.371 for the telescope, 0.133 off and 0.189 on, before the synthetic detector and display. The blue excess is already present in the optical output. The two standards and AB checks do not support a global gain correction. Separate young populations, nebular spectra, transport, redshift and selection effects before changing their colours.

In the 90th–99th brightness percentiles, the 90th percentile of linear channel range divided by total flux has medians 0.419, 0.415 and 0.376. That ordering changes under the survey gains, sky treatment and nonlinear stretch. Display saturation remains an open discrepancy. A common saturation or white-balance adjustment would conceal it.

![First six catalogue entries, with source and background separated](results/fields.jpg)
