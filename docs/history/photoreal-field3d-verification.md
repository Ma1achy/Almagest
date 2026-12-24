# Light-cone verification at b72e403

Each triple gives red RMS in 8-bit codes, strictly red-dominant pixels (%) and all-black pixels (%). A two-band tile counts R > G. Lower black fractions mean more sky is visible.

## Survey-depth replay

| Sample | Survey | Round 4 | Projected cone |
|---|---:|---:|---:|
| XDF centre | 9.89 / 30.3 / 29.6 | 10.34 / 31.9 / 26.7 | 10.14 / 31.5 / 27.1 |
| JADES centre | 5.35 / 18.8 / 36.6 | 5.26 / 20.8 / 32.4 | 5.42 / 20.8 / 32.1 |
| ACS RGB | 19.15 / 27.6 / 21.1 | 18.94 / 28.1 / 20.7 | 18.99 / 28.1 / 20.8 |
| NIRCam | 18.86 / 21.6 / 23.5 | 16.95 / 21.0 / 24.8 | 17.02 / 21.0 / 25.0 |
| CANDELS RG | 30.61 / 33.1 / 32.0 | 28.61 / 34.4 / 29.1 | 28.68 / 34.3 / 29.1 |
| All 14, equal field weights | 23.16 / 27.9 / 25.7 | 21.82 / 28.3 / 24.9 | 21.89 / 28.3 / 25.0 |

Ran field-render.ts on the five survey filter sets and field-compare.py on the original segmented arrays. Centre rows use 900² at 30 mas. For field-population.py, replayed the saved round-four reference.csv in its existing stratified order using all 600 tile records, 300 fit and 300 held out. Reused measured depths, biases and power spectra, without re-extracting the mosaics. Synthesized new model tiles from the projected sky. These comparisons add survey noise outside the renderer and use the shared asinh stretch. The preview correction cannot affect them.

## First view

The desktop measurements below use each preset’s own passbands, noise, exposure and tone curve. For each 800 × 536 frame, apply field_sky.blank_sky to the signed calibrated RGB readback (detector frame 12) and score the corresponding displayed screenshot bytes. The veto excludes bright galaxy structure, but faint host light and source wings remain. Sky area, sampling (~190 mas/pixel), signal and presentation differ from the deep stacks. In particular, no Euclid product appears in the 14-field fit. The real XDF row is a reference for scale, not a target for instrument-specific stretches.

| Preview | 1f5e3eb | b72e403 | Corrected |
|---|---:|---:|---:|
| Ideal Auto | 10.52 / 26.8 / 55.2 | 1.97 / 0.7 / 98.5 | 9.82 / 24.4 / 26.5 |
| Hubble ACS BVI | 8.80 / 7.4 / 71.2 | 9.16 / 7.6 / 70.8 | 9.20 / 7.6 / 70.8 |
| JWST NIRCam | 11.76 / 13.4 / 64.2 | 12.70 / 14.1 / 63.2 | 12.73 / 14.2 / 63.4 |
| Euclid ERO | 7.57 / 2.1 / 67.7 | 8.14 / 2.2 / 66.7 | 8.11 / 2.2 / 66.6 |

Ideal Auto uses 2.4 m and 1,200 s. Previously, multiplying the residual by the square of a signal weight sent genuine fluctuations to zero in empty sky. The correction retains signed detector noise with a common RGB display gain of 0.38 fitted to red RMS near the default sampling. The black point is 0.28 sky σ, the rounded mean of round-four model offsets divided by their respective smoothed standard deviations (2.419/10.892, 1.605/3.901, 1.135/6.470). The gain scales down at finer pixel pitches. The bright end returns to the original detector signal. No sources or samples are dropped. The different Ideal filters and colour transform still affect dominance. Other presets bypass this branch.

## Field counts

Values are predicted / measured linear / visible. The field.spec.ts regression integrates the catalogue through a finite aperture at the best band’s 5σ limit, then counts maxima in the deep-field on-minus-off scene. Visible means at least eight luminance codes above the local ring. Projected clustering, lensing, blending and aperture overlap affect the comparison. Counts are peaks in one pointing, not individual confirmed galaxies. Chrome used Metal WebGPU at 800 × 536 and the Playwright iPhone 13 viewport (390 × 664, DPR 3).

| Preset | Desktop before | Desktop corrected | Phone before | Phone corrected |
|---|---:|---:|---:|---:|
| Ideal Auto | 596.6 / 799 / 721 | 596.6 / 799 / 610 | 702.6 / 939 / 569 | 702.6 / 939 / 481 |
| Hubble ACS BVI | 761.7 / 1038 / 973 | 761.7 / 1038 / 960 | 884.0 / 1168 / 1051 | 884.0 / 1168 / 1050 |
| JWST NIRCam | 1808.7 / 2247 / 1968 | 1808.7 / 2247 / 1963 | 2042.4 / 2391 / 1898 | 2042.4 / 2391 / 1907 |
| Euclid ERO | 613.9 / 822 / 764 | 613.9 / 822 / 756 | 1002.3 / 1254 / 1105 | 1002.3 / 1254 / 1103 |

## Common stretch on the preset exposures

For a separate check, subtract each frame’s all-pixel band medians and apply the original 1 px Gaussian and round-four asinh stretch to calibrated flux expressed per 30 mas square by pixel area. This preserves surface brightness. Sampling and noise still belong to the preset. No survey-depth noise is added or XDF-specific bias fitted to these exposures. The calibrated desktop arrays matched byte for byte across the preview correction for all four presets.

| Preset | 1f5e3eb | b72e403 and corrected |
|---|---:|---:|
| Ideal Auto | 9.11 / 20.3 / 71.4 | 7.87 / 9.6 / 73.7 |
| Hubble ACS BVI | 9.17 / 10.7 / 68.5 | 9.90 / 9.5 / 71.1 |
| JWST NIRCam | 8.59 / 6.0 / 74.7 | 10.25 / 6.1 / 77.0 |
| Euclid ERO | 12.17 / 10.5 / 73.3 | 12.91 / 9.4 / 75.8 |

The bright spiral shifts the all-pixel medians above the blank-sky level. This explains why the common stretch clips more background here than in the isolated XDF experiment. The preview uses its own display curve and an independent noise realization. Small changes between captures in unaffected presets reflect that sampling.
