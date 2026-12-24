# STPSF pupil reduction

The committed table in `src/photometric/generated/stpsf.json` derives from
**STScI STPSF data 2.3.0**, with STPSF 2.3.1 and POPPY. It contains no FITS,
detector images or reference PSFs. The [STPSF documentation](https://stpsf.readthedocs.io/)
describes the optical models. The source bundle is separate from the Python package.

Run `reduce.py` from a fresh scratch directory with STPSF_PATH pointing to
the unpacked 2.3.0 directory, using the installed Python environment. Network
access is disabled in the reducer. Copy only the resulting stpsf.json to the
generated directory. The intermediate NPZ files are disposable. If updating
the data, also update the channel RMS values in devices.json and regenerate
the instruments. They are the reference for user overrides of wavefrontRmsNm.
For WFI the nominal value is the quadratic mean across eight imaging filters.

* WFI uses the 2026 post-SCIPA 1024-pixel exit pupils by Gao and Perrin.
  Take the majority mask across 18 SCAs × 25 positions per optical element.
  GRISM0 and GRISM1 share the Grism mask. Use the middle tabulated
  wavelength in each aberration CSV, remove piston and tilt, and average
  Z4–210 (Z4–45 for the grisms) in metres plus the binned residual maps.
  Transform both axes as in STPSF. The 64² phase grid retains low and
  mid frequencies. Each SCA row has RMS followed by eight Z4–11 offsets
  in nm. Select with wfiSca (1–18), and wfiGrism for an undispersed grism
  pupil. The grism setting does not model spectral dispersion.
* JWST uses STPSF's default jwst_pupil_RevW_npix1024.fits.gz and
  JWST_OTE_OPD_cycle1_example_2022-07-30.fits. Propagate through the
  instrument WFE and coordinate changes, stopping before the detector.
  NIRCam uses the eight SW detector centres and four quadrants of each LW
  module, at 2 and 3.56 µm respectively. Select nircamModule A or B.
  MIRI uses a centre and four surrounding fields at 7.7 µm, including the
  detector frame rotation. Use the centre mask and 128² phase means.
* Amplitude is a 512² four-bit coverage grid. A byte encodes amplitude in
  its high nibble and run length minus one in the low nibble. For 16 or
  more cells add extension bytes through the first one below 255.
  OPDs are base64 signed bytes in units of step nm. Scale the interpolated
  OPD to the quadratic mean of the field RMS values over the transmitting
  pupil. This recovers variance, not the discarded spatial frequencies.
  The renderer conjugates phase for its FFT convention. Passbands use one
  phase transform at band centre, radially scaled at 17 photon quantiles.
* The field average is a stationary representative pupil. It differs from
  averaging PSF intensities. The analytic sample function remains available
  for geometric estimates and other cameras. The tabulated masks already
  include support shadows and are never multiplied by analytic vanes.
