# Parameter provenance by device

Read alongside [the instrument references](README.md), the individual
field citations in registry.json and [film specifications](../parts/OPTICS.md).
This is a conservative inventory. Sourced includes direct reductions,
published simulation geometry and a single representative operating point.
UNVERIFIED means the app value has no confirmed match at that configuration.
It includes synthetic controls and groups with only some entries measured.
It does not imply that the underlying manufacturer publishes no specification.

* For the entrance stop, supports, pads, field rotation and ghosts, obtain
  a pupil map with clocking and field coordinates, plus off-axis star exposures.
  Geometric proxies cannot determine reflection strength. A zero has the same
  evidentiary burden as any nonzero coefficient.
* For phase, blur and wings, obtain signed OPD and radial and angular stellar
  profiles for the correct wavelength, seeing, field and sampling. A supplied
  width cannot verify the halo. A stationary PSF does not integrate visit rolls.
* For pixel response, charge sharing, brighter-fatter effect (BFE), saturation
  and electronics, obtain calibrated flux, dark and flat ramps by chip and
  readout mode. For photon counters and bolometers the CCD surrogate has no
  literal well or ADC interpretation. For the eye replace it with a retinal model.
* For film, require the exact variant manual, gate, shutter and pupil images,
  measured transmission, flat fields, distortion targets, defocus sweeps
  and point images across field, wavelength and stop. Generic Gaussian spread,
  colour shifts, reflectance and leak coefficients are illustrative.
* For all survey recipes the choice of bands, visit, sky, colours and stretch
  is UNVERIFIED as an exact reproduction unless supported by the programme
  references. Require exposure manifests, coadd weights and processing history.
  Use the registry SVO URLs for sampled filter curves. The curves and photon
  quantiles are sourced as tabulations. Absolute normalization, linear QE
  interpolation and uncalibrated count fallback remain UNVERIFIED.
  The five MIRI scatter strengths are fits to aperture energies. Independent
  cross and halo photometry is needed. Instrument-specific qualified values
  in the references take precedence over blanket descriptions here.

### cameras

| Device | Sourced parameters at reference configuration | UNVERIFIED parameters |
|---|---|---|
| alexa65 | focalLengthM, pixelSizeUm, timing | BFE, apertureDiameterM, apertureShape, aureoleCorePx, aureoleEnergyFrac, centralObstructionRatio, darkCurrentEPerSec, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, exposureTimeSec, fNumber, fieldPSF, filterFracBandwidth, fullWellElectrons, gainEPerAdu, ghost, lens, mirrorPadCount, pixelResponse, pixelScaleArcsec, qeBands, readNoiseElectrons, seeingFwhmArcsec, skyMagArcsec2, spiderVanes, spikeMode, stackCount, wavefrontRmsNm |
| ideal_space | — | BFE, apertureDiameterM, apertureShape, aureoleCorePx, aureoleEnergyFrac, centralObstructionRatio, darkCurrentEPerSec, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, exposureTimeSec, fNumber, fieldPSF, filterFracBandwidth, focalLengthM, fullWellElectrons, gainEPerAdu, ghost, mirrorPadCount, pixelResponse, pixelScaleArcsec, pixelSizeUm, qeBands, readNoiseElectrons, seeingFwhmArcsec, skyMagArcsec2, spiderVanes, spikeMode, stackCount, timing, virtualCamera, wavefrontRmsNm |
| hst_acs | apertureDiameterM, centralObstructionRatio, darkCurrentEPerSec, fullWellElectrons, gainEPerAdu, pixelSizeUm | BFE, apertureShape, aureoleCorePx, aureoleEnergyFrac, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, exposureTimeSec, fNumber, fieldPSF, filterFracBandwidth, focalLengthM, ghost, mirrorPadCount, pixelResponse, pixelScaleArcsec, qeBands, readNoiseElectrons, seeingFwhmArcsec, selectableGain, skyMagArcsec2, spiderVanes, spikeMode, stackCount, timing, wavefrontRmsNm |
| jwst_nircam | apertureDiameterM, apertureShape, pixelSizeUm, stpsf, wavefrontRmsNm | BFE, aureoleCorePx, aureoleEnergyFrac, centralObstructionRatio, darkCurrentEPerSec, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, exposureTimeSec, fNumber, fieldPSF, filterFracBandwidth, focalLengthM, fullWellElectrons, gainEPerAdu, ghost, mirrorPadCount, pixelResponse, pixelScaleArcsec, qeBands, readNoiseElectrons, seeingFwhmArcsec, skyMagArcsec2, spiderVanes, spikeMode, stackCount, timing |
| jwst_miri | apertureDiameterM, apertureShape, darkCurrentEPerSec, fullWellElectrons, pixelResponse, pixelScaleArcsec, pixelSizeUm, stpsf, wavefrontRmsNm | BFE, aureoleCorePx, aureoleEnergyFrac, centralObstructionRatio, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, exposureTimeSec, fNumber, fieldPSF, filterFracBandwidth, focalLengthM, gainEPerAdu, ghost, mirrorPadCount, qeBands, readNoiseElectrons, seeingFwhmArcsec, skyMagArcsec2, spiderVanes, spikeMode, stackCount, thermal, timing |
| roman_wfi | apertureDiameterM, apertureShape, centralObstructionRatio, darkCurrentEPerSec, outerPupilRatio, pixelScaleArcsec, pixelSizeUm, readNoiseElectrons, spiderVanes, stpsf, wavefrontRmsNm | BFE, aureoleCorePx, aureoleEnergyFrac, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, exposureTimeSec, fNumber, fieldPSF, filterFracBandwidth, focalLengthM, fullWellElectrons, gainEPerAdu, ghost, mirrorPadCount, pixelResponse, qeBands, seeingFwhmArcsec, skyMagArcsec2, spikeMode, stackCount |
| euclid_vis | apertureDiameterM, centralObstructionRatio, exposureTimeSec, focalLengthM, fullWellElectrons, gainEPerAdu, pixelSizeUm, readNoiseElectrons, stackCount | BFE, apertureShape, aureoleCorePx, aureoleEnergyFrac, darkCurrentEPerSec, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, fNumber, fieldPSF, filterFracBandwidth, ghost, mirrorPadCount, pixelResponse, pixelScaleArcsec, qeBands, seeingFwhmArcsec, skyMagArcsec2, spiderVanes, spikeMode, wavefrontRmsNm |
| galex_uv | apertureDiameterM, centralObstructionRatio, focalLengthM, pixelScaleArcsec, pulseResponse, readNoiseElectrons | BFE, apertureShape, aureoleCorePx, aureoleEnergyFrac, darkCurrentEPerSec, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, exposureTimeSec, fNumber, fieldPSF, filterFracBandwidth, fullWellElectrons, gainEPerAdu, ghost, mirrorPadCount, pixelResponse, pixelSizeUm, qeBands, seeingFwhmArcsec, skyMagArcsec2, spiderVanes, spikeMode, stackCount, wavefrontRmsNm |
| decals_decam | apertureDiameterM, chargeShiftPerElectron, darkCurrentEPerSec, focalLengthM, fullWellElectrons, pixelSizeUm | BFE, apertureShape, aureoleCorePx, aureoleEnergyFrac, centralObstructionRatio, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, exposureTimeSec, fNumber, fieldPSF, filterFracBandwidth, gainEPerAdu, ghost, mirrorPadCount, pixelResponse, pixelScaleArcsec, qeBands, readNoiseElectrons, seeingFwhmArcsec, skyMagArcsec2, spiderVanes, spikeMode, stackCount, wavefrontRmsNm |
| sdss_2p5m | apertureDiameterM, centralObstructionRatio, exposureTimeSec, fullWellElectrons, gainEPerAdu, pixelSizeUm, seeingFwhmArcsec | BFE, apertureShape, aureoleBeta, aureoleCorePx, aureoleEnergyFrac, aureoleOuterArcsec, darkCurrentEPerSec, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, fNumber, fieldPSF, filterFracBandwidth, focalLengthM, ghost, mirrorPadCount, pixelResponse, pixelScaleArcsec, qeBands, readNoiseElectrons, skyMagArcsec2, spiderVanes, spikeMode, stackCount, vignetting, wavefrontRmsNm |
| amateur_cmos | apertureDiameterM, darkCurrentEPerSec, focalLengthM, fullWellElectrons, pixelSizeUm, readNoiseElectrons | BFE, apertureShape, aureoleCorePx, aureoleEnergyFrac, centralObstructionRatio, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, exposureTimeSec, fNumber, fieldPSF, filterFracBandwidth, gainEPerAdu, ghost, mirrorPadCount, pixelResponse, pixelScaleArcsec, qeBands, seeingFwhmArcsec, skyMagArcsec2, spiderVanes, spikeMode, stackCount, wavefrontRmsNm |
| human_eye | focalLengthM, pixelScaleArcsec, pixelSizeUm, wavefrontRmsNm | BFE, apertureDiameterM, apertureShape, aureoleCorePx, aureoleEnergyFrac, centralObstructionRatio, darkCurrentEPerSec, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, exposureTimeSec, fNumber, fieldPSF, filterFracBandwidth, fullWellElectrons, gainEPerAdu, ghost, mirrorPadCount, pixelResponse, qeBands, readNoiseElectrons, seeingFwhmArcsec, skyMagArcsec2, spiderVanes, spikeMode, stackCount, timing |
| jwst_nircam_lw | apertureDiameterM, apertureShape, pixelSizeUm, stpsf, wavefrontRmsNm | BFE, aureoleCorePx, aureoleEnergyFrac, centralObstructionRatio, darkCurrentEPerSec, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, exposureTimeSec, fNumber, fieldPSF, filterFracBandwidth, focalLengthM, fullWellElectrons, gainEPerAdu, ghost, mirrorPadCount, pixelResponse, pixelScaleArcsec, qeBands, readNoiseElectrons, seeingFwhmArcsec, skyMagArcsec2, spiderVanes, spikeMode, stackCount, timing |
| ps1_gpc1 | apertureDiameterM, collectingAreaM2, exposureTimeSec, focalLengthM, gainEPerAdu, pixelSizeUm, readNoiseElectrons, seeingFwhmArcsec | BFE, apertureShape, aureoleCorePx, aureoleEnergyFrac, centralObstructionRatio, darkCurrentEPerSec, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, fNumber, fieldPSF, filterFracBandwidth, fullWellElectrons, ghost, mirrorPadCount, pixelResponse, pixelScaleArcsec, qeBands, rotatingSpider, skyMagArcsec2, spiderVanes, spikeMode, stackCount, wavefrontRmsNm |
| subaru_hsc | apertureDiameterM, darkCurrentEPerSec, focalLengthM, fullWellElectrons, gainEPerAdu, pixelSizeUm, readNoiseElectrons | BFE, apertureShape, aureoleCorePx, aureoleEnergyFrac, centralObstructionRatio, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, exposureTimeSec, fNumber, fieldPSF, filterFracBandwidth, ghost, mirrorPadCount, pixelResponse, pixelScaleArcsec, qeBands, rotatingSpider, seeingFwhmArcsec, skyMagArcsec2, spiderVanes, spikeMode, stackCount, wavefrontRmsNm |
| vst_omegacam | apertureDiameterM, darkCurrentEPerSec, fullWellElectrons, gainEPerAdu, pixelScaleArcsec, pixelSizeUm, stackCount | BFE, apertureShape, aureoleCorePx, aureoleEnergyFrac, centralObstructionRatio, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, exposureTimeSec, fNumber, fieldPSF, filterFracBandwidth, focalLengthM, ghost, mirrorPadCount, pixelResponse, qeBands, readNoiseElectrons, rotatingSpider, seeingFwhmArcsec, skyMagArcsec2, spiderVanes, spikeMode, wavefrontRmsNm |
| cfht_megacam | apertureDiameterM, darkCurrentEPerSec, fullWellElectrons, gainEPerAdu, pixelScaleArcsec, pixelSizeUm, readNoiseElectrons | BFE, apertureShape, aureoleCorePx, aureoleEnergyFrac, centralObstructionRatio, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, exposureTimeSec, fNumber, fieldPSF, filterFracBandwidth, focalLengthM, ghost, mirrorPadCount, pixelResponse, qeBands, seeingFwhmArcsec, skyMagArcsec2, spiderVanes, spikeMode, stackCount, wavefrontRmsNm |
| rubin_lsstcam | apertureDiameterM, centralObstructionRatio, darkCurrentEPerSec, exposureTimeSec, outerPupilRatio, pixelScaleArcsec, pixelSizeUm, seeingFwhmArcsec, spiderVanes | BFE, apertureShape, aureoleCorePx, aureoleEnergyFrac, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, fNumber, fieldPSF, filterFracBandwidth, focalLengthM, fullWellElectrons, gainEPerAdu, ghost, mirrorPadCount, pixelResponse, qeBands, readNoiseElectrons, rotatingSpider, skyMagArcsec2, spikeMode, stackCount, wavefrontRmsNm |
| vista_vircam | apertureDiameterM, centralObstructionRatio, darkCurrentEPerSec, focalLengthM, gainEPerAdu, pixelSizeUm, readNoiseElectrons, seeingFwhmArcsec | BFE, apertureShape, aureoleCorePx, aureoleEnergyFrac, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, exposureTimeSec, fNumber, fieldPSF, filterFracBandwidth, fullWellElectrons, ghost, mirrorPadCount, pixelResponse, pixelScaleArcsec, qeBands, rotatingSpider, skyMagArcsec2, spiderVanes, spikeMode, stackCount, wavefrontRmsNm |
| ukirt_wfcam | apertureDiameterM, exposureTimeSec, fullWellElectrons, gainEPerAdu, pixelScaleArcsec, pixelSizeUm, seeingFwhmArcsec | BFE, apertureShape, aureoleCorePx, aureoleEnergyFrac, centralObstructionRatio, darkCurrentEPerSec, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, fNumber, fieldPSF, filterFracBandwidth, focalLengthM, ghost, mirrorPadCount, pixelResponse, qeBands, readNoiseElectrons, skyMagArcsec2, spiderVanes, spikeMode, stackCount, wavefrontRmsNm |
| twomass_camera | apertureDiameterM, fullWellElectrons, gainEPerAdu, pixelScaleArcsec, pixelSizeUm, readNoiseElectrons, stackCount | BFE, apertureShape, aureoleCorePx, aureoleEnergyFrac, centralObstructionRatio, darkCurrentEPerSec, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, exposureTimeSec, fNumber, fieldPSF, filterFracBandwidth, focalLengthM, ghost, mirrorPadCount, pixelResponse, qeBands, seeingFwhmArcsec, skyMagArcsec2, spiderVanes, spikeMode, wavefrontRmsNm |
| hst_wfc3_uvis | apertureDiameterM, centralObstructionRatio, darkCurrentEPerSec, gainEPerAdu, pixelScaleArcsec, pixelSizeUm | BFE, apertureShape, aureoleCorePx, aureoleEnergyFrac, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, exposureTimeSec, fNumber, fieldPSF, filterFracBandwidth, focalLengthM, fullWellElectrons, ghost, mirrorPadCount, pixelResponse, qeBands, readNoiseElectrons, seeingFwhmArcsec, skyMagArcsec2, spiderVanes, spikeMode, stackCount, timing, wavefrontRmsNm |
| hst_wfc3_ir | apertureDiameterM, darkCurrentEPerSec, fullWellElectrons, gainEPerAdu, pixelScaleArcsec, pixelSizeUm | BFE, apertureShape, aureoleCorePx, aureoleEnergyFrac, centralObstructionRatio, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, exposureTimeSec, fNumber, fieldPSF, filterFracBandwidth, focalLengthM, ghost, mirrorPadCount, outerPupilRatio, pixelResponse, qeBands, readNoiseElectrons, seeingFwhmArcsec, skyMagArcsec2, spiderVanes, spikeMode, stackCount, wavefrontRmsNm |
| euclid_nisp_p | apertureDiameterM, centralObstructionRatio, darkCurrentEPerSec, exposureTimeSec, pixelScaleArcsec, pixelSizeUm, stackCount | BFE, apertureShape, aureoleCorePx, aureoleEnergyFrac, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, fNumber, fieldPSF, filterFracBandwidth, focalLengthM, fullWellElectrons, gainEPerAdu, ghost, mirrorPadCount, pixelResponse, qeBands, readNoiseElectrons, seeingFwhmArcsec, skyMagArcsec2, spiderVanes, spikeMode, wavefrontRmsNm |
| spitzer_irac | apertureDiameterM, centralObstructionRatio, fullWellElectrons, pixelScaleArcsec | BFE, apertureShape, aureoleCorePx, aureoleEnergyFrac, darkCurrentEPerSec, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, exposureTimeSec, fNumber, fieldPSF, filterFracBandwidth, focalLengthM, gainEPerAdu, ghost, mirrorPadCount, pixelResponse, pixelSizeUm, qeBands, readNoiseElectrons, seeingFwhmArcsec, skyMagArcsec2, spiderVanes, spikeMode, stackCount, timing, wavefrontRmsNm |
| spitzer_mips24 | apertureDiameterM, centralObstructionRatio, darkCurrentEPerSec, focalLengthM, fullWellElectrons, gainEPerAdu, pixelScaleArcsec, readNoiseElectrons | BFE, apertureShape, aureoleCorePx, aureoleEnergyFrac, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, exposureTimeSec, fNumber, fieldPSF, filterFracBandwidth, ghost, mirrorPadCount, pixelResponse, pixelSizeUm, qeBands, seeingFwhmArcsec, skyMagArcsec2, spiderVanes, spikeMode, stackCount, wavefrontRmsNm |
| wise | apertureDiameterM, exposureTimeSec, pixelScaleArcsec, pixelSizeUm | BFE, apertureShape, aureoleCorePx, aureoleEnergyFrac, centralObstructionRatio, darkCurrentEPerSec, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, fNumber, fieldPSF, filterFracBandwidth, focalLengthM, fullWellElectrons, gainEPerAdu, ghost, mirrorPadCount, pixelResponse, qeBands, readNoiseElectrons, seeingFwhmArcsec, skyMagArcsec2, spiderVanes, spikeMode, stackCount, wavefrontRmsNm |
| herschel_pacs_phot | apertureDiameterM | BFE, apertureShape, aureoleCorePx, aureoleEnergyFrac, centralObstructionRatio, darkCurrentEPerSec, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, exposureTimeSec, fNumber, fieldPSF, filterFracBandwidth, focalLengthM, fullWellElectrons, gainEPerAdu, ghost, mirrorPadCount, pixelResponse, pixelScaleArcsec, pixelSizeUm, qeBands, readNoiseElectrons, seeingFwhmArcsec, skyMagArcsec2, spiderVanes, spikeMode, stackCount, wavefrontRmsNm |
| herschel_spire_phot | apertureDiameterM | BFE, apertureShape, aureoleCorePx, aureoleEnergyFrac, centralObstructionRatio, darkCurrentEPerSec, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, exposureTimeSec, fNumber, fieldPSF, filterFracBandwidth, focalLengthM, fullWellElectrons, gainEPerAdu, ghost, mirrorPadCount, outerPupilRatio, pixelResponse, pixelScaleArcsec, pixelSizeUm, qeBands, readNoiseElectrons, seeingFwhmArcsec, skyMagArcsec2, spiderVanes, spikeMode, stackCount, wavefrontRmsNm |
| gaia_astro_photometer | exposureTimeSec, focalLengthM, fullWellElectrons | BFE, apertureDiameterM, apertureShape, aureoleCorePx, aureoleEnergyFrac, centralObstructionRatio, darkCurrentEPerSec, detectorType, distortion, enableRealisticOptics, enableSaturationBleed, fNumber, fieldPSF, filterFracBandwidth, gainEPerAdu, ghost, mirrorPadCount, pixelResponse, pixelScaleArcsec, pixelSizeUm, qeBands, readNoiseElectrons, seeingFwhmArcsec, skyMagArcsec2, spiderVanes, spikeMode, stackCount, wavefrontRmsNm |

### hardware

| Device | Sourced parameters at reference configuration | UNVERIFIED parameters |
|---|---|---|
| prime1000 | — | MTF, aberrationUm, bladeShape, blades, distortion, fRange, flare, focalMm, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| fd50 | blades, fRange, focalMm | MTF, aberrationUm, bladeShape, distortion, flare, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| sx116 | — | MTF, aberrationUm, bladeShape, blades, distortion, fRange, flare, focalMm, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| ae1 | bulb, formatMm, meterEv, shutterS | k |
| sx70 | — | bulb, formatMm, k, leak, shutterS, spread |
| p600_116 | — | MTF, aberrationUm, bladeShape, blades, distortion, fRange, flare, focalMm, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| p600 | — | bulb, formatMm, k, leak, shutterS, spread |
| itype_102 | focalMm | MTF, aberrationUm, bladeShape, blades, distortion, fRange, flare, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| polaroid_now | — | bulb, formatMm, k, leak, shutterS, spread |
| spectra_125 | — | MTF, aberrationUm, bladeShape, blades, distortion, fRange, flare, focalMm, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| spectra | — | bulb, formatMm, k, leak, shutterS, spread |
| go_51 | fRange, focalMm, stops | MTF, aberrationUm, bladeShape, blades, distortion, flare, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| polaroid_go | shutterS | bulb, formatMm, k, leak, spread |
| instax_mini_60 | focalMm | MTF, aberrationUm, bladeShape, blades, distortion, fRange, flare, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| instax_mini12 | shutterS | bulb, formatMm, k, leak, spread |
| instax_wide_95 | focalMm | MTF, aberrationUm, bladeShape, blades, distortion, fRange, flare, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| instax_wide300 | shutterS | bulb, formatMm, k, leak, spread |
| instax_sq_66 | focalMm | MTF, aberrationUm, bladeShape, blades, distortion, fRange, flare, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| instax_sq1 | shutterS | bulb, formatMm, k, leak, spread |
| lomo_instant_27 | fRange, stops | MTF, aberrationUm, bladeShape, blades, distortion, flare, focalMm, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| lomo_instant | shutterS | bulb, formatMm, k, leak, spread |
| land_114 | — | MTF, aberrationUm, bladeShape, blades, distortion, fRange, flare, focalMm, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| land_114f45 | — | MTF, aberrationUm, bladeShape, blades, distortion, fRange, flare, focalMm, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| land_195 | — | bulb, formatMm, k, shutterS, spread |
| land_250 | — | bulb, formatMm, k, shutterS, spread |
| lf_150 | focalMm | MTF, aberrationUm, bladeShape, blades, distortion, fRange, flare, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| lf_90 | fRange, focalMm | MTF, aberrationUm, bladeShape, blades, distortion, flare, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| lf_135 | — | MTF, aberrationUm, bladeShape, blades, distortion, fRange, flare, focalMm, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| lf_210 | focalMm | MTF, aberrationUm, bladeShape, blades, distortion, fRange, flare, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| lf_545 | — | bulb, formatMm, k, shutterS |
| lf_545_neg | — | bulb, formatMm, k, shutterS |
| lf_550 | — | bulb, formatMm, k, shutterS |
| lf_300 | — | MTF, aberrationUm, bladeShape, blades, distortion, fRange, flare, focalMm, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| lf_240 | — | MTF, aberrationUm, bladeShape, blades, distortion, fRange, flare, focalMm, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| lf_360 | — | MTF, aberrationUm, bladeShape, blades, distortion, fRange, flare, focalMm, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| lf_480 | fRange, focalMm | MTF, aberrationUm, bladeShape, blades, distortion, flare, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| fuji_600 | focalMm | MTF, aberrationUm, bladeShape, blades, distortion, fRange, flare, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| museum_1980 | — | MTF, aberrationUm, bladeShape, blades, distortion, fRange, flare, focalMm, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| lf_8x10 | — | bulb, formatMm, k, shutterS, spread |
| p20x24 | — | bulb, formatMm, k, shutterS, spread |
| p40x80 | — | bulb, formatMm, k, shutterS, spread |
| holga_60 | fRange, focalMm, stops | MTF, aberrationUm, bladeShape, blades, distortion, flare, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| holga | bulb, shutterS | formatMm, k, leak |
| diana_75 | fRange, focalMm, stops | MTF, aberrationUm, bladeShape, blades, distortion, flare, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| diana | shutterS | bulb, formatMm, k, leak |
| lca_32 | fRange, focalMm | MTF, aberrationUm, bladeShape, blades, distortion, flare, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| lca | bulb, shutterS | formatMm, k, leak |
| pentax_50 | — | MTF, aberrationUm, bladeShape, blades, distortion, fRange, flare, focalMm, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| k1000_aged | — | bulb, formatMm, k, leak, shutterS |
| ae1_aged | bulb, formatMm, meterEv, shutterS | k, leak |
| imax30 | focalMm | MTF, aberrationUm, bladeShape, blades, distortion, fRange, flare, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| imax40 | focalMm | MTF, aberrationUm, bladeShape, blades, distortion, fRange, flare, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| imax50 | focalMm | MTF, aberrationUm, bladeShape, blades, distortion, fRange, flare, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| imax80 | focalMm | MTF, aberrationUm, bladeShape, blades, distortion, fRange, flare, focusShiftUm, lateralUm, mechanicalEv, reflectance, transmission |
| imax65 | — | bulb, formatMm, k, meterEv, shutterS |
