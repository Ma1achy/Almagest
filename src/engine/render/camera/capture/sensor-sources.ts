import type { PhysicalCameraPresetId } from '../../../../makers/cosmos/galaxy/spectrum/instrument-ids.gen';
import type { SensorProvenance } from './records';

export const ESTIMATED_SENSOR_SOURCES: SensorProvenance = {
  readNoise: 'estimated',
  fullWell: 'estimated',
  qe: 'estimated',
  filters: 'estimated',
};

export const IDEAL_SENSOR_SOURCES: SensorProvenance = {
  readNoise: 'ideal noiseless reference (0 e-)',
  fullWell: 'ideal unlimited reference',
  qe: 'ideal flat reference (1.0)',
  filters: 'ideal top-hat visible reference',
};

// source: data/instruments/registry.json (SVO Filter Profile Service and cited observatory handbooks)
export const PRESET_SENSOR_SOURCES: Readonly<Record<Exclude<PhysicalCameraPresetId, 'human_eye'>, SensorProvenance>> = {
  alexa65: ESTIMATED_SENSOR_SOURCES,
  ideal_space: IDEAL_SENSOR_SOURCES,
  amateur_cmos: ESTIMATED_SENSOR_SOURCES,
  hst_acs: {
    readNoise: 'STScI ACS Instrument Handbook Table 3.1 (3.75-5.65 e-)',
    fullWell: 'STScI ACS Instrument Handbook Sec. 4.3.1 & Table 3.1 (~77,400 +/- 5,000 e-)',
    qe: 'estimated',
    filters: 'SVO FPS HST/ACS_WFC (STScI stsynphot Appendix B)',
  },
  hst_wfc3_uvis: {
    readNoise: 'STScI WFC3 Instrument Handbook Table 5.1 (3.1-3.2 e-)',
    fullWell: 'STScI WFC3 Instrument Handbook Table 5.1 (63,000-72,000 e-)',
    qe: 'STScI WFC3 Instrument Handbook Table 5.1',
    filters: 'SVO FPS HST/WFC3_UVIS2 (STScI WFC3 throughputs)',
  },
  hst_wfc3_ir: {
    readNoise: 'STScI WFC3 Instrument Handbook Table 5.1 & Sec. 5.7.3 (12.0 e- 16-read / 20.2-21.4 e- CDS)',
    fullWell: 'STScI WFC3 Instrument Handbook Table 5.1 (77,900 e- mean saturation)',
    qe: 'STScI WFC3 Instrument Handbook Table 5.1',
    filters: 'SVO FPS HST/WFC3_IR (STScI WFC3 throughputs)',
  },
  jwst_nircam: {
    readNoise: 'STScI JWST JDox NIRCam Detector Performance Table 1',
    fullWell: 'STScI JWST JDox NIRCam Detector Performance Table 1 (SW 105,750 e-)',
    qe: 'STScI JWST JDox NIRCam Detector Performance Table 1 & Fig. 1',
    filters: 'SVO FPS JWST/NIRCam (STScI JDox NIRCam Filters)',
  },
  jwst_nircam_lw: {
    readNoise: 'STScI JWST JDox NIRCam Detector Performance Table 1',
    fullWell: 'STScI JWST JDox NIRCam Detector Performance Table 1 (LW 83,300 e-)',
    qe: 'STScI JWST JDox NIRCam Detector Performance Table 1 & Fig. 1',
    filters: 'SVO FPS JWST/NIRCam (STScI JDox NIRCam Filters)',
  },
  jwst_miri: {
    readNoise: 'STScI JWST JDox MIRI Detector Overview Table 1 (~14 e- CDS)',
    fullWell: 'STScI JWST JDox MIRI Detector Performance Table 1 (~200,000 e-)',
    qe: 'Rieke et al. 2015 PASP 127, 665 (STScI JDox MIRI Detector Performance)',
    filters: 'SVO FPS JWST/MIRI (STScI JDox MIRI Filters and Dispersers)',
  },
  roman_wfi: {
    readNoise: 'NASA GSFC Roman WFI Technical Parameters (WFI Total Noise median 5.58 e-)',
    fullWell: 'estimated',
    qe: 'NASA GSFC Roman WFI Technical Parameters (per-SCA QE tables)',
    filters: 'SVO FPS Roman/WFI (NASA GSFC Roman WFI Technical Parameters)',
  },
  euclid_vis: {
    readNoise: 'Euclid Collaboration / Cropper et al. 2024 (arXiv:2405.13492) Sec. 6.1.2 (4.5 e-)',
    fullWell: 'Euclid Collaboration / Cropper et al. 2024 (arXiv:2405.13492) Sec. 6 (175,000 e-)',
    qe: 'Euclid Collaboration / Cropper et al. 2024 (arXiv:2405.13491) Sec. 3.4',
    filters: 'SVO FPS Euclid/VIS.vis (ESA Euclid MDB)',
  },
  euclid_nisp_p: {
    readNoise: 'Euclid Collaboration / Jahnke et al. 2024 (arXiv:2405.13493) Table 3 (5.6-6.7 e-)',
    fullWell: 'estimated',
    qe: 'Euclid Collaboration / Jahnke et al. 2024 (arXiv:2405.13493) Table 3',
    filters: 'SVO FPS Euclid/NISP (ESA Euclid NISP-PHOTO-PASSBANDS-V1)',
  },
  galex_uv: {
    readNoise: 'Morrissey et al. 2007 (arXiv:0706.0755) Sec. 2 (MCP photon counter, 0 e-)',
    fullWell: 'estimated',
    qe: 'Martin et al. 2005 (arXiv:astro-ph/0411302) Sec. 2.1 (12% FUV peak QE)',
    filters: 'SVO FPS GALEX (Morrissey et al. 2007 post-launch response curves)',
  },
  decals_decam: {
    readNoise: 'Flaugher et al. 2015 (arXiv:1504.02900) Sec. 5.5 (6-9 e-)',
    fullWell: 'Flaugher et al. 2015 (arXiv:1504.02900) Table 7 & Sec. 4 (>170,000 e-)',
    qe: 'Flaugher et al. 2015 (arXiv:1504.02900) Table 7 & Fig. 20',
    filters: 'SVO FPS CTIO/DECam (NOAO CTIO DECam)',
  },
  sdss_2p5m: {
    readNoise: 'SDSS DR7 Imaging Camera Documentation (<5 e-/px)',
    fullWell: 'Gunn et al. 1998 (arXiv:astro-ph/9809085) CCD section (~300,000 e-, u ~200,000 e-)',
    qe: 'estimated',
    filters: 'SVO FPS SLOAN/SDSS (SDSS DR7 Imager)',
  },
  ps1_gpc1: {
    readNoise: 'Chambers et al. 2016 (arXiv:1612.05560) Table 3 (8 e-)',
    fullWell: 'Waters et al. 2016 (arXiv:1612.05245) & Chambers et al. 2016 Table 3',
    qe: 'estimated',
    filters: 'SVO FPS PAN-STARRS/PS1 (IfA PS1 filters)',
  },
  subaru_hsc: {
    readNoise: 'Miyazaki et al. 2018 PASJ 70, S1 Table 7 & arXiv:1704.05858 Table 1 (4.5 e-)',
    fullWell: 'Miyazaki et al. 2018 PASJ 70, S1 Table 7 (180,000 e-)',
    qe: 'Miyazaki et al. 2018 PASJ 70, S1 Table 7 (-100 C)',
    filters: 'SVO FPS Subaru/HSC (NAOJ HSC sensitivity)',
  },
  vst_omegacam: {
    readNoise: 'ESO OmegaCAM User Manual VST-MAN-OCM-23100-3110 Table 1 (5-7 e-)',
    fullWell: 'ESO OmegaCAM User Manual VST-MAN-OCM-23100-3110 Table 1 & Sec. 2 (200,000 e-)',
    qe: 'estimated',
    filters: 'SVO FPS Paranal/OmegaCAM (ESO OmegaCAM)',
  },
  cfht_megacam: {
    readNoise: 'CFHT MegaPrime General Information (~5 e-/px)',
    fullWell: 'CFHT MegaPrime General Information (150,000 e-)',
    qe: 'estimated',
    filters: 'SVO FPS CFHT/MegaCam (CADC MegaPipe)',
  },
  rubin_lsstcam: {
    readNoise: 'Vera C. Rubin Observatory lsst/obs_lsst policy/lsstCam raft YAMLs',
    fullWell: 'Vera C. Rubin Observatory lsst/obs_lsst policy/lsstCam raft YAMLs',
    qe: 'estimated',
    filters: 'SVO FPS LSST/LSST (lsst/throughputs baseline)',
  },
  vista_vircam: {
    readNoise: 'Sutherland et al. 2015 (arXiv:1409.4780) Sec. 7.6-7.7 (24 e- rms)',
    fullWell: 'ESO VIRCAM User Manual VIS-MAN-ESO-06000-0002 p.13 (110,000-180,000 e-)',
    qe: 'Sutherland et al. 2015 (arXiv:1409.4780) Sec. 7.6',
    filters: 'SVO FPS Paranal/VISTA (ESO VISTA)',
  },
  ukirt_wfcam: {
    readNoise: 'Casali et al. 2007 (arXiv:astro-ph/0603608) Sec. 3 (~30 e- CDS, ~20 e- NDR)',
    fullWell: 'UKIRT WFCAM Science Arrays Table 2.1 (186,000 e-)',
    qe: 'estimated',
    filters: 'SVO FPS UKIRT/UKIDSS (Hewett et al. 2006 MNRAS 367, 454)',
  },
  twomass_camera: {
    readNoise: '2MASS All-Sky Data Release Explanatory Supplement Sec. III.1b.ii (40 e-)',
    fullWell: '2MASS All-Sky Data Release Explanatory Supplement Sec. III.1b.ii (400,000 e-)',
    qe: 'estimated',
    filters: 'SVO FPS 2MASS (2MASS Explanatory Supplement Sec. VI.4a)',
  },
  spitzer_irac: {
    readNoise: 'estimated',
    fullWell: 'estimated',
    qe: 'estimated',
    filters: 'SVO FPS Spitzer/IRAC (SSC IRAC spectral response)',
  },
  spitzer_mips24: {
    readNoise: 'estimated',
    fullWell: 'estimated',
    qe: 'estimated',
    filters: 'SVO FPS Spitzer/MIPS (SSC MIPS spectral response)',
  },
  wise: {
    readNoise: 'estimated',
    fullWell: 'estimated',
    qe: 'estimated',
    filters: 'SVO FPS WISE (WISE Explanatory Supplement Sec. 4.3g)',
  },
  herschel_pacs_phot: {
    readNoise: 'estimated',
    fullWell: 'estimated',
    qe: 'estimated',
    filters: 'SVO FPS Herschel/PACS (NHSC PACS FilterCurves)',
  },
  herschel_spire_phot: {
    readNoise: 'estimated',
    fullWell: 'estimated',
    qe: 'estimated',
    filters: 'SVO FPS Herschel/SPIRE (ESA HSA SPIRE-P filter curves)',
  },
  gaia_astro_photometer: {
    readNoise: 'estimated',
    fullWell: 'Gaia Collaboration / Prusti et al. 2016 (arXiv:1609.04153) Sec. 3.3.2 (~190,000 e-)',
    qe: 'estimated',
    filters: 'SVO FPS GAIA/GAIA3 (ESA Gaia EDR3 passbands)',
  },
};

export const RADIO_VLA_SENSOR_SOURCES: SensorProvenance = {
  readNoise: 'NRAO VLA Observational Status Summary (Sensitivity Eq. 1, thermal radiometer noise)',
  fullWell: 'estimated',
  qe: 'estimated',
  filters: 'NRAO VLA Observational Status Summary (L-band 1.4 GHz continuum)',
};

export const XRAY_CHANDRA_SENSOR_SOURCES: SensorProvenance = {
  readNoise: 'estimated',
  fullWell: 'estimated',
  qe: 'estimated',
  filters: 'Chandra Proposers Observatory Guide Ch. 6 (ACIS 0.5-1.2, 1.2-2.0, 2.0-7.0 keV bands)',
};
