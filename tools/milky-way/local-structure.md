# Local dust structure

The Sun is at (8.2, 0, 0.0208) kpc. Positive scene X points away from the Galactic centre. The same positions and heights are used for observers elsewhere. No sky-facing mask or camera-dependent adjustment enters the fit.

## Reproducing the calibration

Use Python with NumPy, healpy, Astropy, SciPy and Pillow. Run from photoreal. Keep all input files outside the repository. The range directory contains the Edenhofer mean continuation, radial table and the Planck GNILC byte ranges named by their starting offsets. The following commands print fitted parameters or statistics to stdout.

```sh
python tools/milky-way/complexes.py "$EDEN" "$RANGES"
python tools/milky-way/complexes.py "$EDEN" "$RANGES" --plane
python tools/milky-way/lane-stats.py "$ESO" "$RANGES" "$EDEN" "$BEFORE" "$AFTER"
```

The first two commands regenerate the coefficients in cloud-mixture.json and local-plane.json. The last consumes MW_SHEET_DIR output from the existing Milky Way spec. The first Planck file is a header plus part of a table. Astropy may warn about truncation when reading its header. The script reads the rest from the other ranges.

### Nearby gas

* [Edenhofer et al. 2024](https://doi.org/10.5281/zenodo.10658339), CC BY 4.0, mean differential extinction in Zhang E per pc, NESTED nside 256, 516 radial shells. The fit uses the posterior mean. It omits the unresolved inner 68.6 pc and does not model posterior uncertainty.
* Each of the 17 measured parent ellipsoids in local-ism.json weights the 3D density in its principal frame. Weighted expectation maximization fits the mass, centre and widths of four axial Gaussians. For minor widths below two angular samples, split only the long axis. The parent integral, 2πσ₁σ₂ Aᵥ/1.086, stays fixed. The gas map removes that mass once, then packs 60 local components and 64 catalogue GMCs. The packet renderer receives the same 60 components. The centre of a mixture need not have the original Gaussian's peak extinction.
* A separate fit uses the whole local disc, at 10 pc sampling within 1.1 kpc and |z−z☉| < 300 pc. Fit the extinction-weighted height in pc using total-degree monomials in (X−X☉,Y)/1.1 kpc. Coefficients run in ascending powers of X then Y. On a reserved fifth of 100 pc patches, weighted height RMS fell from 66.87 pc for a plane to 43.64 pc for degree nine. Refit on all patches. The dust-weighted plane tilts 9.0° within 500 pc. A 20° tilt of the entire layer would overstate the local inclination. The fitted surface tapers through the cavity and across the last cavity radius of the mapped area.
* The shared gas and young-star midplane includes this surface. The GPU map receives heights for the intersecting rings to avoid cancellation in a high-order float32 polynomial. The two-channel density function uses normalized sech² profiles of the prescribed rms s, with scale √12 s/π, for the three disc dust phases. Lifted dust keeps its exponential. The molecular emitting layer retains its Gaussian. Existing radial budgets, shock offset, orbital shear, spurs and grain model are unchanged.

### Fine structure

The old 64³ tile contained only 1–2.5 cycles per side. A rotated gradient field now has eight cells across four outer wavelengths, with a second eleven-cell lattice in the inverse channel. The mip width uses the same factor of four. Its final ramp reaches the mean at a half-wavelength footprint. The log-density octave spectrum retains the 2.8 index and physical Mach gain. The inverse channel uses a softened reciprocal of a two-frequency sum, with its softening solved for the measured solar-radius power and the channel's log width. Rotation, phase and lacunarity still vary per octave. The displacement is measured in octave wavelengths so one long-wave warp cannot compress all the fine bands together. The field remains periodic in each individual lattice.

The noise-fit survey regression gives projected σln = 0.42114 + 1.03154 R/R₂₅ and α = 1.44388 + 1.90274 R/R₂₅ over 0.30–0.85 R/R₂₅. At 8.2/12.5 these give 1.098 and 2.692. The nearby Edenhofer face-on widths span 0.97–1.16. FIRE-2 m12i at 6–9 kpc has width 1.04 and tail slope −2.84 per log column, but its ring-corrected height is much larger than the observed Milky Way height. Keep the observed height and use the simulation as a comparison. A projected PAH width at a median 403 pc beam cannot directly replace a 3D density variance. The survey's inverse-family probability is used as a small interpolation weight on the strong channel where stellar surface density is within the fit. This is a modelling assumption. The measured strain slope multiplies the existing eddy shear without imposing a shear intercept on solid-body rotation.

### Sky measurements

Each field uses the central 78 columns of the 240×160 tangent plane. Width is the span above half the maximum row median. Extinction percentiles and standard deviation of log₁₀ Aᵥ use |b| < 5°. For comparison with Planck use E(B−V) = Aᵥ/3.1, a fixed survey convention. The spectrum is the azimuthal mean of the 2D power of the mean-subtracted linear column with a Hann window at |b| < 10°, fitted over bins 3–18. The Edenhofer comparison ends at 1248 pc. The Planck comparison integrates the whole sightline. Edge colour uses linearized display blue over red on rows at 25–75% of that field's peak. ESO uses the supplied rigid spherical alignment. Differences in exposure, foreground stars and the appearance of the photographic panorama affect this proxy.
