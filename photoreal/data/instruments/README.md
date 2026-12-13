# Instrument data

Run `npm run generate:instruments` from `photoreal/` after editing this directory or rerunning Galaxy-JEPA's `galaxy_jepa.splats.generate_config`. The local pass replaces the instrument unions and three tables in `src/photometric/generated/config.ts` and updates its integrity hash. The upstream config digest still describes the upstream YAML. No network or external checkout is needed for the local pass.

* `registry.json` is the 12 December 2026 source snapshot. Join devices to `instruments[].instrument_id`, and bands to `filters[].id`. Each measurement retains its original value, unit, source URL, locator, status and notes. SVO metadata shares the filter's `source`. Some source values are limits, ranges or estimates. The old renderer values in `existing_registry_checks` are audit history. X-ray and radio records remain in `spec_only_instruments`.
* `filters/*.csv` are native SVO wavelength (Å) and response pairs. Keep the response units in `throughput_kind`. The companion notes mention `absolute_check`, absent in this JSON snapshot. Never infer absolute calibration from peak throughput.
* `devices.json` holds reusable optics, detector and exposure defaults and their instrument links. The generator overlays numeric registry fields, then explicit settings. Unmeasured defaults and representative choices inherit the file's unverified status. There is no external source for renderer-only parameters. Hubble cameras share the OTA. A plate scale and pitch determine the effective focal length where the relay matters. NIRCam uses effective 1,000 s ramp noise as a proxy across exposures. MIRI uses the midpoint of the reported gain range. GALEX uses a virtual pitch and zero well as a photon-counting marker.
* `surveys.json` links display choices to the registry proposals by ID. Preserve primary bands in RGB order for linear captures. A mix's first term must be its primary band. Unspecified multi-band weights are equal. The PHANGS MIRI colours use illustrative weights. PS1 gri and the cutout yig ordering are separate. GALEX uses the atlas mix with the measured instrumental PSFs, without additional cosmetic smoothing. Euclid uses H, Y and VIS without the optional LAB processing.

## Photometry and limits

The renderer uses native pre-integrated FSPS and DL07 spectra for matching profiles. Other curves are integrated by depositing trapezoidal AB weights on the 256-point logarithmic SED grid. Photon weights are proportional to T dλ/λ. For energy responses the equivalent photon throughput is T/λ. Redshift moves the samples to the rest grid with linear interpolation and clamps outside its coverage. The grid preserves integrated response but cannot recover individual emission lines within a bin, including the Hα and [N II] blend. SVO effective wavelength is Vega-weighted. Test the pivot using the second moment of the normalised weights.

Absolute photon rates use collecting area once, including when the response is already an effective area. Count calibration prefers verified instrumental zero points, including NISP, CFHT and CASU VISTA with its Vega offsets. Raw curve integrals remain separately testable. UVIS handbook values are for chip 1 and the curves are for chip 2. Roman effective-area units are inferred. OmegaCAM's ADU magnitude system is ambiguous. Relative, filter-only and uncalibrated responses supply colours and use the camera's approximate bandwidth and QE for counts. A mixed survey shares one camera and detector grid. The physical detector uses matching primary-band calibrations, with a generic rate for unmatched instruments. GALEX does not simulate source-level dead time or roll-off.

The galaxy stellar, nebular and dust tables integrate bandpasses. Wavelength-only shader effects, including sky spectra, point-star colours and extinction along the line of sight, still use a single representative wavelength (delta-λ approximation). The PSF samples an approximate passband around that wavelength. The custom wavelength slider retains its synthetic Gaussian response.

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
