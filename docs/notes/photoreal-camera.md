# Photoreal camera and linear units

## What a pixel means

Every physical raster, scene, optics and calibrated sample carries integrated
flux in nMgy per render pixel, in the requested band order. The calibrated
tap may be negative. The parity fixture mode (0) retains its Python ABI.
The centre plate scale is 648000 / (π f_px) arcsec per pixel. The observation
uniform carries its square and the corresponding source-plane area in scene
units squared. Away from the optical axis the rectilinear solid angle also
contains cos³ θ. This follows by projecting a plane area normal to the axis
onto the unit sphere. Divide by the local solid angle to recover radiance.

The spectral LUT already contains (1+z)/d_L². Multiplying an emissivity
chord by (D_A / (kpcPerUnit f_px))² gives flux per render pixel, with D_A
in kpc. The product gives (1+z)⁻³ at fixed rest-frame specific luminosity.
A point instead gets the ratio of squared reference and actual ranges.
Its pixel-box fractions sum to one before extinction and field clipping.
The detector converts the overlap-weighted mean to charge with the native
pixel area in render pixels. Neither detector noise nor the display stretch enters
the scene or optics tap. Display gain converts the sampled surface brightness
to the existing stretch's default angular area. This makes a wide-angle fly
view usable without suppressing the measured flux of nearby stars.

The pure stellar Gaussian uses the analytic line integral and Gauss–Legendre
integration over the pixel footprint. The linear support encloses at least
99.9% of the projected Gaussian before padding for the pixel box. The
non-Gaussian gas, extinction and procedural sky models still have their own
finite support and approximations. Conservation tests isolate a complete
source, because a galaxy clipped by the frame, a changing star catalogue or
a dust lane crossing the aperture can all change the recorded total.

## Unresolved stars and detector noise

The raster samples each unresolved stellar component before summing it
with foreground stars, gas or scattered light. It uses the population's
effective r-band luminosity L̄ = ΣL²/ΣL. The existing starfield luminosity
function provides relative stellar weights. The model normalises its tip
to the age-dependent stellar ceiling, assigns the brightest light fraction
to the catalogue and integrates the remaining moments with 4096 quantiles.
The emitter already subtracts the catalogue's mean light. Point stars
bypass this draw entirely. Clusters use only their residual envelope.

The SED library supplies first moments only. Assuming a common continuum
colour within one age and metallicity bin gives L̄_b = L̄_r × SED_b/SED_r.
The raster therefore uses the same count for the three continuum bands
and leaves the nebular part of a mixed spectrum alone. Stellar colours
within a bin and the resolved luminosity cut are approximations. This
model has no independently calibrated isochrone or survey completeness
curve. The absolute SBF calibration inherits the starfield's luminosity
ceiling. See [Tonry & Schneider 1988](https://doi.org/10.1086/114847)
and [Vazdekis et al. 2020](https://academic.oup.com/mnras/article/493/4/5131/5780245).

For axial depth t, focal length f in pixels and off-axis angle θ, the
transverse area is (t/f)² cos θ. Multiply by the integrated luminosity
density along the ray and divide by L̄_r to obtain N_eff. Below 30
effective stars per chord and pixel, retain the mean residual continuum
and let the explicit catalogue supply the point sources. This is a
sampling approximation, since the catalogue has a finite budget. Fade in
the large-count Poisson approximation from 30 to 60, reaching variance
F_b L̄_b in apparent flux units. Transmission multiplies both factors.
Depth is evaluated at the peak of each chord, with a truncated-Gaussian
correction at the near plane. Trilinear interpolation in material space
and a continuous blend between footprint octaves keep the field attached
to the galaxy during motion. Both blends preserve variance by normalising
the sum of squared weights.

The ideal pupil uses D = 10 × 0.78 µm / θ_px, where θ_px is the render
pixel angle in radians. Its compact kernel integrates the ring-averaged
Airy wings over adjacent pixels and returns the outer tail to the centre.
This is a subpixel approximation for visible light, less accurate for
manual small apertures and infrared bands. Both point sources and SBF
pass through it before detection. The ideal grid matches the render grid
even when a reduced viewport has odd dimensions. The default integration
combines 4096 nominal 300 s exposures into one Poisson draw for the
zero-read-noise sensor. This gives SNR near 1000 at 26 mag/arcsec² against
the extragalactic background. An explicit exposure sets seconds per stack
entry directly.

The scene and optics taps include this stellar realisation. The calibrated
tap and display also draw independent charges for each filter and exposure.
The Poisson mean includes source, sky and dark current. Above 30 electrons
the sampler uses a rounded normal approximation. Read noise and quantisation
are per sub-exposure. The ideal counter bypasses the well and ADC. The
calibrated model assumes flat-field and bias correction and omits synthetic
defect maps. The display refreshes until frozen. Explicit offscreen frame
indices allow reproducible measurements independently of display timing.

## Geometry and persistence

* Positive redshift selects Astropy Planck18 and determines both distances.
  Typing a local luminosity distance sets z to zero. The orbit wheel changes
  the observer position relative to this reference at fixed spectrum.
* A measured or dynamical kpcPerUnit takes priority. The disc convention
  is R_d = 0.55 scene units. For old presets without a radius the fallback
  is the SDSS late-type median r-band half-light radius divided by 1.67835
  to get an equivalent exponential disc. It is a prior, especially for
  spheroids. The camera anchor serialises the resulting physical scale.
* Orbit keeps the pivot in the galaxy frame and the axial eye offset
  separate. The GPU starts orbit rays at the pivot plane to avoid subtracting
  two large single-precision values. Fly navigation uses the eye as origin.
* Legacy orbit angles and winding are retained for controls at the poles
  and for mirrored scenes. The ideal camera takes its focal length from the
  old projected scale at D_A. Fixed instruments retain their focal length
  and use a viewport-sized virtual detector at the instrument pitch.
  A field wider than this patch represents a mosaic. The framing factor
  is included in digitalCrop and is already accounted for in sampling the
  optical grid. Additional digital zoom replicates recorded samples after
  detection. Linear exports cover the uncropped grid.
* The in-memory navigation adapter still exposes zoom for old scripts,
  presets and LOD. A v2 link stores a physical pose, sensor dimensions and
  focal length. FOV and the old perspective switches are absent. The
  generated CAMERA keys can be removed from the upstream YAML on the next
  coordinated regeneration. They are discarded at the defaults boundary.

## Verification

Run the package checks from photoreal. For the complete projection test,
supply CAMERA_GOLDEN_INPUTS as a JSON object keyed by scene ID, with values
from Galaxy-JEPA golden.resolve_scene. Without that file the suite includes
a self-contained spiral case. The GPU probe below uses the same shared
lock as the golden runner. Set JEPA to the Galaxy-JEPA worktree and OUT
to an existing output directory. Run from photoreal.

```sh
"$JEPA/.venv/bin/python" -IB - "$JEPA" "$OUT" <<'PY'
import subprocess, sys
sys.path.insert(0, sys.argv[1])
from tools.realism_loop.golden import gpu_lock
with gpu_lock(owner="S0 photometry"):
    subprocess.run(["node", "tools/camera-gates.mjs", sys.argv[2]], check=True)
PY
```

The fixture measures a dust-free SDSS r source through the physical raster
at 14 magnifications from 0.05 to 300. A separate face-on slab uses the
central 4 × 4 pixels at distances 4 and 8 scene units, with identical FOV
and grid. The point-source measurement integrates the whole frame. The
six display frames use a common off-centre cursor and successive 2× dollies.

Use the same lock wrapper with `tools/grain-gates.mjs` for the SBF,
motion and flat-field detector checks, or `tools/grain-series.mjs` for
the display comparisons. The synthetic sheet uses the physical fixture
as the expectation and the stellar fixture as the sampled realisation.
Run `node tools/noise-view.mjs OUTPUT_DIR` in photoreal for the interior
spiral regression. It measures RGB high-pass power and bright outliers at
one render pixel on desktop and in a tier-2 DPR 3 Chrome emulation.
The detector probe dispatches the production readout at native pitch
so the measured variance excludes display resampling and optical blur.

## Sources

* [Hogg, Distance measures in cosmology, §§6–7](https://arxiv.org/abs/astro-ph/9905116)
  gives the angular and luminosity distance relation and the spectral flux law.
* [Astropy cosmology realisations](https://docs.astropy.org/en/stable/cosmology/realizations.html)
  supplies the Planck18 constants. The implementation includes radiation
  and the massive neutrino term from Astropy's FlatLambdaCDM.
* [Shen et al. 2003, equation 15 and Table 1, Figure 4 row](https://arxiv.org/abs/astro-ph/0301527)
  supplies the legacy size prior. The solar absolute magnitude matches the
  existing r-band LUT calibration.
* [NIST DLMF §3.5](https://dlmf.nist.gov/3.5) gives Gaussian quadrature.
