# ISM 13 · Views inside the disc

Control 01c0ab6d. The strongest gain is the response to edits. Clouds are softer in the fly camera, but the central stripe remains conspicuous, especially at 2.6. The elevated view still goes dark below the disc. Emission regions are measurable in a line filter and still hard to recognise at default broadband settings. The projected dust has lost branches. This is a partial result.

## Edits

Run tools/perf/ism-edits.mjs on production builds. Chrome WebGPU, identical host GPU, desktop and mobile viewport, three passes of seven changes in each. The benchmark waits for GPU completion. It excludes OS compositing. Mobile timings do not establish physical iPhone performance.

| Time in ms | Cold barred | Cold mass | Knots | Bar | Arms | Seed | Merger time | Warm max | First ≥100 ms | Max settled |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Desktop before |168.4|93.4|96.5|81.6|88.3|105.8|116.3|52.3|3/21|168.4|
| Desktop after |46.7|77.8|57.1|62.9|61.7|65.1|93.1|40.6|0/21|93.1|
| Mobile before |156.5|92.9|69.3|62.9|67.2|88.6|83.2|42.3|1/21|156.5|
| Mobile after |43.0|79.8|53.4|61.1|53.9|55.3|87.1|26.7|0/21|87.1|

The earlier 2.28 s stall did not recur. First updates did breach 100 ms. Catalogue preparation now overlaps independent work, bins nearby wind sources in spatial cells, reuses invariant calculations and submits a ready edit without waiting for another refresh. On hosts with four or more logical cores, the next same-family gallery entry is prepared after the first render. Barred benefits from that head start. Seed and mass still require generation. No reduction in budgets or change to the stellar PSF. Timing margins are small and contention varies.

## Shared medium

The lifted layer spreads material across a larger vertical range. Birth clouds and shells follow the same displaced gas. The pinhole path filters turbulent structure at the packet distance and footprint. Ionised fronts partition continuum and nebular flux separately and use the ionising photon budget and a continuum-subtracted spectral blend for the line scale. This is an approximate case B conversion. The release images motivated the geometry of illuminated boundaries and obscured cores. They do not calibrate absolute fluxes.

## Angular tests

Run `python3 plane.py references before eighth` in the evidence directory with NumPy, SciPy, Pillow and scikit-image, using the script here or in methods. The eighth candidate is the after column. Use spiral 628, default observation, fixed noise frame 7, automatic exposure, 68° vertical field, near clip 0.012, fly position (0.9822r, −0.1881r, 0.018), quaternion (−0.5424252, −0.4484119, −0.4526484, 0.54755). Above uses r 1.9 and z 0.25. Desktop Chrome 1280 × 860 supplies the metrics. WebKit iPhone 13 emulation supplies an independent visual check.

Reproject the central 60° × 40° at 10′ intervals. Use the same Gaussian σ 20′ for both sides and the same transfer per diagnostic. Camera latitude is relative to the sightline, including in the elevated view. This compares statistical fields, without aligning individual objects. The [Gaia colour map](https://www.esa.int/media/the-colour-of-the-sky-from-gaia-s-early-data-release-3) and density are EDR3, the extinction map is DR3. Assume Hammer for Gaia and equirectangular for [Brunier](https://www.eso.org/public/images/eso0932a/). Published stretches and original PSFs cannot be fully matched. Display colours are approximate.

### Extinction

Compare projected visual optical depth against Planck 353 GHz opacity, IRIS 100 μm intensity and [Gaia TGE](https://cdn.gea.esac.esa.int/Gaia/gdr3/Astrophysical_parameters/total_galactic_extinction_map/). IR brightness is temperature sensitive. TGE has saturation and missing samples, filled from nearest neighbours for statistics. Fit longitudinal log-column power at wavelengths 1.5° to 10° within 8° of the plane. Count skeleton pixels above 0.15 log excess over a σ 10 pixel background, group adjacent branch pixels and ignore diagonal length corrections. Width counts all latitude bins above half the peak geometric mean. The last four columns give that profile normalised to its peak at absolute latitudes 0°, 3°, 6° and 12°.

| sample | slope | length_deg | junctions | width_deg | tau0 | tau3 | tau6 | tau12 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| planck | -2.87 | 125.50 | 10.00 | 1.67 | 1.00 | 0.11 | 0.05 | 0.02 |
| iras | -2.71 | 82.33 | 8.00 | 1.50 | 1.00 | 0.08 | 0.03 | 0.01 |
| tge | -3.06 | 158.83 | 29.00 | 7.33 | 0.95 | 0.59 | 0.28 | 0.13 |
| before-1.2 | -3.07 | 122.33 | 10.00 | 1.83 | 0.91 | 0.11 | 0.05 | 0.01 |
| before-1.9 | -3.21 | 108.17 | 9.00 | 1.33 | 1.00 | 0.06 | 0.03 | 0.01 |
| before-2.6 | -2.84 | 99.33 | 6.00 | 1.33 | 0.99 | 0.04 | 0.02 | 0.01 |
| before-above | -3.28 | 270.17 | 43.00 | 6.50 | 0.00 | 0.15 | 0.39 | 0.21 |
| after-1.2 | -3.37 | 101.33 | 6.00 | 1.67 | 0.87 | 0.11 | 0.05 | 0.02 |
| after-1.9 | -3.19 | 101.83 | 6.00 | 1.33 | 1.00 | 0.06 | 0.03 | 0.01 |
| after-2.6 | -2.95 | 79.67 | 2.00 | 1.33 | 1.00 | 0.04 | 0.02 | 0.01 |
| after-above | -3.56 | 238.17 | 34.00 | 6.83 | 0.01 | 0.15 | 0.39 | 0.21 |

### Emission

Use the [Finkbeiner composite](https://lambda.gsfc.nasa.gov/data/foregrounds/fink_halpha/Halpha_fwhm06_1024.fits) incorporating WHAM, SHASSA and VTSS. In both diagnostic builds disable the early opacity exit, retain the packet clamp, and isolate the nebular term in the F658N raster at 900 × 600. Dust light and nebular continuum can remain. Compare relative contrast, without inferring Rayleighs. Apply asinh after scaling by the 90th percentile. Subtract a σ 12 pixel background, count 9 × 9 maxima above 0.4 within 8° of the plane and measure half height on eight rays. Report median and 90th percentile diameter and excess.

| sample | count | diameter50_deg | diameter90_deg | excess50 | excess90 |
| --- | ---: | ---: | ---: | ---: | ---: |
| composite | 30.00 | 1.50 | 1.83 | 0.72 | 1.67 |
| before-1.2 | 13.00 | 1.83 | 2.93 | 0.77 | 2.58 |
| before-1.9 | 22.00 | 1.50 | 2.48 | 0.74 | 2.59 |
| before-2.6 | 23.00 | 1.50 | 2.17 | 0.95 | 2.54 |
| before-above | 12.00 | 1.42 | 1.82 | 1.83 | 2.40 |
| after-1.2 | 16.00 | 2.00 | 3.42 | 0.80 | 3.81 |
| after-1.9 | 22.00 | 1.67 | 2.32 | 0.97 | 2.78 |
| after-2.6 | 23.00 | 1.33 | 2.17 | 1.16 | 2.56 |
| after-above | 13.00 | 1.50 | 1.83 | 1.16 | 3.03 |

### Broadband light

Gaia and ESO constrain the latitude profile. Y is mean RGB divided by the field mean. Edge colour is median local R−B excess in display codes for log brightness deficits 0.06 to 0.22 within 8° of the plane. This proxy also responds to intrinsic population colour. Gaia density is a count comparison only.

| sample | edge_R-B | Y0 | Y3 | Y6 | Y12 |
| --- | ---: | ---: | ---: | ---: | ---: |
| colour | -2.76 | 1.06 | 1.26 | 1.28 | 0.94 |
| eso | 0.15 | 1.56 | 1.63 | 1.38 | 0.79 |
| density | 0.00 | 1.01 | 1.25 | 1.22 | 0.95 |
| before-1.2 | -3.53 | 0.81 | 1.03 | 1.07 | 1.08 |
| before-1.9 | 2.26 | 0.61 | 1.38 | 1.28 | 1.01 |
| before-2.6 | 2.19 | 0.70 | 1.71 | 1.42 | 0.86 |
| before-above | 0.71 | 1.30 | 1.50 | 1.37 | 0.81 |
| after-1.2 | -3.03 | 0.80 | 1.04 | 1.06 | 1.07 |
| after-1.9 | 2.17 | 0.68 | 1.39 | 1.25 | 1.00 |
| after-2.6 | 3.56 | 0.79 | 1.71 | 1.43 | 0.84 |
| after-above | 0.70 | 1.29 | 1.49 | 1.37 | 0.81 |

## External views

Repeat the ISM12 ACS panel protocol at 800², σ 1.4 px, 14 kpc field and fixed detector frame 7. The M51 column uses the established [Hubble](https://esahubble.org/images/heic0506a/) crop. The original round 12 counts were 91 junctions and 68 pink peaks. Use fresh captures for changes. Linear widths use morphology.py with I,V,B, literal 0.2 arcsec pixels, distance 15.77 Mpc, 900², inclination 44.7° spiral or 24° barred, PA and azimuth zero. Use the central 2400² PHANGS-HST NGC 1566 cutout binned by four.

| Metric | Before | After | Reference |
|---|---:|---:|---:|
| M51 junctions / terminal paths |92 / 221|105 / 210|671 / 953|
| Terminal p90 pc |210|228|245|
| R−B excess at 0 / 52 / 105 pc |7.15 / 1.61 / −1.77|7.20 / 2.50 / −0.80|6.34 / 5.17 / 2.65|
| Pink peaks / median contrast |66 / 16.49|87 / 15.44|499 / 14.73|
| Median diameter pc / area % |122 / 0.842|122 / 1.672|122 / 13.700|
| Spiral B−I / B−V median pc |169 / 289|187 / 305|140 / 147|
| Barred B−I / B−V median pc |167 / 329|158 / 363|140 / 147|

Branching and colour peaks remain far below M51. B−V lanes widened in both models. Close clouds, Roman, the other Hubble and Webb fields, Euclid and open astrophotography were qualitative guides only. The separate reference register gives individual credits, terms and source links. The Roman originals remain in the existing Roman archive.
