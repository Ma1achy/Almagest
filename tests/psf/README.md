# PSF validation

Run from `photoreal`. No network or original reference images are needed.
`npm run test:unit` includes independent Bessel integrals, clear and obscured
pupil checks, a resolved detector impulse, broadband ring filling, a complete
small-frame flux basis and a mixed-support regression. The GPU cases run
under `npm run test:parity` in the desktop project. The test preview emits a
separate module with the measurement code. The published site does not.

To collect the report, set `PSF_RESULTS` to an empty output directory and
choose a separate directory for Playwright. Use Node 22.14 or later. On the
shared Mac, launch each browser invocation through the owner's GPU lock.

```sh
for part in 0 1 2 3 4 5 WFI Airy field; do
  zsh "$LAB/tmp/gpulock.sh" perl -e 'alarm shift; exec @ARGV' 420 \
    node node_modules/@playwright/test/cli.js test psf-validate --project desktop \
    --output="$TMPDIR/pw-$part" -g "PSF matrix $part"
done
for part in 'film PSF' 'STPSF optical' 'folded intensities' 'viewer scene' 'MIRI published'; do
  zsh "$LAB/tmp/gpulock.sh" perl -e 'alarm shift; exec @ARGV' 420 \
    node node_modules/@playwright/test/cli.js test psf-validate --project desktop \
    --output="$TMPDIR/pw-$part" -g "$part"
done
node --experimental-strip-types tools/psf-report.mjs "$PSF_RESULTS" "$REPORT_DIR"
```

Run all shards from one revision. Playwright produces fresh measurements every
time. The report reads the measurement JSON and never updates the baselines.
An intentional change should be reviewed against the source data, including
the signed residuals and the physical reason for the change, before replacing
affected rows. Wavelength is in µm, detector pitch in arcsec or film-plane µm.

## What is tested

* The viewer reads a centred star at the scene and optics taps for every
  recipe. For isolated impulses the test uses the viewer's device, production
  point records, TelescopePass, and mapped linear buffers. These controlled
  scenes cannot be injected through the viewer's normal scene API. Filter
  supplements are isolated on the same pitch. No presentation mix is applied.
* On the native grid a second tap compiles the production pixel integration
  and exposure functions up to the source term in the mean charge. The
  calibration divides out the physical conversion and local flat. Detecting
  a unit error in the absolute QE or checking the sky pedestal requires
  separate radiometric tests. Wavelength samples use the actual monochromatic
  path. Selecting a measured broadband response by exact ID is intentionally
  distinct from propagating a line. Roman sweeps hold the stop fixed.
* The film bench uses the actual projection and lens entry points. Only the
  origin of the local field is translated. With the stock term disabled,
  it probes the in-focus wide-open lens and two-scale photographic veil.
  The predicted input budget includes the source-dependent projected area
  and mechanical clipping. Three layer wavelengths exhaust this model.
  It cannot predict a continuous manufacturer MTF curve across a real gate.
  The [hardware citations](../../data/parts/OPTICS.md) link four Hasselblad
  charts. There are no digitised chart points or adapted-gate uncertainties
  in the repository. The test does not assign a manufacturer tolerance.
* Curves use pixel-centred EE, a 40× bilinear half-height area, first moments
  relative to the deposition lattice, and a DC-normalised 2D FFT. Positive
  frequency cuts along X and Y are radial and tangential at the selected
  positive-X field. Frequencies that do not cross the threshold before
  Nyquist have no estimate. The 1% crossing is a proxy for finite images.
  The clear-pupil test separately checks the near-zero support edge.
* Peak finding folds opposite rays together, increasing from +X towards
  +row. Count a maximum only above twice the annular median and 10⁻⁷ of
  core peak. Half-height spans are measured above that median. Coherent
  lobes can split. The mechanical visit test isolates the pupil and checks
  the count and orientation independently of the empirical profiles.

## Evidence and error budgets

The tables below are derived scalars. No FITS arrays, images or manufacturer
artwork are included.

* [STScI STPSF reduction](../../tools/instrument-audit/stpsf/README.md).
  `reference.json` records the 75 paired optical reductions from the
  instrument audit (STPSF data 2.3.0, STPSF 2.3.1). Arrays give FWHM in mas,
  EE at 0.1, 0.2 and 0.5 arcsec relative to 2 arcsec and peak/mean contrast.
  Axes are degrees modulo 180 and brightness is relative to the strongest
  direction. The reference uses one detector position. The model uses the
  reduced pupil. The test bounds absolute error by the previous discrepancy
  plus numerical sampling error. The independent cubic resampling run differed
  by at most 0.736 mas, 0.00333 EE, 0.0186 contrast, 0.5° and 0.00508 relative
  height. Limits round these up to one radial step, 0.0035, 0.02, one angular
  step and 0.006. These are reproducibility limits, not measurement errors.
* [HST, Euclid, Spitzer reductions](../../data/instruments/EFFECTIVE.md).
  `native.json` and `rays.json` preserve scalar measurements from calibration
  3dc0fba2. Native triples are width in px, EE(1) and EE(3). The denominator
  radius is explicit. HST peak bounds use one measured spatial standard
  deviation at centred phase. EE retains the existing 0.003 absolute cap.
  The fitted width regression allows 0.002 px for discrete contour cells.
  Each ray row is inner and exclusive outer radius, angle, reference and
  fitted intensity relative to peak, and reference contrast. Sample every
  0.2 px, folded. The 10⁻¹¹ check on the signed residual allows for decimal
  rounding of two twelve-place intensities in double precision.
* [Registry](../../data/instruments/VERIFICATION.md). Published widths in
  the report are input comparisons. Native pixel integration, width convention
  and seeing differ across sources. A fitted target without a source error bar
  is not a measured uncertainty. No confidence interval is inferred.
* `regression.csv` freezes detector observables, independent of raw references.
  Each row uses camera, passband or recipe, field and wavelength. EE radii and
  intensity radii are in pixels. MTFx64 and MTFy64 sample 0.25 cycle/pixel,
  MTFmean32 samples 0.125. MTF50 and MTF01 use cycles/pixel with −1 for a
  missing crossing. Intensities are the maximum of each angular profile.
  Numerical budgets allow discrete contour changes (0.002 px), lever-arm
  amplification of FFT residuals (0.001 px), 20 ppm in enclosed energy and
  transfer, 0.0001 cycle/pixel on the shallow 1% crossing and 2 ppm of the
  peak in the angular profiles. The separate 20 ppm flux test uses the
  unnormalised sum, including edge and extended sources. The CPU basis test
  checks the inverse aperture correction at 12 decimal places.

* `axes.json` records native and rotation peaks at or above 10⁻⁵ of core
  intensity, comfortably above the 2 ppm arithmetic budget. Each tuple
  gives folded angle, width in degrees, intensity and local median relative
  to the core. Allow one angular bin for the centre and one at each edge
  for the width. The mechanical check also detects additional axes.
* [JDox Table 2 and Morrissey Fig. 11](../../data/instruments/README.md).
  MIRI uses the original audit's 32×32 fractional-pixel aperture integral
  on GPU images. `miri.json` stores the signed EE residuals at 70, 80 and
  85 percent, with the same 20 ppm numerical test as integer apertures.
  GALEX compares each measured Q-bin width with the
  digitised median. Both are fitted inputs without per-bin error bars.
  Keep their signed residuals, and gate numerical reproduction separately.
