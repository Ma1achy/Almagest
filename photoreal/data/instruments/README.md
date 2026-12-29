# Instrument data

Run `npm run generate:instruments` from `photoreal/` after editing this directory or rerunning Galaxy-JEPA's `galaxy_jepa.splats.generate_config`. The local pass replaces the instrument unions and three tables in `src/photometric/generated/config.ts` and updates its integrity hash. The upstream config digest still describes the upstream YAML. No network or external checkout is needed for the local pass.

* `registry.json` is the 12 December 2026 source snapshot. Join devices to `instruments[].instrument_id`, and bands to `filters[].id`. Each measurement retains its original value, unit, source URL, locator, status and notes. SVO metadata shares the filter's `source`. Some source values are limits, ranges or estimates. The old renderer values in `existing_registry_checks` are audit history. X-ray and radio records remain in `spec_only_instruments`.
* `filters/*.csv` are native SVO wavelength (Å) and response pairs. Keep the response units in `throughput_kind`. The companion notes mention `absolute_check`, absent in this JSON snapshot. Never infer absolute calibration from peak throughput.
* `devices.json` holds reusable optics, detector and exposure defaults and their instrument links. The generator overlays numeric registry fields, then explicit settings. Unmeasured defaults and representative choices inherit the file's unverified status. There is no external source for renderer-only parameters. Hubble cameras share the OTA. A plate scale and pitch determine the effective focal length where the relay matters. NIRCam uses effective 1,000 s ramp noise as a proxy across exposures. MIRI uses the midpoint of the reported gain range. GALEX uses a virtual pitch and zero well as a photon-counting marker.
* `surveys.json` links display choices to the registry proposals by ID. Preserve primary bands in RGB order for linear captures. A mix's first term must be its primary band. Unspecified multi-band weights are equal. The PHANGS MIRI colours use illustrative weights. PS1 gri and the cutout yig ordering are separate. GALEX uses the atlas mix with the measured instrumental PSFs, without additional cosmetic smoothing. Euclid uses H, Y and VIS without the optional LAB processing.

See [delivered point responses](EFFECTIVE.md) for the measured IRAC, HST and Euclid bands, their analytic fallback and the Roman pupil cross-check.

## Photometry and limits

The renderer uses native pre-integrated FSPS and DL07 spectra for matching profiles. Other curves are integrated by depositing trapezoidal AB weights on the 256-point logarithmic SED grid. Photon weights are proportional to T dλ/λ. For energy responses the equivalent photon throughput is T/λ. Redshift moves the samples to the rest grid with linear interpolation and clamps outside its coverage. The grid preserves integrated response but cannot recover individual emission lines within a bin, including the Hα and [N II] blend. SVO effective wavelength is Vega-weighted. Test the pivot using the second moment of the normalised weights.

Absolute photon rates use collecting area once, including when the response is already an effective area. Count calibration prefers verified instrumental zero points, including NISP, CFHT and CASU VISTA with its Vega offsets. Raw curve integrals remain separately testable. UVIS handbook values are for chip 1 and the curves are for chip 2. Roman effective-area units are inferred. OmegaCAM's ADU magnitude system is ambiguous. Relative, filter-only and uncalibrated responses supply colours and use the camera's approximate bandwidth and QE for counts. Mixed surveys declare bandCameras for secondary optical trains. Native per-band throughput, gain, well, dark current and read noise are evaluated on the primary grid. Scale extensive terms by pixel area ratio and independent noise RMS by the pitch ratio. This approximation omits resampling covariance, per-camera exposure schedules and separate saturation trails. Camera-wide controls and metering still describe the primary camera. Custom channels keep the selected instrument. GALEX does not simulate source-level dead time or roll-off.

The galaxy stellar, nebular and dust tables integrate bandpasses. Wavelength-only shader effects, including sky spectra, point-star colours and extinction along the line of sight, still use a single representative wavelength (delta-λ approximation). At matching registered centres the telescope PSF uses 17 equal-mass flat-AB samples from the native SVO curve. Custom wavelengths retain the synthetic bandwidth. The custom wavelength slider retains its synthetic Gaussian response.

### DECam grz detector defaults

The grz overrides in devices.json are median DECam visit calibrations at
[35.1°, −4.1°](https://www.legacysurvey.org/viewer/exposures/?ra=35.1&dec=-4.1&layer=ls-dr10).
See [Phase 0](../../tools/phase0/README.md) for the 10/6/7 exposure IDs and
replay. For gain G (mean GAINA/B in electrons per ADU), the AB magnitude
of one electron/s is CCDZPT + 2.5 log10 G. The sky in AB/arcsec² is
CCDZPT − 2.5 log10(CCDSKYCOUNTS / 0.262²). Use the two medians separately.
These represent one set of observing conditions. The SVO relative responses,
AB surface brightness and colour mapping are unchanged. A measured sky
already includes the external background. Do not add it twice.

### Pupil geometry

Vane directions use pupil coordinates, with positive angles counterclockwise from +x. Widths use D and signed transverse offsets use R. One physical arm uses halfChord. A single chord can represent two opposed collinear arms. For rotating spiders, rotatorDeg is the positive mechanical camera angle relative to the telescope. Subtract it from the support angle for a single visit. Zero is the reference frame. Stacks repeat that visit without intra-exposure smear.

* Roman and Webb use [STPSF](https://stpsf.readthedocs.io/en/stable/) 2.3.0 masks and signed OPDs reduced by tools/instrument-audit/stpsf. WFI has separate filter stops and optional SCA corrections. NIRCam has channel/module maps, MIRI a rotated pupil. The analytic Roman fallback for ghosts and collecting area uses the F146 reduction (geometry.py), with principal-axis fits to six connected shadows and median radial edges. The earlier OTA slide fit is superseded.
* The analytic Webb fallback uses [STPSF polygons](https://github.com/spacetelescope/stpsf/blob/develop/stpsf/constants.py), [McElwain et al. §2](https://ntrs.nasa.gov/citations/20230010809) segment dimensions and [JDox](https://jwst-docs.stsci.edu/jwst-observatory-hardware/jwst-telescope) collecting area.
* [Biretta WFC3 ISR 2014-10, appendix](https://citeseerx.ist.psu.edu/document?doi=273815c135ca993135d68a0f4fb48b991effe8bf&repid=rep1&type=pdf) gives the three OTA pad centres/radii and improved WFC3 IR mask radii and spider width in R. Rotate the pad coordinates with the existing 45° cross. Assume concentric cold and OTA stops.
* [Euclid ERO Appendix D](https://arxiv.org/abs/2405.13496) specifies three 12 mm tangential supports. Use the nominal 1.2 m entrance diameter, equal azimuth spacing and the previous estimated offset. Support hub radius and clocking remain uncertain.

### Ground presets

* [CFHT §2.3](https://www.cfht.hawaii.edu/Instruments/Imaging/MegaPrime/specsinformation.html) supplies the MegaPrime obstruction, 50 mm branches and clear area. Choose +45° as the short branch in display coordinates. [VISTA §6](https://arxiv.org/abs/1409.4780) gives 36 mm widths, with non-radial endpoints still approximated. [WFCAM Fig. 3](https://arxiv.org/abs/astro-ph/0603608) shows two crosses, represented 45° apart. WFCAM and 2MASS retain estimated widths.
* [2MASS III.2a](https://irsa.ipac.caltech.edu/data/2MASS/docs/releases/allsky/doc/sec3_2a.html) gives six 1.3 s frames. See [II.4b](https://irsa.ipac.caltech.edu/data/2MASS/docs/releases/allsky/doc/sec2_4b.html) for cardinal spikes. [KiDS](https://kids.strw.leidenuniv.nl/techspecs.php) uses five r exposures totalling 1800 s, taken here as the shared gri reference. Read noise uses the midpoint of the OmegaCAM manual range in the registry.

### Infrared and scanning cameras

* [Spitzer Table 3.3](https://irsa.ipac.caltech.edu/data/SPITZER/docs/spitzermission/missionoverview/spitzertelescopehandbook/12/) gives the effective 320 mm obscuration. [IRAC Fig. 3](https://irsa.ipac.caltech.edu/data/SPITZER/docs/files/spitzer/spie_8442_inpress2.pdf) shows six rays. Use the [IRAC handbook](https://irsa.ipac.caltech.edu/data/SPITZER/docs/irac/iracinstrumenthandbook/IRAC_Instrument_Handbook.pdf) cryogenic channel 1 gain and 30 s read noise (Tables 2.3–4) and §2 sensitivity dark rates (channel 1 only has a limit). [MIPS Table 2.4](https://irsa.ipac.caltech.edu/data/SPITZER/docs/mips/mipsinstrumenthandbook/MIPS_Instrument_Handbook.pdf) gives the 24 µm detector values. Its earlier ADC limit and SUR recovery remain unmodelled.
* [WISE IV.4.a Table 3](https://irsa.ipac.caltech.edu/data/WISE/docs/release/All-Sky/expsup/sec4_4a.html) supplies the W1 reference gain and fitted noise (3.09 DN × 3.20). [IV.4.g](https://irsa.ipac.caltech.edu/data/WISE/docs/release/All-Sky/expsup/sec4_4g.html) supplies the main diagonal directions and secondary W3 axes.
* [PACS §3](https://herschel.esac.esa.int/Docs/PACS/pdf/pacs_om.pdf) describes the tripod. [SPIRE handbook §2 and Table 2.1](https://herschel.esac.esa.int/Docs/SPIRE/spire_handbook.pdf) gives a 3.29 m illuminated diameter and the photometer beam widths. Spitzer and Herschel use symmetric tripods. The 1% widths here and for WISE (0.5% secondary) are illustrative, without calibrated spike photometry or clocking.
* [Gaia mission §3.3.1](https://arxiv.org/abs/1609.04153) gives the unobscured 1.45 × 0.50 m aperture. Show a single field, with along-scan sampling on both axes.

### Wavefront and charge sharing

The Fourier integrator rescales the illustrative phase mixture to the quoted pupil RMS after removing piston in the variance calculation. The specific Zernike coefficients still require OPD data.

* [Mosby et al.](https://arxiv.org/abs/2005.00505) describe roughly 2% coupling per side and 0.2% per diagonal in H4RGs. Use a symmetric WFI approximation. The 100 ke⁻ well is the [Troxel et al. Appendix B](https://arxiv.org/abs/2209.06829) simple-model limit, versus about 110 ke⁻ in acceptance tests.
* [NISP detector characterisation Table A.1](https://www.aanda.org/articles/aa/pdf/2026/03/aa55777-25.pdf) gives a median 0.52 ADU/e⁻ across 16 detector medians. Take its reciprocal for gain. [NISP IPC Fig. 1](https://arxiv.org/abs/2209.01831) gives a representative 2.87% central loss. Symmetrise with approximately 0.06% per corner read from the maps, distributing the remainder to the four sides. These native-grid kernels omit spatial, nonlinear and temporal effects.

### Rotating pupils

* [Rubin imSim RUBIN_SPIDER_GEOMETRY and dist_thick_line](https://github.com/LSSTDESC/imSim/blob/main/imsim/diffraction.py) use radii 2.558 and 4.18 m, normals at 45° and 135°, signed distances ±0.4 m and half-thickness 0.025 m. Scale by nominal R = 4.2 m. This is the imSim pupil model. [Rubin](https://rubinobservatory.org/explore/rubin-basics/diffraction-spikes) describes rotation between exposures.
* [Guyon, Subaru PIAA optics, Fig. 2 and Table 1](https://subarutelescope.org/staff/guyon/05projects.web/SCExAO.web/PIAAlenses.pdf) measured 224 mm vanes, β = 51.75° and 1.278 m separation. Model mirrored arms through x = ±0.639 m. **UNVERIFIED for HSC** pending a prime-focus pupil drawing. Keep the existing 0.38 cage proxy because SCExAO observes a different hub.
* [OmegaCAM manual §3.7.6](https://www.eso.org/sci/facilities/paranal/instruments/omegacam/doc/VST-MAN-OCM-23100-3110_p109_v1.pdf) describes VST field rotation. Width and clocking remain UNVERIFIED pending a measured pupil.

The monochromatic pupil plot resolves structure that a delivered exposure
cannot. For example, the paired Rubin supports produce a fringe spacing
λ / 0.8 m, about 0.16″ in r, below one detector sample. Compare stars using
`bandKernel`, including passband, atmosphere and detector sampling. The
[HSC-SSP masks paper, Fig. 1](https://arxiv.org/pdf/1705.00622#page=4)
also distinguishes diffraction from halos and detector trails.

Integrate opaque struts as blocked fractions of the complex field. For
circular pupils with seeing at least 3 λ/D and no measured outer aureole,
continue straight spikes through
the 128 λ/D Fourier taper using the transverse integral of a rectangular
shadow. In units of D and λ/D, the line density is
`w² L sinc²(w r) / A` for width w, exposed length L, clear area A and
normalized sinc. Blend with the complementary Fourier window before
seeing and use the same photon samples. The continuation drops interference
between arms and assumes their transverse profiles are unresolved. It fades
out by 32 seeing widths beyond the disc. Absolute far-wing brightness and
the transition for marginal seeing remain UNVERIFIED.

### Reference configurations

* The generic amateur preset now represents a [Sky-Watcher Quattro 200 CF](https://skywatcher.com/product/quattro-200-cf/) (205 mm, 800 mm, 0.5 mm supports) with the [new ZWO ASI2600MC Pro](https://www.zwoastro.com/product/new-asi2600mm-mc-pro/) at 0 °C (3.76 µm, 73 ke⁻, upper endpoint of 1–3.3 e⁻ read noise, 0.0022 e⁻/s). UNVERIFIED joint gain operating point, QE curve, clip geometry, obstruction, support orientation and WFE. Removed inherited HST pad shadows.

#### Central fixation

[Howland](https://pubmed.ncbi.nlm.nih.gov/12358315/) gives a pupil-dependent
total higher-order RMS. Use it as an upper bound. [Thibos et al.](https://pubmed.ncbi.nlm.nih.gov/12358314/)
found mean asymmetric coefficients near zero. A generic corrected observer
therefore has no fixed trefoil. Use +0.13 µm for primary spherical aberration
at 6 mm, taking the magnitude from [Salmon and van de Pol](https://pubmed.ncbi.nlm.nih.gov/17137985/).
Keeping the physical quartic term fixed implies fourth-power scaling with
diameter. Assume paraxial focus as in [Xu et al.](https://pubmed.ncbi.nlm.nih.gov/31044967/).
The sign, 7 mm extrapolation and focus are modelling choices.

Use a centred [Stiles–Crawford response](https://pubmed.ncbi.nlm.nih.gov/8350150/)
with intensity coefficient 0.05/mm² for foveal cones. Redistribute the existing
scatter into fine radial streaks, approximating the [ciliary corona](https://pubmed.ncbi.nlm.nih.gov/15980257/)
with a fixed angular speckle pattern. Apply one normalized linear kernel
to every source. Faint wings become invisible below the display or detection
floor. The angular pattern, halo energy, adaptation and detector analogue
remain UNVERIFIED. Rod-dominated peripheral vision needs a separate model.

### MIRI detector

[STPSF detectors.py](https://github.com/spacetelescope/stpsf/blob/develop/stpsf/detectors.py)
and [constants.py](https://github.com/spacetelescope/stpsf/blob/develop/stpsf/constants.py)
supply the native-grid IPC stencil (JWST-STScI-002925) and identify the five filters with a cruciform.
The native line amplitudes are derived with tools/instrument-audit/miri.ts
by least squares against [JDox Table 2](https://jwst-docs.stsci.edu/jwst-mid-infrared-instrument/miri-performance/miri-zero-magnitude-flux-densities-aperture-corrections-and-color-corrections)
at 70%, 80% and 85% EE. STPSF's oversampled amplitudes overpredict
scatter when directly applied at one sample per pixel. The fit constrains
total redistributed energy. The cross-to-halo split remains UNVERIFIED. Convolve with the 25-pixel exponential axes, half inside 12 pixels,
and add the diffuse 0.005 exponential outside that break. The centred case
omits position-dependent subpixel offsets. The telescope stage renormalises
the finite stamp after IPC. This does not change the pre-detector STPSF
comparison. Off-native grids omit detector coupling.

### Amplifier reference

* [LSSTCam key numbers](https://lsstcam.lsst.io/) from Camera Team Table 6 give ITL 1.68 e⁻/ADU, 6.21 e⁻ RMS and 0.021 e⁻/pixel/s. The 129 ke⁻ photon-transfer turnoff replaces a saturation value of ambiguous units. **UNVERIFIED** as a hard clip pending a full-well curve. The second vendor and sensor-to-sensor variation need a focal-plane address.
* [Gunn et al. 1998](https://arxiv.org/abs/astro-ph/9809085) nominate 2, 5, 6, 6, 6 e⁻/ADU in ugriz order. The band gain follows filter identity in the noise and quantisation stages. Exact camcol variation needs a frame header. The scalar camera gain remains the u fallback for unmatched bands.

The per-band qe field comes from verified numeric qe_peak entries. Use an
exact filter match or linearly interpolate within the tabulated wavelength
interval and average over all 17 photon samples. A single out-of-range
sample rejects the interpolation. This supplies the generic count model
only. Calibrated zero points already include QE.

### Representative detectors and nominal area

* [UKIRT WFCAM Table 2.1](https://about.ifa.hawaii.edu/ukirt/instruments/wfcam/wfcam-science-arrays/) supplies Camera 3, array 76. The 4.7 e⁻/ADU gain and 186 ke⁻ well apply to that array. Equal sharing of the reported adjacent charge between four neighbours is UNVERIFIED pending a measured IPC kernel.
* [VIRCAM manual pp. 12–14](https://www.eso.org/sci/facilities/paranal/decommissioned/vircam/doc/VIS-MAN-ESO-06000-0002_P94.pdf#page=19) gives a 110–180 ke⁻ range at 5% nonlinearity. Its midpoint is an UNVERIFIED saturation proxy pending chip-specific curves.
* [PS1 facility design](https://outerspace.stsci.edu/spaces/PANSTARRS/pages/298812299/PS1%2BFacility%2Bdesign%2Band%2Bconstruction) gives the nominal 1.7284 m² area independently of the 947/1800 secondary ratio. Projected baffle and support silhouettes remain UNVERIFIED pending a pupil image. For these instruments the mechanical rotator angle is relative to the nominal pupil at zero. Absolute clocking needs engineering fiducials.
* [Hubble optics](https://science.nasa.gov/mission/hubble/observatory/design/optics/) supplies the 2.4 m primary.

[ARRI Rental ALEXA 65](https://www.arrirental.com/en/cameras/digital-65-mm-cameras/alexa-65)
gives the A3X 54.12 mm / 6560 = 8.25 µm pitch, EI 200–3200 with base 800,
20–60 fps and 5–358° shutter in 0.1° steps. The reference lens is the
[Prime 65 50 mm](https://www.arrirental.com/en/lenses/65-mm-lenses).
Its entrance pupil, f/2.8–22 range, transmission, flare, bokeh and field
response remain UNVERIFIED. The series T-stop range cannot determine
the geometric aperture. Sensor characterisation needs linear dark and flat
ramps at known flux and a spectral scan. The RGB proxy uses ACS filters.
The default 180° at 24 fps is an exposure choice.

The PS1 median clip is 60,400 DN in [Waters et al.](https://arxiv.org/pdf/1612.05245)
converted at the [SAS2 typical cell gain](https://academic.oup.com/mnras/article/435/3/1825/1019627).
Cell-level nonlinearity, dark current and bleed lengths remain UNVERIFIED.

[Gunn et al. §4 and Fig. 17](https://arxiv.org/pdf/astro-ph/0602326#page=35)
report SDSS total obstruction of 28.6% on axis and 31.8% at the field edge.
The native detector applies the relative factor 0.682/0.714 to incident
photons there, then flat-fields the result. This changes variance and
saturation. The radial quadratic interpolation, centred 3.02° full field
and edge clamp in a mosaic are UNVERIFIED pending the camera-column flat
maps. Drift scans do not sample the full radial field at each pixel.

The eye is a **central fixation** model. [Curcio et al.](https://pubmed.ncbi.nlm.nih.gov/2324310/)
report a mean peak density of 199,000 cones/mm². Use an equal-area square
sample of 1000/√199000 µm. The [posterior pole magnification](https://pubmed.ncbi.nlm.nih.gov/3355810/)
of 276 µm per degree gives an air-equivalent angular focal length of
0.276 × 180/π mm. The 7 mm pupil lies within [measured young-adult
dark-adapted ranges](https://pubmed.ncbi.nlm.nih.gov/20506961/). The
choice of 7 mm, uniform peripheral sampling, rod response, electronic
integration and spectral channels remain UNVERIFIED. The model combines
population averages from different eyes.

[Gruen et al. Eq. 3.2 and §3.4](https://arxiv.org/pdf/1501.02802#page=13)
give DECam N1 boundary shifts of approximately 1.4 × 10⁻⁷ horizontally
and 1.0 × 10⁻⁷ vertically per electron. Use the antisymmetric nearest pair
at each native pixel boundary before sampling shot noise. Approximate the
electrostatic drive by the expected charge capped at full well. The
truncation, same coefficients across filters and chips, and noise covariance
are UNVERIFIED. A full model needs the longer-range covariance solution and
per-channel readout axes. The coarse analytic bin path skips redistribution.

[Per-device verification status and outstanding measurements](VERIFICATION.md)

### Local ultraviolet resolution

[Morrissey et al. 2007, Figs. 9–11](https://arxiv.org/pdf/0706.0755#page=11)
show GALEX PSF variation with the local MCP pulse height Q in each channel.
Use the corresponding pulse-height map of the visit to select a patch.
The two average modes retain the Table 1 targets. This is a local stationary
PSF, without a global map, anisotropy or rate-dependent MCP saturation.

For a reproducible reduction of Fig. 11, take the bounding-box centres of
the plotted blue diamonds and red triangles, excluding legend markers.
In PDF points, the x range 342.887–560.652 maps to Q = 5–25. Vertical
coordinates 279.809–405.387 measured from the page bottom map to 4–8″.
Round Q to the nearest bin and take the median width per channel, rounded
to 0.01″. Use contiguous bins with at least two samples starting at the
lowest measured bin. Sparse bins and digitized plot precision are
UNVERIFIED as individual-visit predictions. The dashed mean lines are not
part of the fit. Q refers to detector location, not source brightness.

## Fourth filter (`extraFilter`)

A survey can name a filter beside its three channels. The Hubble ACS preset takes F658N, which passes Hα and [N II] 6549, 6585. It is observed like the others: stars and gas, its own dust extinction and scattering, telescope and noise. It meets the other layers only at display, where it gets a hue. Its gain is not fitted. The layers join as count images, so a photon through F658N shows as bright as one through the middle channel (F555W), scaled by `exposure`, the exposure time relative to that channel (2 for the M51 programme behind heic0506a: 2720 s against 1360 s). Its hue, 345°, is a slightly pink red. In linear light the red parts of the ESA/Hubble releases heic0506a (M51) and heic0601a (Orion) have blue/green ratios of 0.84 and 0.97 (median). The hue is fitted to those pictures, not read from a published recipe, and partly stands in for light the model lacks: around real clusters F435W also holds blue starlight scattered by dust. In the model it sees only the weak high Balmer lines while F555W has [O III], so with a pure red the gas would show orange. Move the hue back toward 0 once that light is modelled. The white level follows the brightest display channel, not luminance, so a nebula does not fill its red channel. Users can change hue and strength. Neither marches the volume again.

The filter is tuned to the galaxy's own line, as observers use a ramp filter or a redshifted narrow filter: a fixed F658N loses Hα beyond z = 0.0085.
