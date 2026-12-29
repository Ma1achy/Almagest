# Phase 0 observation replay

[Measurements and limits](RESULTS.md) · [Calibration](results/gates.json) · [Gallery](results/fields.jpg) · [DECam reconstruction](results/exposures.jpg)

The contract for a future renderer is a source-only, post-optics linear cube in signed nMgy per output pixel. Supply three contiguous little-endian float32 planes, z/r/g for Legacy, with the angular scale, dimensions, seed, exposure, stack and seeing in the frozen job. Only capture.mjs needs the current engine. The paired intervention runs offline. The interactive renderer receives the measured DECam count and sky defaults, without loading survey images or synthesizing a new population.

## Replay

Use the comparison Mac with X10 Pro mounted, the existing reference corpus, Chrome WebGPU and photoreal dependencies. In this directory run `./run.sh --no-lock` for a labelled contention run, or supply `--gpu-lock` with the shared benchmark lock path. Output and temporary profiles use the printed external directory. The script checks the frozen scores first and ends with a nonzero status on a missed release gate. Review the JSON before removing the run directory. CPU tests alone use `python3 -B -m unittest test_phase0`. The measured environment used Node 22.14, Python 3.12, NumPy 1.26.4, SciPy 1.14.1, sklearn 1.4.1.post1 and Pillow 10.2.0. The read-only FITS adapter uses the library Roman environment with Astropy 8.0.3.

* gallery.json.gz fixes 112 SGA IDs, seeds, model settings, angular and physical footprints, masks, 45 separate region boxes, measured or prior seeing, capture metadata and five folds. No selection from the changing catalogue at runtime. Every science cutout and independent sky tile has a decoded SHA-256 check. fixtures.json pins the calibration arrays. Download URLs are in fetch.py. A survey revision requires deliberate review.
* baseline.json.gz contains the 0718d2d protocol 4 whole-field pairs and seven subsystem rankings imported by freeze.py from the published GAPS.json. The older 104-object audit is a different population. The original matching and metrics code came from arch/compare 0acdcf4. Refit each classifier from the frozen vectors before comparing the new renders. The six PS1 pairs stay at their published values as unchanged controls. Also report the 106 Legacy fields alone with their original folds.
* Both labels and both modes for a host stay in one fold. Each fold owns two independent DR10 bricks. Keep the supplied library holdouts out of this development set. The largest field is 2308². The 384² browser viewport does not determine readback size. Only the illustration panels are resized.
* match.py retains the existing common Kolmogorov seeing and seeded residual depth matching. For the new arm, the measured background has its own survey PSF and receives the survey transfer once. The source has its own transfer. The real arm can change slightly because the shared noise envelope is recomputed. Thus the result measures the entire observation intervention.
* Report the original signed high-pass lag (including the original horizontal roll) and two-sided 5-MAD tail outside 0.46 field widths. The calibration gate separately uses only valid neighbours in both axes. The full classifier uses asinh features, training-fold standardization and logistic regression with C=0.25. The camera panel uses MAD, lag and tail. Structure uses 16/32/64-pixel power, annular contrast and lane depth. Restricted adds SB3 colours back. These scores do not add. controls.py resamples whole sky bricks 2,000 times for interval estimates.

## What is measured

The [Legacy exposure archive](https://www.legacysurvey.org/viewer/exposures/?ra=35.1&dec=-4.1&size=80&layer=ls-dr10) supplies sky-subtracted CCD images, PSFs, masks, inverse variances and astrometry. Use 23 of 31 visits in grz, excluding i. Convert ADU by exposure time and CCDZPT. Follow [legacypipe astrometry](https://github.com/legacysurvey/legacypipe/blob/main/py/legacypipe/image.py) and [coadd weighting](https://github.com/legacysurvey/legacypipe/blob/main/py/legacypipe/coadds.py). Use normalized Lanczos-3 sampling, nearest inverse variance, valid support, the WCS area Jacobian and inverse-variance stacking on the 68² native brick footprint. Then resample to 60² viewer pixels. Truncated stamps require agreement between two disjoint registration strips. Visit 580337 needed −4 CCD columns. Keep the original residuals. This uses the same sky as the coadd and cannot establish independent prediction.

Measure encircled energy at 2, 4, 8, 12 and 20 pixels against the survey PSF product. Recover the integrated flux of a 100 nMgy source by differencing injected and unmodified visits. This tests linear transport, below saturation. Inject individual point sources at 0/3/5/7/100 times the reference matched-filter RMS. Test a 5σ local maximum within two pixels, with all grid positions in the denominator. Linear superposition includes existing objects and preserves non-detections. It omits extra Poisson scatter in this completeness test. The gallery separately draws independent source charge per visit at measured subpixel phases and returns its fluctuation through a Lanczos kernel.

Compare [CALSPEC](https://archive.stsci.edu/hlsps/reference-atlases/cdbs/calspec/) GD 71 and P330E native photon quadrature with the compiled SED weights. This tests synthetic photometry. Absolute electron rates are constrained separately by CCD gains, count rates and survey noise. See [instrument data](../../data/instruments/README.md). Compare normalized linear z minus g before display, then the identical z/r/g gains 2.2/3.4/6, native area, offset 0.03 and Q=20. North-band curves are a sensitivity check. Actual individual northern exposures are not identified by the viewer metadata.

The sky endpoint uses a σ=2 pixel high-pass, MAD scale, lag-1, two-sided 5σ tail and Hann-windowed 2D power in three radial bins from 0.05 to 0.50 cycles/pixel. Also mask 5σ smoothed peaks with 11² dilation. The unmasked observations contain real unresolved galaxies, stars, wings, defects, possible cosmic-ray survivors and scattered-light or flat-field residuals together. Their separate rates are not identifiable from the coadds. Never add another detector background to those pixels. The gallery uses disjoint patches outside the selected SGA hosts and retains unrelated objects. It is a real-sky injection experiment, not a generative model of those rates.

[Frontier Fields](https://archive.stsci.edu/pub/hlsp/frontier/abell2744/images/hst/v1.0/) WFC3 F105W parallel and [JADES](https://archive.stsci.edu/hlsp/jades) NIRCam F200W use PHOTFNU and PIXAR_SR respectively. Compare opposite 512² corners of each valid 1024² footprint. Retain the initial 128² pilot. Probe a normalized Gaussian of σ=1.2 pixels, a broader profile and a local constant-background fit. These real-vs-real tests quantify field variation at fixed flux. They cannot certify either telescope's optical model.

Legacy Surveys imaging credit D. Lang (Perimeter Institute) and the [Legacy Surveys collaboration](https://www.legacysurvey.org/acknowledgment/). See gallery.json.gz for per-source credits and licence terms.

The independent sky tile gets one further Lanczos-3 transfer for viewer-grid hosts. Its subpixel phase is drawn uniformly from a stable SGA seed and shared across bands. It is an approximation to a tangent-plane mapping over a small field. Native brick hosts bypass that step. The real-vs-real classifier uses the four peripheral corners, subject to at least half the pixels surviving source masks, before common PSF or depth matching. It can detect different depths, pointings or reductions even after the galaxy is excluded. [Archived post-intervention pairs](results/after.json.gz) support a CPU replay of scores without any image files.

## Paired stellar structure check

`stellar.py` compares two builds on six spiral and six barred Legacy jobs. This is a development subset. The same twelve jobs determine the settings and the reported measurements. Start with the exposure products from run.sh. For the reference directory and each of the two capture directories, write jobs.json from the frozen gallery in the order given by stellar.INDICES. Use prepare.py on the reference directory and capture.mjs on each build as above. Then run `python3 stellar.py reference before after` from this directory. The output files go in the after directory.

* Both builds receive the same measured sky and detector seeds, then share a PSF and noise envelope with the reference in each mode. The two synthetic slots in match.py now represent builds at a fixed physics mode. Legacy and g−r sheets show the physics-on mode. The colour scale runs from blue at 0 to red at 1 mag. Black masks low r signal.
* profiles.csv records gallery index, mode (0 off, 1 on), column (0 real, 1 before, 2 after), r surface brightness in AB mag/arcsec² and contrast in g, r and z. Use the frozen PA, axis ratio and the same 0.55 scene-unit ruler h for all three images. Smooth by 0.055 h and compare the medians of the brightest and faintest r quartiles in annuli of width 0.125 h. Report the median over 1.5–3 h and separately 2.25–3.5 h to avoid the long preset bar. This proxy includes dust, knots and projected contaminants. It does not identify physical arm boundaries. The g−r colours use the same quartiles. bright_zg is the median normalized z minus g in the brightest r percentile after smoothing.
* radial.csv subtracts each profile's value at h before taking the sample median. Compare these shapes with the exponential terms in [Salo et al. 2015, Table 7](https://vizier.cds.unistra.fr/viz-bin/VizieR?-source=J/ApJS/219/4/table7) for NGC 1097 and NGC 4254. The S⁴G values describe 3.6 μm disc fits using each object's outer scale length. The Legacy profiles include all optical components.

### Round 2 calibration against 6fb3688

With physics enabled, the median r surface brightness at h changed from 22.13 to 21.67 AB mag/arcsec², compared with 21.50 for Legacy. At 2 h it remained faint at 22.87 versus 22.40. From h to 3 h the median decline changed from 1.94 to 2.27 mag, compared with 2.28 for Legacy and 2.17 and 2.45 for the NGC 1097 and NGC 4254 disc fits.

| Median over 1.5–3 h | Before | After | Legacy |
|---|---:|---:|---:|
| g contrast | 5.52 | 3.63 | 1.88 |
| r contrast | 3.86 | 3.09 | 1.83 |
| z contrast | 3.00 | 2.64 | 1.85 |
| Arm g−r | 0.28 | 0.37 | 0.61 |
| Interarm g−r | 0.66 | 0.61 | 0.67 |

The cores and inner arms blend more smoothly. Blue outer arcs still look too coherent, especially in the two-arm presets. At bar strength 0.6, 15.1% of the barred preset's intrinsic r luminosity is in the bar, up from 6.8%. At 0.92 this rises to 20.7%. NGC 1097 has a fitted 19.8% bar fraction in S⁴G. Intrinsic optical fractions and fitted infrared fractions are only comparable in scale.

### Round 3 calibration against 294f61b

Use the twelve development fields above. Recapture both columns. The earlier table predates the final field-spectrum change. Median physics-on values follow. The quartile estimator also counts bar ends and projected contaminants.

| Measurement | Tip | Round 3 | Legacy |
|---|---:|---:|---:|
| g contrast | 3.888 | 1.940 | 1.879 |
| r contrast | 3.328 | 1.925 | 1.845 |
| z contrast | 2.882 | 1.879 | 1.852 |
| Arm g−r | 0.330 | 0.526 | 0.612 |
| Interarm g−r | 0.543 | 0.578 | 0.673 |
| Outer g contrast | 4.355 | 1.832 | 2.208 |
| Outer r contrast | 3.489 | 1.819 | 2.185 |
| Outer z contrast | 2.870 | 1.708 | 2.588 |
| μr at 2 h | 22.920 | 22.822 | 22.398 |

Sampling each of five populations by decimating the same R2 sequence gave the field stars a spurious third angular harmonic. Each now follows a translated sequence. The thick component extends through the thin-disc break. Active sites follow the molecular disc with partial trapping at spiral shocks. The 5 Myr overlap per 20 Myr cloud cycle is a modelling choice within the range discussed by [Kim et al.](https://academic.oup.com/mnras/article/516/2/3006/6673429). It sets the instantaneous allocation of recent light. The 72 Myr association clock includes subsequent drift and fading.

The cluster sampler uses a truncated inverse-square mass distribution in relative units. The compact fifth follows the weak mass–size trend and few-parsec scale seen in [LEGUS](https://arxiv.org/abs/2106.12420). Loose associations expand from scales motivated by [PHANGS-HST](https://academic.oup.com/mnras/article/523/4/6061/7191271). We used the 8–64 pc watershed scales as guides to the hierarchy. Our Gaussian half-light radii are approximate. We fit neither individual clusters nor a completeness function.

For the HST check, set the non-deep-field pan in a copy of capture.mjs and use a single capture job in mode 1 with the barred preset, seed 797, 4 × 10¹⁰ solar r luminosities, 6 kpc per scene unit, 14.5 Mpc, zero redshift, inclination 22°, PA 0°, panGal [0.72, 0.5, 0], hst_acs_bvi, hst_acs, 2,000 s, 768² and 0.03962 arcsec per pixel. Compare the optics F435W plane with the central 768² pixels of the [NGC 1097 PHANGS-HST F438W mosaic](https://archive.stsci.edu/hlsps/phangs-hst/ngc1097mosaic/hlsp_phangs-hst_hst_wfc3-uvis_ngc1097mosaic_f438w_v1_exp-drc-sci.fits) from NASA/ESA HST, STScI and PHANGS-HST. The median absolute residual after subtracting a Gaussian of σ = 2 pixels, divided by the image median, rose from 2.79% to 5.59%. The mosaic gives 8.55%. The fields, instruments and bandpasses differ and only the reference includes detector noise. This is a texture check.

The external camera sums diffuse continuum variance after extinction and before the telescope PSF. It uses a shared material-space draw across bands and limits sparse-field RMS to 50%. The fly camera retains per-chord sampling. Run tools/grain-gates.mjs with an output directory to check crowded-field variance, motion and detector statistics.

The active fraction changes the input to the existing H II and dust solvers. For the spiral preset with seed 628, intrinsic r light stays at 2.4 × 10¹⁰ solar units. The bolometric luminosity absorbed and re-emitted falls from 30,682 to 17,099 million solar units in G0 and from 18,536 to 11,644 in G2. The fixed G0 heating reference reflects this change. Recheck the energy budget when combining with ISM revisions.

### Round 4 paired calibration against 81811a9

The same twelve SGA fields serve for calibration and evaluation. Both builds were recaptured with unchanged bands, attenuation, detector seeds, seeing and display stretch. The shared depth envelope depends on both builds, so the baseline differs slightly from the previous table.

The disc reference SSP moved from log age 9.5 to 9.7 (years). Convert the recent mass odds through the two r-band mass-to-light ratios to preserve the reference disc's recent light fraction. The composite is younger than that reference SSP. The existing FSPS spectra, including evolved stars, are unchanged. A first older-disc trial improved g−r but increased r−z too much. The final model retains more of the vertical abundance gradient and steepens the radial gradient inside the break. These are phenomenological priors.

Compare the direction of the gradients with [MaNGA late types](https://academic.oup.com/mnras/article/502/4/5508/6141107). [MaNGA barred galaxies](https://academic.oup.com/mnras/article/534/3/2438/7789853) show a small median bar abundance enhancement of 0.028 dex at fixed radius and no universal age contrast. The mixed bar here has a single effective abundance and an intermediate-age tail. This comparison uses published population trends. It does not match individual MaNGA spectra.

In colours.csv, r is an apparent AB magnitude estimated from the median surface flux times the area. Each row pairs it with g−r and r−z. Use mode 1 and the same three columns as profiles.csv. The centre is inside 0.5 h. In barred fields, measure the phase of the second angular harmonic in r from 0.6 to 1.6 h independently for each image. Compare sectors within 30° of that axis and the perpendicular axis. These apertures include projected disc and bulge light. Annular colours use ±0.125 h and the bright and faint subsets use r quartiles.

| Median, physics on | Round 3 | Round 4 | Legacy |
|---|---:|---:|---:|
| Bar r, apparent AB | 16.34 | 16.37 | 16.40 |
| Bar g−r | .647 | .719 | .731 |
| Bar r−z | .599 | .642 | .504 |
| g−r at 1 / 2 / 3 h | .611 / .577 / .560 | .672 / .625 / .612 | .739 / .635 / .613 |
| r−z at 1 / 2 / 3 h | .549 / .501 / .498 | .595 / .528 / .502 | .470 / .350 / .176 |
| Arm / interarm g−r | .521 / .578 | .605 / .621 | .612 / .674 |
| Contrast g / r / z | 1.94 / 1.91 / 1.89 | 2.08 / 2.14 / 1.95 | 1.88 / 1.85 / 1.85 |
| Outer contrast g / r / z | 1.82 / 1.83 / 1.71 | 2.05 / 2.06 / 2.01 | 2.21 / 2.19 / 2.58 |

The bar model redistributes a fixed light pool into a boxy lens, a flatter major-axis profile and stronger ansae. The spiral model couples two modes of compression to width, crowding and the age of recently dispersed stars. The outer arms gain contrast. At 1.5–3 h the median now overshoots, and the model still lacks the long asymmetric segments of NGC 7479. The interarm light remains blue in g−r. Reddening the underlying population worsens r−z, particularly in the bar. The faintest outer annuli are sensitive to sky subtraction.

The same HST check as round 3 finds 200 → 74 peaks versus 62 in PHANGS. Count 11 × 11 local maxima outside a ten-pixel border above 0.015 nMgy and three times the local mean (Gaussian σ = 8 pixels). Median half-height diameter remains 1.60 pixels versus 2.99. Relative high-pass texture falls from 5.59% to 4.81% versus 8.55%. Reducing the resolved fraction returns luminosity to the unresolved field. The aperture and bandpass caveats still apply.

#### Interface with ISM

At 2.4 × 10¹⁰ solar r luminosities and seed 628 the spiral's inferred stellar mass rises from 5.17 to 7.10 × 10¹⁰ solar masses. The potential and physical scale follow that mass. The G0 absorbed luminosity changes from 17,099 to 17,055 and G2 from 11,644 to 11,236 in millions of solar luminosities. The dusty gas solver and attenuation law are unchanged. Keep the field-slot callback on the ISM branch, including its restoration of resolved light in the heating and vertical solves. Keep only one inverse-square cluster mass draw when merging the hot-spheroid gate with round 3.

A temporary integration with the in-progress ISM tree based on 248f377f retained that gate and the round 3 size law. G2 absorption was 15,086 / 14,402 / 15,609 for seeds 628 / 891 / 1300, changing by less than one part per million with camera stars toggled. These are integration diagnostics, not new standalone fixtures.

#### Editing

Production Chrome WebGPU ran in order 3, 4, 4, 3 under contention. Discard the warm edit and initial iteration in tools/perf/stellar-edits.mjs. All 48 measured edits per build and tier settled in one submitted frame. Desktop median / p90 rose from 65.5 / 99.6 ms to 65.9 / 113.5 ms. Emulated mobile at fourfold CPU throttling went from 174.3 / 315.7 ms to 176.5 / 323.2 ms. GPU completion excludes display scanout. The 37-control ID and step subdivision sweep and grain gates passed.

### Round 5 paired calibration against 1bb4c034

Use the same twelve development fields and common observation pipeline as round 4. The reference column and the two synthetic columns share the sky and noise envelope. These data were used to choose parameters. They do not test generalization.

#### Continuum and surviving mass

Run `python3 population.py path/to/spectra_emiles_9.0.npz` with the [pPXF E-MILES templates](https://github.com/micappe/ppxf_data). The calculation uses the local DECam and SDSS photon responses, the surviving masses and the same solar r magnitude of 4.65. At solar metallicity and 10 Gyr the original, unattenuated model gives g−r = .757 and r−z = .737. E-MILES gives .771 and .612. This locates an excess in the evolved continuum before radiative transfer. The comparison cannot distinguish giant temperatures, evolutionary lifetimes or spectral library calibration. In particular it does not establish a TP-AGB error.

Use a smooth empirical correction to the evolved continuum, rising from zero at 0.70 μm to 13% at 0.85–1 μm and returning to zero by 1.4 μm. The age transition spans log years 8.8–9.25. The peak is fitted to the replay, guided by the old SSP discrepancy. The revised solar 10 Gyr colours are .757 and .586. At 5 Gyr r−z is .516 versus .577 for E-MILES. A common response is approximate across age and abundance. The correction acts at rest wavelength, including the scrubber. Native band tables use a throughput-weighted fractional approximation. Subtract the missing frequency integral from bolometric heating. Neither line flux nor telescope gains change.

The solar 10 Gyr table has M/Lᵣ = 5.57, close to the E-MILES Salpeter value 5.27. Its metadata does not certify an IMF or mass return convention. Adopt 70% of the tabulated mass as a diet Salpeter approximation throughout the forward and inverse mass calculation. The disc reference is now log age 9.76 at fixed recent light odds. For seed 628, 2.4 × 10¹⁰ solar r luminosities imply 5.295 × 10¹⁰ solar masses, down from 7.10 × 10¹⁰. Compare 2.21 with 2.25 from log₁₀(M/Lᵣ) = −.306 + 1.097(g−r) at .60 ([Bell et al. 2003, Table 7](https://iopscience.iop.org/article/10.1086/378847/pdf#page=23)). This is an SDSS population check, with different passbands and dust from the spatially resolved Legacy measurements. G0 and G2 absorption for seed 628 are 16,674 and 11,352 million solar luminosities before ISM integration.

#### Morphology and fluctuations

[S⁴G Table 7](https://vizier.cfa.harvard.edu/viz-bin/VizieR?-source=J/ApJS/219/4/table7) gives NGC 7479 B/T = .083, n = 1.007, Rₑ/h = 1.16/37.28 and bar b/a = .177, a/h = 81.60/37.28. NGC 4254 has B/T = .045, n = 1.573 and Rₑ/h = 8.48/39.16. These are 3.6 μm decompositions. The barred and spiral presets now have intrinsic r B/T = .094 and .074, n = 1.1 and 1.55 and Rₑ/h = .109 and .218. The barred preset retains the .06 scene-unit radius floor. Its bar has a/h = 2.15. An orbital stream starts at the bar ends with finite density. A one-sided mode changes crowding, width and phase. The first trial confined the long mode to the arm stream, giving .105 median asymmetry versus .259 in Legacy. Let the underlying disc respond too, with a rising first harmonic motivated by [Rix & Zaritsky and subsequent work](https://www.afs.enea.it/quintili/sprigal.pdf#page=12). The weaker sheared third harmonic is a modelling choice. Bar shear redistributes young association light to larger radii. The r asymmetry statistic is median absolute 180° residual divided by median brightness from 1.5 to 3.5 h. It includes contaminants and noise.

Use [Carlsten et al. 2019, equation 5](https://arxiv.org/pdf/1901.07575#page=9) with SDSS g−i as a proxy for MegaCam. Clamp the colour to .3–.8 and blend from the young LF to the empirical moment by 1 Gyr. Applying a dwarf calibration to individual SSPs and sharing the SSP colour across the LF are approximations. The old solar fluctuation luminosity falls from 3,305 to 211 solar r units. In the HST test, changing the moment alone initially made no difference because the sparse-field cap dominated. Raising the RMS limit from .5 to .8 allows greater discreteness. The round 3 PHANGS comparison gives 4.81% → 7.55% high-pass texture versus 8.55%, and 74 → 74 peaks versus 62. The F438W reference includes detector noise, so agreement is not an independent SBF calibration. The linear grain test recovered .996–1.004 times the predicted crowded-field variance.

| Median with physics on | Round 4 | Round 5 | Legacy |
|---|---:|---:|---:|
| Bar g−r | .717 | .739 | .731 |
| Bar r−z | .641 | .530 | .504 |
| g−r at 1 / 2 / 3 h | .671 / .625 / .612 | .659 / .622 / .613 | .739 / .635 / .613 |
| r−z at 1 / 2 / 3 h | .595 / .528 / .500 | .449 / .392 / .359 | .470 / .350 / .176 |
| r asymmetry | .091 | .216 | .259 |
| Contrast g / r / z | 2.11 / 2.12 / 1.98 | 2.23 / 2.25 / 2.20 | 1.88 / 1.85 / 1.85 |
| Outer contrast g / r / z | 2.06 / 2.05 / 2.00 | 2.19 / 2.28 / 2.23 | 2.21 / 2.19 / 2.58 |
| μᵣ at 2 h | 22.86 | 22.77 | 22.40 |
| μᵣ(2 h) − μᵣ(h) | 1.27 | .91 | .94 |

The NGC 7479 pairing improves from .084 to .203 asymmetry versus .371 and 2.40 to 2.54 r contrast versus 2.84. The nucleus remains white under the shared stretch. The arms still have fewer sharp bends and knots. Across the full sample contrast overshoots at 1.5–3 h, especially in the strong barred preset whose bar ends are inside the aperture. The outer disc remains red in r−z. The median r profile at h is now .34 mag fainter than Legacy.

Production Chrome WebGPU, rounds 4/5/5/4, under contention with other work. After excluding warm and iteration zero, all 48 edits per tier and build settled in one submitted frame. Desktop median / p90 GPU completion changed from 71.2 / 117.8 to 74.0 / 126.3 ms. Fourfold CPU-throttled mobile changed from 181.6 / 334.8 to 187.2 / 333.5 ms. This does not establish a display frame rate. The 37-control continuity sweep passed.

### Round 6 against 4307bb28

#### What lit the nucleus

In the G2 NGC 7479 replay the central z/r/g pixel was 83.59/47.43/22.95 nMgy. All three channels clip under the fixed Legacy display. The blue is off centre. At pixel (239,239) the g flux was 4.19 nMgy, 4.19 without camera stars, 4.26 without clusters, 3.85 without H II emission, 1.16 at zero dust and .99 at zero knots. Keeping the full scene and removing only two synthetic scattering lights gave 1.04. Those lights each assigned 5.55% of the galaxy luminosity to a 2.6 Myr population perpendicular to the bar, even without a nuclear ring. Keep the actual OB and H II anchors, including any nuclear sources. No change to display gains, stretch, detector or SBF.

#### Stellar spectra and mass

The [cleaned MaStar SSP grid](https://doi.org/10.5281/zenodo.14807332) of Maraston et al. is [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Credit and modifications ship in [mastar.txt](../../public/mastar.txt). See [Rubin et al. 2025](https://doi.org/10.3847/1538-4357/ad8eb6). Run `python3 mastar.py path/to/MaStar_SSP_v2.7.fits.gz` with NumPy and Astropy. Only the derived 5 × 7 × 11 flux array and its grid offsets are needed by the renderer. No E-MILES data enter this calculation.

The direct solar 10 Gyr MaStar model gives DECam g−r .878 and r−z .894. The optical colour already disagrees with the existing population. Use the cleaned Salpeter templates as a spectral extension instead. At each FSPS grid point older than 1 Gyr, interpolate in log age and combine adjacent templates in r-normalised flux to match the intrinsic SDSS g/r ratio. If outside the colour range, use the limiting abundance's age sequence. This is a colour proxy. Age and abundance are degenerate, and sorting by colour can interpolate between distinct evolutionary stages. The mass, metallicity labels, blue spectrum and ionising population remain on the existing FSPS system. Anchor the extension to the FSPS bin centred at .703 μm, blend back at the last covered bin, update the Lν dν integral and integrate differences through native responses at rest wavelength. Unresolved absorption features still inherit the native within-bin structure. This replaces the round 5 attenuation curve. There is no fitted red deficit. DECam g−r / r−z at 5 and 10 Gyr are .670 / .470 and .758 / .596. The 5 Gyr continuum is bluer than the independent comparison in round 5.

The dispersed population uses the local midplane abundance and ages toward the centre. The underlying disc age minimum tracks its break. The gradient and trapping fractions are model choices. Debit the actual field M/L including the resolved share. When old stars reach the age grid limit, distribute the mass residual over the other thin-disc stars at fixed light. The bounded solve can still saturate in extreme artificial mixtures.

#### Stellar and ISM interface

The shared `barHook`, `barTipRadius`, `barTipAngle` and `spiralArmAngleAtR` define the launch. Sampling the hook in x requires weighting by ds/dx. Orient both ends consistently before mixing tangents. Suppress interference near launch so an arm minimum cannot open a gap at the tip. Retain the separate bar and spiral pattern speeds. This approximates crowding geometrically near bar corotation. Inner Lindblad resonance rings are optional. The strong bar removes up to 97% of the young diffuse weight and 20% of the older thin-disc weight locally before normalisation. Thick stars remain.

Keep the ISM branch's leading-side `barDustSpine` and gas treatment. Use one field-slot callback from `emitDiffuseStellarSubsystem` to restore the resolved fraction at its parent positions in both the vertical and heating integrals. Apply the same restoration to G0 heating because the field no longer has one spectrum. Avoid adding the resolved exponential a second time.

#### Paired checks

In the 12-field G2 Legacy replay the median aperture colours change as follows. Each pair gives g−r and r−z in magnitudes.

| Aperture | Legacy | Round 5 | Round 6 |
| --- | --- | --- | --- |
| Centre | .867 / .613 | .736 / .519 | .818 / .579 |
| Bar | .731 / .504 | .736 / .531 | .774 / .536 |
| Cross-bar | .714 / .475 | .655 / .436 | .761 / .529 |
| 3h | .613 / .177 | .616 / .358 | .562 / .377 |

The centre improves. The cross-bar region gets warmer but is now .73 mag too faint. The median inner r contrast increases from 2.24 to 2.34 versus 1.85. The outer profile is too shallow and the z excess persists. A steeper age decline produced .484 / .367 at 3h and made the arms conspicuously blue. Changing the stellar age alone did little for r−z. The round 3 HST texture check falls from 7.55% to 6.29% versus 8.55%, with 74 peaks in both simulations versus 62.

For NGC 7479, the G0 catalogue retains B/T .094 and a/h 2.15 versus S⁴G .083 and 2.19. The bar retains .179 of r light. Its transverse RMS inside |x| < .4a stays .075a. The share of dispersed young r light inside .6a drops from 20.0% to 3.9%. Sum intrinsic bar, disc and ring light with a unit-peak Gaussian of σ = .09a along each hook and arm. At the two tips the sums rise from 323 and 360 to 619 and 514 million solar r luminosities. Minima over 41 positions from .85a along the bar to 1.1 times the tip radius along the arm rise from 177 and 200 to 196 and 245. This tests continuity independently of dust.

### Round 7 against the integrated 8315e8d7

#### Light around the bar

The barred preset retains a/h = 1.18/.55 = 2.15. The S⁴G comparison in round 5 gives 2.19. Before changing the populations, repeat the NGC 7479 G2 capture with volumetricScattering set to zero. Integrated g light in successive half-scale-length annuli from .5 to 2.5 h falls by 1.8%, 1.1%, 1.6% and 1.7%. In a second diagnostic, blank the unresolved field slots after decoding their luminosities for heating. The corresponding drops are 3.0%, 7.0%, 18.6% and 28.1%. These are single-scene optics measurements. Leave gas scattering and the real OB/H II sources in place.

For a strong bar, reduce the share of dispersed stars, put more old stars on trapped orbits and deplete the cold disc across more of the bar. At the barred preset's activity the dispersed fraction of non-bulge r light falls from .171 to .128 including the bright tail. Apply a spread of ages to the dispersing population. Shorten the default outer falloff, and let the abundance decline steepen beyond 1.6 h, less so with a strong bar. These are phenomenological choices. The same M/L solve and heating integral still see the redistributed light.

Moving half the field slots onto the arm stream produced bright, almost continuous ribbons and an r quartile contrast of 6.00 in the NGC 7479 replay (Legacy 2.84). Keep those stars in the disc. Put the knots on the existing arm stream. Compression varies with distance from launch and the arm's phase. It changes the age, projected width, vertical thickness and light together. The modulation vanishes at the hook. Test both ends for a mix of broad and compact kernels.

#### Granularity

For the unresolved field use the square of a shifted Gaussian. For a standard normal Z, the square of √(1−t) + √t Z has mean one and variance 2t(2−t). This puts less of the signal into rare extreme pixels than the previous lognormal at large fractional variance. Retain the predicted second moment up to variance 1.8, use a pixel-scale lattice and extend the young LF transition through log age 9.2. These choices were calibrated on the round 3 PHANGS comparison. In the crowded sheet test measured variance is within 1% of the prediction. The F435W texture rises from 7.07% to 7.66%, with 47 and 49 peaks respectively. The F438W comparison has 8.55% and 62 peaks, including detector noise.

#### Matched observations

Use the same twelve development fields, detector, sky and stretch as round 6. G2 is now on by default. The first column comes from Legacy and the second includes both branches through the merge.

| Median | Legacy | Integrated | Round 7 |
| --- | ---: | ---: | ---: |
| Centre g−r | .867 | .828 | .833 |
| Bar r magnitude | 16.40 | 16.75 | 16.56 |
| g−r at h | .739 | .756 | .776 |
| g−r at 3h | .613 | .609 | .570 |
| r−z at 3h | .176 | .429 | .407 |
| r contrast at 1.5–3h | 1.85 | 2.25 | 2.28 |
| Outer r contrast | 2.19 | 2.14 | 2.20 |
| μᵣ(3.5h) − μᵣ(h) | 3.16 | 2.50 | 2.75 |

For NGC 7479, the cross-bar aperture fades by .125 mag and g−r increases from .706 to .714. The bar brightens by .160 mag. The pale component remains visible. The aperture was already .22 mag fainter than the reference at integration. The stronger knots raise mid-disc contrast from 2.76 to 3.09 versus 2.84. At 3h the r magnitude improves from 14.25 to 14.42 versus 14.41. The r−z colour shifts from .372 to .357 versus .436, opposite to the desired change for this galaxy. The twelve measured outer colours span −2.52 to .56, including sky-sensitive faint fields. The sample median remains too red even though g−r is now too blue. The continuum and detector response have no new colour corrections.

#### Editing and reproducibility

A Chrome CPU profile on the fourfold throttled mobile sequence showed the largest self time in generateBaseStars, followed by the merger integrator. The renderer also rebuilt fieldTable after seed and scale changes. Keep two seed-indexed prefixes of double-precision random draws and luminosity weights, reuse the distant field until passbands change, update the local population separately, and clone the gas and anchor context only when predicting flight. Macro generation, the current stellar positions and the merger dynamics still run synchronously. The camera catalogue test covers tier growth, geometry changes, eviction and cold regeneration.

Production Chrome WebGPU with tools/perf/stellar-edits.mjs in integrated / round 7 / round 7 / integrated order. Exclude warm and iteration zero. All 48 edits per build and tier settled in one submitted frame with the same 8,400 stellar budget. Median / p90 queue completion changed from 75 / 98 to 69 / 84 ms on desktop and 219 / 294 to 182 / 276 ms under mobile emulation. The mobile mass edit median fell from 202 to 163 ms and the merger time edit from 270 to 248 ms. Host contention varied. This measures neither real phone hardware nor display scanout. The 100 ms target remains open.

Two independent processes reproduced the changed hashes before repinning. The radial break, abundances, bar budget, stream positions and stellar heating affect both isolated packed controls and the gas catalogues. The two progenitors also inherit disc changes in the decoded merger fixture. The disabled gas shader hash changes because both modes share the stellar fluctuation code. No gas interface or numerical tolerance changed.

### Structure round 8

Compare the integrated 7ec0c7da scene and the revision with the same twelve
jobs and visit realisations as above. Use the order in `stellar.INDICES`.
After capturing both modes, run these in tools/phase0 with external paths.

```sh
python3 -B stellar.py "$prepared" "$before" "$after"
python3 -B azimuth.py "$prepared" "$before" "$after"
```

The latter uses mode 1. It writes matched pictures and sectors.csv with
15° bins after deprojection, quarter-scale-length annuli, signed flux
in nMgy/arcsec² and AB mag/arcsec² (NaN for nonpositive flux). The
85th percentile of sector magnitudes estimates interarm brightness.
A sector can contain dust, companions or foreground stars. It is not
a segmentation of individual arms.

| NGC 7479 radius | Legacy μᵣ | Before | After |
| --- | ---: | ---: | ---: |
| 1.5h | 22.47 | 22.70 | 22.61 |
| 2.5h | 22.86 | 22.96 | 23.11 |
| 3h | 24.00 | 23.79 | 23.96 |
| 3.5h | 25.36 | 24.86 | 25.34 |

The excess interarm light was concentrated near the outer disc. A single
ring formerly populated the outer resonance as well. It now populates
the inner ring, with separate outer-ring control. Extra winding begins
outside the bar tips. The short waves modulate the stellar stream and
the outer cold component tapers faster than the hot disc. The population
normalisers redistribute light within the same budget.

In NGC 7479 the outer r quartile ratio goes from 2.72 to 3.71 (Legacy
3.70). At 3.5h the median sector now runs faint. The 1.5–3h ratio
overshoots at 3.76 versus 2.84. The normalised opposite-pixel residual
falls from .227 to .207 versus .371. The left stream still needs more
breaks. Avoid inferring a better asymmetry match from higher contrast. At 3h the median
absolute difference of opposite sector fluxes divided by the median
sector flux is .648 / .344 / .284 (Legacy / before / after). At
3.5h the median sector magnitudes are 24.52 / 24.59 / 24.95.
Across all twelve hosts the outer r quartile ratio is 2.19 / 2.20 /
2.82, so the NGC 7479 gain does not generalise to the full sample.

#### Where the outer r−z discrepancy arises

The [DR10 cutout documentation](https://www.legacysurvey.org/dr10/description/)
places the camera boundary at declination 32.375°. All twelve model
captures use DECam, while seven references are BASS/MzLS. Their matched
3h median r−z is .099. Each of the seven is bluer than every southern
field (median .503). The separation grows from .134 mag at 0.5h to
.404 at 3h. In sky.csv the raw survey frames for gallery indices 84,
88 and 89 have negative median z after corner subtraction at 4–4.5h
while r stays positive. This cannot be a physical stellar colour.

The survey [documents a northern Mosaic-3 subtraction problem](https://b.legacysurvey.org/dr9/issues/)
in extended galaxy z photometry. The [stellar transformations](https://www.legacysurvey.org/dr9/description/)
give a north-minus-south r−z shift of about +.017 mag at PS1 g−i = 1,
with the opposite sign to the measured offset. This is a scale check
for continuum light, not an emission-line transformation. The raw survey
median is .198 before matched seeing, background and noise, then .176.
The discrepancy therefore predates replay. The sample supports a northern
background bias but cannot separate all camera, sky and population effects
without independent z imaging of these galaxies.

In outer.csv the radial diagnostic subtracts the median 3.4–3.9h flux
from 2.5–2.8h separately in each band before taking the colour. The
azimuthal diagnostic subtracts the faintest r quartile from the brightest
at 3 ± .125h using the same pixels in both bands. Both cancel a spatially
constant sky term, and both change the population mixture. They do not
recover the absolute colour of the faint disc. In particular NGC 7479
itself is redder than the revised model at 3h (.436 versus .352).
A global reduction in age, metallicity or thick-disc light to fit the
pooled absolute colour would worsen that discrepancy.

| Median r−z across hosts | Legacy | Before | After |
| --- | ---: | ---: | ---: |
| 3h, prior to observation replay | .198 | .397 | .400 |
| 3h, matched | .176 | .403 | .410 |
| Radial difference | .396 | .418 | .414 |
| Azimuthal difference | .378 | .376 | .347 |
| Northern fields, matched | .099 | .399 | .408 |
| Southern fields, matched | .503 | .422 | .418 |

#### Interactive generation

Chrome's mobile CPU profile put base-star generation, record packing,
vertical sampling, spur evaluation and merger deformation ahead of
buffer uploads. The default live model now builds one full catalogue at
a time in a worker. Newer changes coalesce while a job runs. During a
drag or playback, the last completed sample can display while the next
is built. Settled requests require the exact key. Explicit renders,
readbacks and non-default experiment configurations retain synchronous
generation. Worker failure falls back to the same full-resolution code.

Recent macro and point catalogues have separate per-renderer histories
of at most 12 entries, with 20 and 24 MiB limits on their respective
packed buffers. These limits exclude scene tables and worker memory.
The worker adds roughly 12.6 MB of uncompressed JavaScript. Foreground
counts and dust sampling can reuse resolved stellar records outside a
merger. Identical resident stars at the same offset skip upload. Changes
to positions still require culling and sorting. There is no GPU
catalogue generator or reduction of the sampling budget.

Use `node tools/perf/stellar-edits.mjs URL` against production previews
and repeat with `FRESH=1`, which changes physical scale each iteration
to force unseen inputs. The latter includes the scale change in the cost.
Discard iteration 0 and the warm scene, leaving 24 edits per run per
viewport. Report time through settled GPU completion. The 390×844
Chrome run uses DPR 3 and fourfold CDP CPU throttling. This does not
emulate mobile GPU speed or guarantee identical throttling in workers.

| Production preview, median / p90 ms | Before | After |
| --- | ---: | ---: |
| Mobile repeat | 205 / 298 | 31 / 40 |
| Mobile fresh | 181 / 286 | 73 / 111 |
| Desktop repeat | 68 / 97 | 30 / 37 |
| Desktop fresh | 65 / 102 | 67 / 100 |

Both runs used the same host, one pass per build, before then after.
All 24 repeated and 17 of 24 fresh mobile edits finished below 100 ms.
Fresh isolated edits reached 66 / 91 ms and merger edits 107 / 122 ms.
The macro stellar budget stayed at 8400. Cold startup remains expensive.
The first mobile merger took 1.52–1.59 seconds before and 1.61–2.05
seconds after, included in the CSVs as iteration zero.

#### Regression measurements

The HST knots sweep formerly treated the stretched blue display mean as
flux. At fixed detector noise, knots 0 → .04 changed the mean from 45.68
to 45.60 with dust .74, while the integrated third band at the scene
tap rose from 922.65 to 926.93. Without dust the same numbers were 48.39
to 48.31 and 1159.78 to 1166.27. The browser test checks physical
brightening at the linear tap across the entire sweep and preserves
the two display discontinuity limits either side of .14.

The revised knots check passed. The gallery then failed its existing
16.67 ms frame-time requirement. At 1440×900 the GPU-synchronised
orbit, deep zoom and flight measurements were 45.31, 163.78 and
37.38 ms per frame, with CPU times of 1.76, 4.34 and 2.00 ms.
These are separate from the edit benchmark. The renderer still misses
60 fps on this machine.

### Structure round 9

[Conditioned Legacy replay, morphology scores and northern sky check](MORPHOLOGY.md)
covers 107 paired scenes. Use `./morphology.sh` at 49cc8fc7 for this experiment.
The original gallery remains the control.

### Structure round 10

[Vote-conditioned bars, spiral fits and held-out evaluation](STRUCTURE10.md)
covers the same panel plus 48 independent SGA targets. Run
`./morphology.sh` at 7853f3b0 for the paired round 9 and 10 replays.

### Structure round 11

[Bar shapes, disc breaks, winding and fresh edits](STRUCTURE11.md)
uses the same two panels. Run `./morphology.sh` at dbb51ad2 for the paired round 10
and 11 captures. Use commit 7853f3b0 for the earlier round 9 and 10 pair.

### Structure round 12

[Bar attachments, arm segments, vertical profiles and edit latency](STRUCTURE12.md)
uses the same split and two additional edge-on controls. Run
`./morphology.sh` at 01b3aff1 for the original paired captures.

### ISM integration

The previous held-out break result informed a subsequent revision.
`./morphology.sh` now uses a separate 48-galaxy panel for validation.
The original replay remains available with `holdout.py` without
`--fresh`. See [ISM 14](../dust/ISM14.md) for scores and limitations.
