// The engine's settings: scenes, presets, defaults, sizes. Ordinary source, edited here.
// Only the cameras, bands and survey presets are written by `npm run generate:instruments`, from data/instruments.

import type { DebugOverlayConfig, ObsState, ProceduralGalaxyParams } from '../makers/galaxy/types';
import type { GalaxyScenarioSpec } from '../makers/galaxy/presets';
import type { Gz2ArchetypeRecord } from '../makers/galaxy/from-votes-photometric';
import type { PhysicalCameraConfig, AutoExposureConfig } from './camera/camera-optics';
import type { SurveyPresetConfig, RegisteredBandInfo } from '../makers/galaxy/spectra';
export type ProceduralDefaults = typeof import('../makers/galaxy/procedural_defaults.json');
export type CorePresetId = "spiral" | "barred" | "flocculent" | "clumpy_vdi" | "edge_on" | "quenched_s0" | "elliptical" | "tidal_shells" | "antennae_merger" | "cartwheel_ring" | "polar_ring" | "jellyfish_rps" | "dwarf_irr" | "einstein_lens" | "ring12";
export type QualityTierId = "desktop_96k" | "laptop_32k" | "ultra_180k";
export type SurveyPresetId = "alexa65_rgb" | "hst_true_halpha" | "jwst_feast_rgb" | "roman_fornax_rgb" | "phangs_jwst" | "sdss_opt" | "jwst_nircam" | "jwst_miri" | "galex_uv" | "euclid_ero" | "roman_wfi" | "nir_roman_jwst" | "legacy_grz" | "des_gri" | "ps1_gri" | "hsc_gri" | "kids_gri" | "cfht_gri" | "lsst_gri" | "sdss_gri" | "euclid_vis_y_h" | "hst_acs_bvi" | "phangs_hst" | "hst_wfc3ir" | "jwst_nircam_short" | "jwst_nircam_long" | "jwst_nircam_sw_lw" | "phangs_miri" | "roman_wfi_3band" | "spitzer_irac" | "wise" | "galex" | "twomass" | "vista_yjks" | "gaia" | "herschel_pacs_spire" | "ps1_yig" | "wise_press" | "custom_bands" | "custom_lambda";
export type PhysicalCameraPresetId = "alexa65" | "ideal_space" | "hst_acs" | "jwst_nircam" | "jwst_miri" | "roman_wfi" | "euclid_vis" | "galex_uv" | "decals_decam" | "sdss_2p5m" | "amateur_cmos" | "human_eye" | "jwst_nircam_lw" | "ps1_gpc1" | "subaru_hsc" | "vst_omegacam" | "cfht_megacam" | "rubin_lsstcam" | "vista_vircam" | "ukirt_wfcam" | "twomass_camera" | "hst_wfc3_uvis" | "hst_wfc3_ir" | "euclid_nisp_p" | "spitzer_irac" | "spitzer_mips24" | "wise" | "herschel_pacs_phot" | "herschel_spire_phot" | "gaia_astro_photometer";
export const PRESETS: Record<CorePresetId, ProceduralGalaxyParams> = {
  "spiral": {
    "seed": 628,
    "nStellar": 8400,
    "nDustEmit": 4600,
    "nFgStars": 0,
    "bulge": 0.13,
    "bulgeSize": 0.12,
    "bulgeFlat": 0.78,
    "sersicN": 1.55,
    "thick": 0.1,
    "halo": 0.05,
    "arms": 2,
    "pitchDeg": 17.5,
    "armStrength": 0.86,
    "armWidth": 0.28,
    "flocc": 0.24,
    "bar": 0.12,
    "barLen": 0.55,
    "barAngleDeg": 22,
    "ring": 0,
    "ringR": 1.05,
    "nRings": 1,
    "dust": 0.72,
    "knots": 0.84,
    "intrinsicLum1e6LsunR": 24000,
    "photometricLit": true,
    "scaffoldOnly": false,
    "unrestricted": false,
    "qualityTier": "desktop_96k"
  },
  "barred": {
    "seed": 1300,
    "nStellar": 8400,
    "nDustEmit": 4600,
    "nFgStars": 0,
    "bulge": 0.16,
    "bulgeSize": 0.06,
    "bulgeFlat": 0.72,
    "sersicN": 1.1,
    "thick": 0.1,
    "halo": 0.05,
    "arms": 2,
    "pitchDeg": 16,
    "armStrength": 0.84,
    "armWidth": 0.26,
    "flocc": 0.16,
    "bar": 0.92,
    "barLen": 1.18,
    "barAngleDeg": 24,
    "ring": 0.58,
    "ringR": 1.22,
    "nRings": 1,
    "dust": 0.76,
    "knots": 0.74,
    "intrinsicLum1e6LsunR": 24000,
    "photometricLit": true,
    "scaffoldOnly": false,
    "unrestricted": false,
    "qualityTier": "desktop_96k",
    "bpPseudobulge": 0.65
  },
  "flocculent": {
    "seed": 4414,
    "nStellar": 8400,
    "nDustEmit": 4600,
    "nFgStars": 0,
    "bulge": 0.16,
    "bulgeSize": 0.24,
    "bulgeFlat": 0.8,
    "sersicN": 1.8,
    "thick": 0.12,
    "halo": 0.06,
    "arms": 5,
    "pitchDeg": 24,
    "armStrength": 0.76,
    "armWidth": 0.36,
    "flocc": 0.78,
    "bar": 0,
    "barLen": 0.8,
    "barAngleDeg": 0,
    "ring": 0,
    "ringR": 1,
    "nRings": 1,
    "dust": 0.82,
    "knots": 0.88,
    "intrinsicLum1e6LsunR": 23500,
    "photometricLit": true,
    "scaffoldOnly": false,
    "unrestricted": false,
    "qualityTier": "desktop_96k"
  },
  "clumpy_vdi": {
    "seed": 2020,
    "nStellar": 8400,
    "nDustEmit": 4600,
    "nFgStars": 0,
    "bulge": 0.12,
    "bulgeSize": 0.22,
    "bulgeFlat": 0.85,
    "sersicN": 1.4,
    "thick": 0.22,
    "halo": 0.08,
    "arms": 3,
    "pitchDeg": 28,
    "armStrength": 0.58,
    "armWidth": 0.44,
    "flocc": 0.88,
    "bar": 0,
    "barLen": 0.6,
    "barAngleDeg": 0,
    "ring": 0.25,
    "ringR": 1.15,
    "nRings": 1,
    "dust": 0.78,
    "knots": 0.96,
    "intrinsicLum1e6LsunR": 28000,
    "photometricLit": true,
    "scaffoldOnly": false,
    "unrestricted": false,
    "qualityTier": "desktop_96k",
    "clumpVdi": 0.92,
    "lopsidedM1": 0.25
  },
  "edge_on": {
    "seed": 891,
    "nStellar": 8400,
    "nDustEmit": 4600,
    "nFgStars": 0,
    "bulge": 0.3,
    "bulgeSize": 0.32,
    "bulgeFlat": 0.72,
    "sersicN": 2.6,
    "thick": 0.1,
    "halo": 0.08,
    "arms": 2,
    "pitchDeg": 17,
    "armStrength": 0.78,
    "armWidth": 0.3,
    "flocc": 0.24,
    "bar": 0.45,
    "barLen": 0.88,
    "barAngleDeg": 18,
    "ring": 0.15,
    "ringR": 1.1,
    "nRings": 1,
    "dust": 1.05,
    "knots": 0.65,
    "intrinsicLum1e6LsunR": 26000,
    "photometricLit": true,
    "scaffoldOnly": false,
    "unrestricted": false,
    "qualityTier": "desktop_96k",
    "bpPseudobulge": 0.72,
    "warpStrength": 0.48,
    "warpAngleDeg": 18
  },
  "quenched_s0": {
    "seed": 3115,
    "nStellar": 8400,
    "nDustEmit": 2070,
    "nFgStars": 0,
    "bulge": 0.48,
    "bulgeSize": 0.38,
    "bulgeFlat": 0.74,
    "sersicN": 3.2,
    "thick": 0.13,
    "halo": 0.09,
    "arms": 2,
    "pitchDeg": 12,
    "armStrength": 0.32,
    "armWidth": 0.28,
    "flocc": 0.1,
    "bar": 0.42,
    "barLen": 0.92,
    "barAngleDeg": 30,
    "ring": 0.72,
    "ringR": 1.65,
    "nRings": 1,
    "dust": 0.28,
    "knots": 0.32,
    "intrinsicLum1e6LsunR": 25000,
    "photometricLit": true,
    "scaffoldOnly": false,
    "unrestricted": false,
    "qualityTier": "desktop_96k",
    "quenchRadius": 1.48,
    "agnStrength": 0.78,
    "agnConeDeg": 30
  },
  "elliptical": {
    "seed": 87,
    "nStellar": 8400,
    "nDustEmit": 0,
    "nFgStars": 0,
    "bulge": 0.86,
    "bulgeSize": 0.58,
    "bulgeFlat": 0.78,
    "sersicN": 4,
    "thick": 0.2,
    "halo": 0.14,
    "arms": 0,
    "pitchDeg": 18,
    "armStrength": 0,
    "armWidth": 0.35,
    "flocc": 0,
    "bar": 0,
    "barLen": 0.8,
    "barAngleDeg": 0,
    "ring": 0,
    "ringR": 1,
    "nRings": 1,
    "dust": 0,
    "knots": 0,
    "intrinsicLum1e6LsunR": 28000,
    "photometricLit": true,
    "scaffoldOnly": false,
    "unrestricted": false,
    "qualityTier": "desktop_96k",
    "gcSwarm": 0.88
  },
  "tidal_shells": {
    "seed": 474,
    "nStellar": 8400,
    "nDustEmit": 1380,
    "nFgStars": 0,
    "bulge": 0.68,
    "bulgeSize": 0.44,
    "bulgeFlat": 0.82,
    "sersicN": 3.5,
    "thick": 0.15,
    "halo": 0.12,
    "arms": 0,
    "pitchDeg": 16,
    "armStrength": 0,
    "armWidth": 0.3,
    "flocc": 0,
    "bar": 0,
    "barLen": 0.7,
    "barAngleDeg": 0,
    "ring": 0,
    "ringR": 1,
    "nRings": 1,
    "dust": 0.22,
    "knots": 0.08,
    "intrinsicLum1e6LsunR": 27000,
    "photometricLit": true,
    "scaffoldOnly": false,
    "unrestricted": false,
    "qualityTier": "desktop_96k",
    "tidalShells": 0.96,
    "shellTime": 68,
    "shellAxisDeg": 28,
    "streamStrength": 0.24,
    "streamCount": 1,
    "gcSwarm": 0.55
  },
  "antennae_merger": {
    "seed": 4038,
    "nStellar": 8400,
    "nDustEmit": 4600,
    "nFgStars": 0,
    "bulge": 0.24,
    "bulgeSize": 0.26,
    "bulgeFlat": 0.78,
    "sersicN": 2.3,
    "thick": 0.1,
    "halo": 0.08,
    "arms": 2,
    "pitchDeg": 20,
    "armStrength": 0.84,
    "armWidth": 0.3,
    "flocc": 0.34,
    "bar": 0.18,
    "barLen": 0.68,
    "barAngleDeg": 15,
    "ring": 0,
    "ringR": 1,
    "nRings": 1,
    "dust": 0.92,
    "knots": 0.95,
    "intrinsicLum1e6LsunR": 31000,
    "photometricLit": true,
    "scaffoldOnly": false,
    "unrestricted": false,
    "qualityTier": "desktop_96k",
    "mergerActive": true,
    "mTime": 10,
    "mergerMassRatio": 0.96,
    "mPeri": 1.05,
    "mStage": 3.55,
    "mSpin1": 38,
    "mSpin2": 44,
    "mNode1Deg": -32,
    "mNode2Deg": 148,
    "mTilt": 16,
    "mEcc": 0.98,
    "mFriction": 0.36,
    "mType1": "spiral",
    "mType2": "spiral",
    "mArms1": 2,
    "mArms2": 2
  },
  "cartwheel_ring": {
    "seed": 350,
    "nStellar": 8400,
    "nDustEmit": 4600,
    "nFgStars": 0,
    "bulge": 0.26,
    "bulgeSize": 0.24,
    "bulgeFlat": 0.8,
    "sersicN": 2.4,
    "thick": 0.09,
    "halo": 0.05,
    "arms": 0,
    "pitchDeg": 18,
    "armStrength": 0,
    "armWidth": 0.3,
    "flocc": 0.2,
    "bar": 0,
    "barLen": 0.6,
    "barAngleDeg": 0,
    "ring": 0.65,
    "ringR": 0.58,
    "nRings": 1,
    "dust": 0.58,
    "knots": 0.88,
    "intrinsicLum1e6LsunR": 27000,
    "photometricLit": true,
    "scaffoldOnly": false,
    "unrestricted": false,
    "qualityTier": "desktop_96k",
    "collisionalRing": 0.96
  },
  "polar_ring": {
    "seed": 4650,
    "nStellar": 8400,
    "nDustEmit": 4600,
    "nFgStars": 0,
    "bulge": 0.56,
    "bulgeSize": 0.34,
    "bulgeFlat": 0.62,
    "sersicN": 2.9,
    "thick": 0.1,
    "halo": 0.06,
    "arms": 0,
    "pitchDeg": 16,
    "armStrength": 0,
    "armWidth": 0.3,
    "flocc": 0.15,
    "bar": 0.25,
    "barLen": 0.75,
    "barAngleDeg": 0,
    "ring": 0,
    "ringR": 1,
    "nRings": 1,
    "dust": 0.68,
    "knots": 0.62,
    "intrinsicLum1e6LsunR": 24000,
    "photometricLit": true,
    "scaffoldOnly": false,
    "unrestricted": false,
    "qualityTier": "desktop_96k",
    "polarRing": 0.95,
    "polarTiltDeg": 84,
    "quenchRadius": 1.2
  },
  "jellyfish_rps": {
    "seed": 100,
    "nStellar": 8400,
    "nDustEmit": 4600,
    "nFgStars": 0,
    "bulge": 0.22,
    "bulgeSize": 0.26,
    "bulgeFlat": 0.78,
    "sersicN": 2.1,
    "thick": 0.11,
    "halo": 0.05,
    "arms": 2,
    "pitchDeg": 19,
    "armStrength": 0.76,
    "armWidth": 0.32,
    "flocc": 0.34,
    "bar": 0.15,
    "barLen": 0.65,
    "barAngleDeg": 10,
    "ring": 0,
    "ringR": 1,
    "nRings": 1,
    "dust": 0.72,
    "knots": 0.92,
    "intrinsicLum1e6LsunR": 25500,
    "photometricLit": true,
    "scaffoldOnly": false,
    "unrestricted": false,
    "qualityTier": "desktop_96k",
    "ramPressure": 0.94,
    "ramAngleDeg": 32
  },
  "dwarf_irr": {
    "seed": 1613,
    "nStellar": 8400,
    "nDustEmit": 2760,
    "nFgStars": 0,
    "bulge": 0.02,
    "bulgeSize": 0.2,
    "bulgeFlat": 0.85,
    "sersicN": 1.1,
    "thick": 0.18,
    "halo": 0.04,
    "arms": 1,
    "pitchDeg": 32,
    "armStrength": 0.42,
    "armWidth": 0.48,
    "flocc": 0.92,
    "bar": 0.35,
    "barLen": 0.72,
    "barAngleDeg": 35,
    "ring": 0,
    "ringR": 1,
    "nRings": 1,
    "dust": 0.34,
    "knots": 0.9,
    "intrinsicLum1e6LsunR": 15000,
    "photometricLit": true,
    "scaffoldOnly": false,
    "unrestricted": false,
    "qualityTier": "desktop_96k",
    "lopsidedM1": 0.58,
    "clumpVdi": 0.42
  },
  "einstein_lens": {
    "seed": 757,
    "nStellar": 8400,
    "nDustEmit": 0,
    "nFgStars": 0,
    "bulge": 0.84,
    "bulgeSize": 0.46,
    "bulgeFlat": 0.76,
    "sersicN": 4,
    "thick": 0.18,
    "halo": 0.16,
    "arms": 0,
    "pitchDeg": 18,
    "armStrength": 0,
    "armWidth": 0.35,
    "flocc": 0,
    "bar": 0,
    "barLen": 0.8,
    "barAngleDeg": 0,
    "ring": 0,
    "ringR": 1,
    "nRings": 1,
    "dust": 0,
    "knots": 0,
    "intrinsicLum1e6LsunR": 25000,
    "photometricLit": true,
    "scaffoldOnly": false,
    "unrestricted": false,
    "qualityTier": "desktop_96k",
    "gcSwarm": 0.75
  },
  "ring12": {
    "seed": 777,
    "nStellar": 8400,
    "nDustEmit": 4600,
    "nFgStars": 0,
    "bulge": 0.22,
    "bulgeSize": 0.25,
    "bulgeFlat": 0.82,
    "sersicN": 2.2,
    "thick": 0.09,
    "halo": 0.05,
    "arms": 12,
    "pitchDeg": 14,
    "armStrength": 0.88,
    "armWidth": 0.22,
    "flocc": 0.18,
    "bar": 0.75,
    "barLen": 1.15,
    "barAngleDeg": 20,
    "ring": 0.88,
    "ringR": 1.35,
    "nRings": 3,
    "dust": 0.65,
    "knots": 0.78,
    "intrinsicLum1e6LsunR": 26000,
    "photometricLit": true,
    "scaffoldOnly": false,
    "unrestricted": true,
    "qualityTier": "desktop_96k"
  }
};
type ScenarioRecipe = Omit<GalaxyScenarioSpec, 'params'> & {
  base: 'galaxy' | 'elliptical' | 'merger'; preset?: CorePresetId;
  params: Partial<ProceduralGalaxyParams>;
};
export const SCENARIO_RECIPES: readonly ScenarioRecipe[] = [
  {
    "id": "spiral",
    "originName": "Grand design",
    "family": "galaxies",
    "label": "Grand design (M51-like)",
    "params": {
      "seed": 628,
      "arms": 2,
      "pitchDeg": 17.5,
      "armStrength": 0.86,
      "dust": 0.74,
      "knots": 0.84
    },
    "camera": {
      "inclDeg": 26,
      "azDeg": 18,
      "paDeg": 0,
      "zoom": 1.15
    },
    "obsPatch": {},
    "base": "galaxy"
  },
  {
    "id": "barred",
    "originName": "Barred spiral",
    "family": "galaxies",
    "label": "Barred spiral (bar-lane shocks)",
    "params": {
      "seed": 1300,
      "bar": 0.92,
      "barLen": 1.18,
      "ring": 0.42,
      "ringR": 1.24,
      "bpPseudobulge": 0.65
    },
    "camera": {
      "inclDeg": 34,
      "azDeg": 42,
      "paDeg": 0,
      "zoom": 1.14
    },
    "obsPatch": {},
    "base": "galaxy",
    "preset": "barred"
  },
  {
    "id": "flocculent",
    "originName": "Flocculent",
    "family": "galaxies",
    "label": "Flocculent (NGC 4414)",
    "params": {
      "seed": 4414,
      "arms": 5,
      "pitchDeg": 25,
      "armWidth": 0.44,
      "flocc": 0.88,
      "armStrength": 0.58,
      "bulge": 0.14
    },
    "camera": {
      "inclDeg": 32,
      "azDeg": 28,
      "paDeg": 0,
      "zoom": 1.16
    },
    "obsPatch": {},
    "base": "galaxy",
    "preset": "flocculent"
  },
  {
    "id": "hand_drawn_arms",
    "originName": "Hand-drawn arms",
    "family": "galaxies",
    "label": "Hand-drawn arms (3-Arm Crisp Filament Spiral)",
    "params": {
      "seed": 5457,
      "arms": 3,
      "pitchDeg": 14,
      "armStrength": 0.9,
      "armWidth": 0.22,
      "flocc": 0.14,
      "vary": 0.72,
      "dust": 0.78,
      "knots": 0.58
    },
    "camera": {
      "inclDeg": 28,
      "azDeg": 24,
      "paDeg": 15,
      "zoom": 1.14
    },
    "obsPatch": {},
    "base": "galaxy"
  },
  {
    "id": "tightly_wound",
    "originName": "Tightly wound",
    "family": "galaxies",
    "label": "Tightly wound (3-Arm Sa, 9° Pitch)",
    "params": {
      "seed": 488,
      "arms": 3,
      "pitchDeg": 9,
      "armWidth": 0.24,
      "armStrength": 0.78,
      "bulge": 0.34,
      "bulgeSize": 0.34,
      "sersicN": 2.9,
      "dust": 0.58,
      "knots": 0.48
    },
    "camera": {
      "inclDeg": 30,
      "azDeg": 16,
      "paDeg": 0,
      "zoom": 1.14
    },
    "obsPatch": {},
    "base": "galaxy"
  },
  {
    "id": "loose_open_arms",
    "originName": "Loose, open arms",
    "family": "galaxies",
    "label": "Loose, open arms (Late Sc/Sd, 36° Pitch)",
    "params": {
      "seed": 300,
      "arms": 2,
      "pitchDeg": 36,
      "armWidth": 0.3,
      "armStrength": 0.84,
      "bulge": 0.06,
      "bulgeSize": 0.18,
      "sersicN": 1.3,
      "dust": 0.66,
      "knots": 0.88
    },
    "camera": {
      "inclDeg": 26,
      "azDeg": 12,
      "paDeg": 22,
      "zoom": 1.08
    },
    "obsPatch": {},
    "base": "galaxy"
  },
  {
    "id": "ringed",
    "originName": "Ringed",
    "family": "galaxies",
    "label": "Ringed (Inner + Outer R1/R2 OLR Rings)",
    "params": {
      "seed": 1291,
      "arms": 0,
      "armStrength": 0,
      "ring": 0.92,
      "ringR": 1.28,
      "bar": 0.68,
      "barLen": 1.08,
      "bulge": 0.32,
      "bulgeSize": 0.3,
      "sersicN": 2.7,
      "dust": 0.38,
      "knots": 0.52
    },
    "camera": {
      "inclDeg": 24,
      "azDeg": 20,
      "paDeg": 0,
      "zoom": 1.04
    },
    "obsPatch": {},
    "base": "galaxy"
  },
  {
    "id": "disc_no_arms",
    "originName": "Disc, no arms",
    "family": "galaxies",
    "label": "Disc, no arms (Smooth Lenticular S0)",
    "params": {
      "seed": 5866,
      "arms": 0,
      "armStrength": 0,
      "bulge": 0.44,
      "bulgeSize": 0.38,
      "sersicN": 3.1,
      "halo": 0.12,
      "dust": 0.14,
      "nDustEmit": 1150,
      "knots": 0.04,
      "quenchRadius": 3.5
    },
    "camera": {
      "inclDeg": 48,
      "azDeg": 20,
      "paDeg": 12,
      "zoom": 1.15
    },
    "obsPatch": {},
    "base": "galaxy"
  },
  {
    "id": "elliptical",
    "originName": "Smooth, round",
    "family": "galaxies",
    "label": "Smooth, round (15-Shell MGE E0/E1 + GCs)",
    "params": {
      "seed": 87,
      "bulgeSize": 0.18,
      "bulgeFlat": 0.94,
      "prolate": false,
      "sersicN": 4,
      "halo": 0,
      "gcSwarm": 0.85,
    },
    "camera": {
      "inclDeg": 22,
      "azDeg": 12,
      "paDeg": 0,
      "zoom": 0.76
    },
    "obsPatch": {},
    "base": "elliptical"
  },
  {
    "id": "cigar_shaped",
    "originName": "Cigar-shaped",
    "family": "galaxies",
    "label": "Cigar-shaped (Prolate E6/E7 Spindle)",
    "params": {
      "seed": 3115,
      "bulgeFlat": 0.36,
      "prolate": true,
      "boxyA4": 0.035,
      "isophoteTwistDeg": 8,
      "sersicN": 3.8,
      "halo": 0.1,
      "gcSwarm": 0.5,
    },
    "camera": {
      "inclDeg": 86,
      "azDeg": 8,
      "paDeg": 24,
      "zoom": 1.12
    },
    "obsPatch": {},
    "base": "elliptical"
  },
  {
    "id": "edge_on",
    "originName": "Edge-on with dust",
    "family": "galaxies",
    "label": "Edge-on with dust (NGC 4565-like)",
    "params": {
      "seed": 891,
      "thick": 0.085,
      "dust": 1.08,
      "bpPseudobulge": 0.72,
      "warpStrength": 0.38
    },
    "camera": {
      "inclDeg": 87.5,
      "azDeg": 22,
      "paDeg": 0,
      "zoom": 1.24
    },
    "obsPatch": {},
    "base": "galaxy",
    "preset": "edge_on"
  },
  {
    "id": "merger_parallel_tails",
    "originName": "Merger: parallel tails",
    "family": "mergers",
    "label": "Merger: parallel tails (major merger, straight tidal tails)",
    "params": {
      "seed": 4676,
      "mergerMassRatio": 0.92,
      "mPeri": 1.05,
      "mStage": 2.35,
      "mSpin1": 14,
      "mSpin2": 22,
      "mNode1Deg": 12,
      "mNode2Deg": 168,
      "mTilt": 12,
      "mEcc": 1,
      "mFriction": 0.3
    },
    "camera": {
      "inclDeg": 74,
      "azDeg": 16,
      "paDeg": 108,
      "zoom": 0.94
    },
    "obsPatch": {},
    "base": "merger"
  },
  {
    "id": "antennae_merger",
    "originName": "Merger: long tails",
    "family": "mergers",
    "label": "Merger: long tails (Antennae NGC 4038/39)",
    "params": {
      "seed": 4038,
      "mergerMassRatio": 0.96,
      "mPeri": 1.05,
      "mStage": 3.55,
      "mSpin1": 38,
      "mSpin2": 44,
      "mNode1Deg": -32,
      "mNode2Deg": 148,
      "mTilt": 16,
      "mEcc": 0.98,
      "mFriction": 0.36
    },
    "camera": {
      "inclDeg": 26,
      "azDeg": 14,
      "paDeg": 28,
      "zoom": 0.88
    },
    "obsPatch": {},
    "base": "merger"
  },
  {
    "id": "merger_minor",
    "originName": "Merger: minor, a stream",
    "family": "mergers",
    "label": "Merger: minor, a stream (1:6 Bound Satellite Bridge & Stream)",
    "params": {
      "seed": 5194,
      "mergerMassRatio": 0.18,
      "mPeri": 1.02,
      "mStage": 2.15,
      "mSpin1": 18,
      "mSpin2": 32,
      "mNode1Deg": -20,
      "mNode2Deg": 140,
      "mTilt": 22,
      "mEcc": 0.64,
      "mFriction": 0.42
    },
    "camera": {
      "inclDeg": 28,
      "azDeg": 15,
      "paDeg": 10,
      "zoom": 0.96
    },
    "obsPatch": {},
    "base": "merger"
  },
  {
    "id": "merger_spiral_elliptical",
    "originName": "Merger: spiral meets elliptical",
    "family": "mergers",
    "label": "Merger: spiral meets elliptical (Mixed Encounter)",
    "params": {
      "seed": 7252,
      "mergerMassRatio": 0.72,
      "mPeri": 1.02,
      "mStage": 2.25,
      "mSpin1": 20,
      "mSpin2": 40,
      "mNode1Deg": -24,
      "mNode2Deg": 145,
      "mType1": "spiral",
      "mArms1": 2,
      "mType2": "elliptical",
      "mTilt": 20,
      "mEcc": 0.94,
      "mFriction": 0.38
    },
    "camera": {
      "inclDeg": 34,
      "azDeg": 22,
      "paDeg": 18,
      "zoom": 0.94
    },
    "obsPatch": {},
    "base": "merger"
  },
  {
    "id": "merger_dry",
    "originName": "Merger: dry (two ellipticals)",
    "family": "mergers",
    "label": "Merger: dry (Two Red Ellipticals, Zero Gas)",
    "params": {
      "seed": 6166,
      "mergerMassRatio": 0.82,
      "mPeri": 0.92,
      "mStage": 2.45,
      "mType1": "elliptical",
      "mType2": "elliptical",
      "mFriction": 0.48,
      "mTilt": 30,
      "mEcc": 0.92,
      "dust": 0,
      "nDustEmit": 0,
      "knots": 0,
      "bulge": 0.9,
      "gcSwarm": 0.75
    },
    "camera": {
      "inclDeg": 38,
      "azDeg": 18,
      "paDeg": 25,
      "zoom": 0.98
    },
    "obsPatch": {},
    "base": "merger"
  },
  {
    "id": "merger_polar",
    "originName": "Merger: polar collision",
    "family": "mergers",
    "label": "Merger: polar collision (85° Orthogonal Plunge)",
    "params": {
      "seed": 2685,
      "mergerMassRatio": 0.55,
      "mPeri": 0.96,
      "mStage": 2.05,
      "mSpin1": 12,
      "mSpin2": 86,
      "mNode1Deg": 0,
      "mNode2Deg": 90,
      "mArms1": 2,
      "mTilt": 78,
      "mEcc": 0.94,
      "mFriction": 0.36
    },
    "camera": {
      "inclDeg": 40,
      "azDeg": 28,
      "paDeg": 15,
      "zoom": 0.92
    },
    "obsPatch": {},
    "base": "merger"
  },
  {
    "id": "merger_three_arm",
    "originName": "Merger: three-armed pair",
    "family": "mergers",
    "label": "Merger: three-armed pair (Barred + m=3 Pair)",
    "params": {
      "seed": 5426,
      "mergerMassRatio": 0.9,
      "mPeri": 1.15,
      "mStage": 2,
      "mSpin1": 22,
      "mSpin2": 36,
      "mNode1Deg": -18,
      "mNode2Deg": 162,
      "mArms1": 3,
      "mArms2": 3,
      "mBar1": 1,
      "mEcc": 0.96,
      "mFriction": 0.34
    },
    "camera": {
      "inclDeg": 32,
      "azDeg": 20,
      "paDeg": 30,
      "zoom": 0.94
    },
    "obsPatch": {},
    "base": "merger"
  },
  {
    "id": "merger_coalescing",
    "originName": "Merger: coalescing",
    "family": "mergers",
    "label": "Merger: coalescing (NGC 7252 Remnant + Dual Tidal Loops)",
    "params": {
      "seed": 3921,
      "mergerMassRatio": 0.84,
      "mPeri": 0.95,
      "mStage": 5.65,
      "mSpin1": 24,
      "mSpin2": 34,
      "mNode1Deg": -26,
      "mNode2Deg": 154,
      "mTilt": 18,
      "mEcc": 0.94,
      "mFriction": 0.68
    },
    "camera": {
      "inclDeg": 34,
      "azDeg": 24,
      "paDeg": 55,
      "zoom": 0.92
    },
    "obsPatch": {},
    "base": "merger"
  },
  {
    "id": "sketches_torn_apart",
    "originName": "Sketches, torn apart",
    "family": "mergers",
    "label": "Sketches, torn apart (Violent Tidal Shredding)",
    "params": {
      "seed": 2207,
      "mergerMassRatio": 0.92,
      "mPeri": 0.92,
      "mStage": 3.15,
      "mSpin1": 18,
      "mSpin2": 28,
      "mNode1Deg": -22,
      "mNode2Deg": 158,
      "mTilt": 16,
      "mEcc": 0.96,
      "mFriction": 0.38,
      "clumpVdi": 0.55
    },
    "camera": {
      "inclDeg": 30,
      "azDeg": 14,
      "paDeg": 88,
      "zoom": 0.9
    },
    "obsPatch": {},
    "base": "merger"
  },
  {
    "id": "einstein_lens",
    "originName": "Lens: Einstein ring",
    "family": "lenses",
    "label": "Lens: Einstein ring (Cosmic Horseshoe / SLACS)",
    "params": {
      "seed": 757,
      "bulgeFlat": 0.85,
      "sersicN": 4,
      "bulgeSize": 0.58
    },
    "camera": {
      "inclDeg": 35,
      "azDeg": 10,
      "paDeg": 0,
      "zoom": 1.12
    },
    "obsPatch": {
      "enableLensing": true,
      "lensMode": "single",
      "einsteinRadius": 1.55,
      "lensAxisRatioQ": 0.86,
      "lensCoreRadius": 0.004,
      "shearGamma": 0.02,
      "enableLensedSource": true,
      "sourceOffsetX": 0.008,
      "sourceOffsetY": 0.005,
      "sourceScale": 0.14,
      "sourceRedshiftZ": 1.85
    },
    "base": "elliptical"
  },
  {
    "id": "lens_einstein_cross",
    "originName": "Lens: Einstein cross (quasar)",
    "family": "lenses",
    "label": "Lens: Einstein cross (Q2237+0305 Quasar + Fermat Delay)",
    "params": {
      "seed": 2237,
      "bulgeFlat": 0.72,
      "sersicN": 4,
      "bulgeSize": 0.54,
      "mTime": 10
    },
    "camera": {
      "inclDeg": 42,
      "azDeg": 15,
      "paDeg": 18,
      "zoom": 1.18
    },
    "obsPatch": {
      "enableLensing": true,
      "lensMode": "quasar_cross",
      "einsteinRadius": 1.48,
      "lensAxisRatioQ": 0.7,
      "lensCoreRadius": 0.003,
      "shearGamma": 0.032,
      "enableLensedSource": true,
      "sourceOffsetX": 0.022,
      "sourceOffsetY": 0.018,
      "sourceScale": 0.1,
      "sourceRedshiftZ": 1.69
    },
    "base": "elliptical"
  },
  {
    "id": "lens_cluster",
    "originName": "Lens: galaxy cluster",
    "family": "lenses",
    "label": "Lens: galaxy cluster (SMACS 0723 Multi-Halo Arcs)",
    "params": {
      "seed": 723,
      "bulgeFlat": 0.74,
      "sersicN": 5,
      "bulgeSize": 0.72,
      "coreBreak": 0.35,
      "halo": 0.3,
      "gcSwarm": 0.95
    },
    "camera": {
      "inclDeg": 38,
      "azDeg": 12,
      "paDeg": 10,
      "zoom": 0.94
    },
    "obsPatch": {
      "enableLensing": true,
      "lensMode": "cluster",
      "einsteinRadius": 1.42,
      "lensAxisRatioQ": 0.74,
      "lensCoreRadius": 0.012,
      "shearGamma": 0.035,
      "enableLensedSource": true,
      "sourceOffsetX": 0.04,
      "sourceOffsetY": -0.02,
      "sourceScale": 0.16,
      "sourceRedshiftZ": 2.25,
      "deepFieldDensity": 0.95
    },
    "base": "elliptical"
  },
  {
    "id": "lens_double_ring",
    "originName": "Lens: double Einstein ring",
    "family": "lenses",
    "label": "Lens: double Einstein ring (SDSS J0946+1006)",
    "params": {
      "seed": 946,
      "bulgeFlat": 0.9,
      "sersicN": 4,
      "bulgeSize": 0.56
    },
    "camera": {
      "inclDeg": 28,
      "azDeg": 14,
      "paDeg": 0,
      "zoom": 1.12
    },
    "obsPatch": {
      "enableLensing": true,
      "lensMode": "double_ring",
      "einsteinRadius": 1.52,
      "lensAxisRatioQ": 0.9,
      "lensCoreRadius": 0.004,
      "shearGamma": 0.012,
      "enableLensedSource": true,
      "sourceOffsetX": 0.01,
      "sourceOffsetY": 0.006,
      "sourceScale": 0.12,
      "sourceRedshiftZ": 2.04
    },
    "base": "elliptical"
  },
  {
    "id": "lens_giant_arc",
    "originName": "Lens: giant arc",
    "family": "lenses",
    "label": "Lens: giant arc (Cusp Caustic Tangential Arc)",
    "params": {
      "seed": 370,
      "bulgeFlat": 0.75,
      "sersicN": 4.1,
      "bulgeSize": 0.58
    },
    "camera": {
      "inclDeg": 38,
      "azDeg": 16,
      "paDeg": 8,
      "zoom": 1.08
    },
    "obsPatch": {
      "enableLensing": true,
      "lensMode": "single",
      "einsteinRadius": 1.72,
      "lensAxisRatioQ": 0.74,
      "lensCoreRadius": 0.005,
      "shearGamma": 0.052,
      "enableLensedSource": true,
      "sourceOffsetX": 0.11,
      "sourceOffsetY": 0.18,
      "sourceScale": 0.15,
      "sourceRedshiftZ": 1.95
    },
    "base": "elliptical"
  },
  {
    "id": "lens_quad",
    "originName": "Lens: a quad",
    "family": "lenses",
    "label": "Lens: a quad (4-Image Fold/Cusp Configuration)",
    "params": {
      "seed": 1115,
      "bulgeFlat": 0.68,
      "sersicN": 4,
      "bulgeSize": 0.52
    },
    "camera": {
      "inclDeg": 44,
      "azDeg": 18,
      "paDeg": 12,
      "zoom": 1.16
    },
    "obsPatch": {
      "enableLensing": true,
      "lensMode": "single",
      "einsteinRadius": 1.56,
      "lensAxisRatioQ": 0.65,
      "lensCoreRadius": 0.003,
      "shearGamma": 0.052,
      "shearPhiDeg": 10,
      "enableLensedSource": true,
      "sourceOffsetX": 0.038,
      "sourceOffsetY": 0.026,
      "sourceScale": 0.072,
      "sourceRedshiftZ": 1.78
    },
    "base": "elliptical"
  },
  {
    "id": "sketch_lensed",
    "originName": "A sketch, lensed",
    "family": "lenses",
    "label": "A sketch, lensed (Wide Grand-Design Spiral Lensed)",
    "params": {
      "seed": 1520,
      "bulgeFlat": 0.8,
      "sersicN": 4,
      "bulgeSize": 0.54
    },
    "camera": {
      "inclDeg": 36,
      "azDeg": 14,
      "paDeg": 0,
      "zoom": 1.08
    },
    "obsPatch": {
      "lensedDrawing": true,
      "enableLensing": true,
      "lensMode": "single",
      "einsteinRadius": 1.45,
      "lensAxisRatioQ": 0.8,
      "lensCoreRadius": 0.004,
      "shearGamma": 0.05,
      "enableLensedSource": true,
      "sourceOffsetX": 0.18,
      "sourceOffsetY": 0.22,
      "sourceScale": 0.34,
      "sourceRedshiftZ": 1.42
    },
    "base": "elliptical"
  },
  {
    "id": "layered_star_beside",
    "originName": "Layered: grand-design spiral",
    "family": "layered",
    "label": "Layered: grand-design spiral (NGC 1097)",
    "params": {
      "seed": 1097,
      "arms": 2,
      "pitchDeg": 16,
      "armStrength": 0.82,
      "bar": 0
    },
    "camera": {
      "inclDeg": 35,
      "azDeg": 18,
      "paDeg": 0,
      "zoom": 1.04
    },
    "obsPatch": {
    },
    "base": "galaxy"
  },
  {
    "id": "layered_barred_trail",
    "originName": "Layered: barred spiral, satellite trail",
    "family": "layered",
    "label": "Layered: barred spiral, satellite trail",
    "params": {
      "seed": 1365,
      "arms": 2,
      "pitchDeg": 20,
      "bar": 0.84,
      "barLen": 1.12,
      "bpPseudobulge": 0.55
    },
    "camera": {
      "inclDeg": 30,
      "azDeg": 24,
      "paDeg": 10,
      "zoom": 1.12
    },
    "obsPatch": {
      "artefactMode": "trail"
    },
    "base": "galaxy"
  },
  {
    "id": "layered_edge_star",
    "originName": "Layered: edge-on spiral",
    "family": "layered",
    "label": "Layered: edge-on spiral (NGC 4565)",
    "params": {
      "seed": 4565,
      "arms": 2,
      "bulge": 0.28,
      "thick": 0.09,
      "dust": 0.96
    },
    "camera": {
      "inclDeg": 86,
      "azDeg": 18,
      "paDeg": 0,
      "zoom": 1.2
    },
    "obsPatch": {
    },
    "base": "galaxy"
  },
  {
    "id": "layered_lensed_merger",
    "originName": "Layered: lensed merger",
    "family": "layered",
    "label": "Layered: lensed merger (Bimodal Two-Halo Lens)",
    "params": {
      "seed": 2936,
      "mType1": "spiral",
      "mType2": "elliptical",
      "mergerMassRatio": 0.75,
      "mStage": 1.5,
      "mPeri": 1.05
    },
    "camera": {
      "inclDeg": 36,
      "azDeg": 16,
      "paDeg": 20,
      "zoom": 0.92
    },
    "obsPatch": {
      "enableLensing": true,
      "lensMode": "single",
      "einsteinRadius": 1.22,
      "lensAxisRatioQ": 0.8,
      "enableLensedSource": true,
      "sourceOffsetX": 0.04,
      "sourceOffsetY": 0.03,
      "sourceScale": 0.14
    },
    "base": "merger"
  },
  {
    "id": "layered_ring_ghost",
    "originName": "Layered: ringed galaxy, ghost reflection",
    "family": "layered",
    "label": "Layered: ringed galaxy, ghost reflection",
    "params": {
      "seed": 4736,
      "arms": 2,
      "ring": 0.76,
      "ringR": 1.38,
      "bar": 0.42,
      "barLen": 0.95
    },
    "camera": {
      "inclDeg": 25,
      "azDeg": 15,
      "paDeg": 0,
      "zoom": 1.08
    },
    "obsPatch": {
      "artefactMode": "ghost",
    },
    "base": "galaxy"
  },
  {
    "id": "star_bright",
    "originName": "Star: bright, with spikes",
    "family": "stars_artefacts",
    "label": "Star: bright, with spikes (PSF + Pupil Rings + Bleed)",
    "params": {
      "seed": 101,
      "subjectMode": "star",
      "starSubjectBright": 1.05,
      "nDustEmit": 0
    },
    "camera": {
      "inclDeg": 25,
      "azDeg": 0,
      "paDeg": 0,
      "zoom": 1
    },
    "obsPatch": {
      "ccdBleed": 0.72,
      "deepFieldDensity": 0.45
    },
    "base": "galaxy"
  },
  {
    "id": "star_faint",
    "originName": "Star: faint",
    "family": "stars_artefacts",
    "label": "Star: faint (Unsaturated Field PSF Reference)",
    "params": {
      "seed": 102,
      "subjectMode": "star",
      "starSubjectBright": 0.24,
      "nDustEmit": 0
    },
    "camera": {
      "inclDeg": 25,
      "azDeg": 0,
      "paDeg": 0,
      "zoom": 1
    },
    "obsPatch": {
      "ccdBleed": 0,
      "deepFieldDensity": 0.55
    },
    "base": "galaxy"
  },
  {
    "id": "artefact_trail",
    "originName": "Artefact: satellite trail",
    "family": "stars_artefacts",
    "label": "Artefact: satellite trail (LEO Glinting Streak)",
    "params": {
      "seed": 201,
      "subjectMode": "artefact",
      "nDustEmit": 0
    },
    "camera": {
      "inclDeg": 25,
      "azDeg": 0,
      "paDeg": 0,
      "zoom": 1
    },
    "obsPatch": {
      "artefactMode": "trail",
      "deepFieldDensity": 0.55
    },
    "base": "galaxy"
  },
  {
    "id": "artefact_ghost",
    "originName": "Artefact: ghost reflection",
    "family": "stars_artefacts",
    "label": "Artefact: ghost reflection (Dichroic Pupil Annulus)",
    "params": {
      "seed": 202,
      "subjectMode": "artefact",
      "nDustEmit": 0
    },
    "camera": {
      "inclDeg": 25,
      "azDeg": 0,
      "paDeg": 0,
      "zoom": 1
    },
    "obsPatch": {
      "artefactMode": "ghost",
      "deepFieldDensity": 0.45
    },
    "base": "galaxy"
  },
  {
    "id": "artefact_cosmic",
    "originName": "Artefact: cosmic rays",
    "family": "stars_artefacts",
    "label": "Artefact: cosmic rays (CCD Muon & Ion Tracks)",
    "params": {
      "seed": 203,
      "subjectMode": "artefact",
      "nDustEmit": 0
    },
    "camera": {
      "inclDeg": 25,
      "azDeg": 0,
      "paDeg": 0,
      "zoom": 1
    },
    "obsPatch": {
      "artefactMode": "cosmic",
      "deepFieldDensity": 0.5
    },
    "base": "galaxy"
  },
  {
    "id": "deep_field",
    "originName": "Deep field",
    "family": "creative",
    "label": "Deep field (cD Cluster Anchor + Rich 3D HUDF/JWST Field)",
    "params": {
      "seed": 10000,
      "bulgeFlat": 0.82,
      "sersicN": 4.2,
      "bulgeSize": 0.48,
      "halo": 0.24
    },
    "camera": {
      "inclDeg": 35,
      "azDeg": 18,
      "paDeg": 0,
      "zoom": 0.86
    },
    "obsPatch": {
      "deepFieldDensity": 1.55
    },
    "base": "elliptical"
  },
  {
    "id": "radio_jet",
    "originName": "Radio jet",
    "family": "creative",
    "label": "Radio jet (M87 Relativistic Synchrotron Jet + Knots)",
    "params": {
      "seed": 4486,
      "bulgeFlat": 0.9,
      "sersicN": 4.3,
      "bulgeSize": 0.62,
      "coreBreak": 0.25,
      "jetStrength": 1,
      "jetTiltDeg": 24,
      "agnStrength": 0.42,
      "gcSwarm": 0.92
    },
    "camera": {
      "inclDeg": 64,
      "azDeg": 22,
      "paDeg": 18,
      "zoom": 0.98
    },
    "obsPatch": {
      "deepFieldDensity": 0.35
    },
    "base": "elliptical"
  },
  {
    "id": "stellar_streams",
    "originName": "Stellar streams",
    "family": "creative",
    "label": "Stellar streams (Dual 3D Küpper Tidal Halo Ribbons)",
    "params": {
      "seed": 5907,
      "bulgeFlat": 0.84,
      "sersicN": 3.6,
      "bulgeSize": 0.52,
      "streamStrength": 1,
      "streamCount": 2,
      "gcSwarm": 0.6
    },
    "camera": {
      "inclDeg": 56,
      "azDeg": 26,
      "paDeg": 0,
      "zoom": 0.86
    },
    "obsPatch": {
      "deepFieldDensity": 0.3
    },
    "base": "elliptical"
  },
  {
    "id": "dusty_spiral",
    "originName": "Dusty spiral",
    "family": "creative",
    "label": "Dusty spiral (NGC 253 / M64 Heavy Molecular Web)",
    "params": {
      "seed": 4826,
      "arms": 2,
      "pitchDeg": 20,
      "armStrength": 0.85,
      "dust": 1.32,
      "knots": 0.88,
      "bulge": 0.24
    },
    "camera": {
      "inclDeg": 44,
      "azDeg": 22,
      "paDeg": 0,
      "zoom": 1.16
    },
    "obsPatch": {},
    "base": "galaxy"
  },
  {
    "id": "hand_wobble",
    "originName": "Hand wobble",
    "family": "creative",
    "label": "Hand wobble (Asymmetric m=1 Lopsided + Warped 3-Arm)",
    "params": {
      "seed": 1058,
      "arms": 3,
      "pitchDeg": 22,
      "vary": 1.15,
      "lopsidedM1": 0.48,
      "warpStrength": 0.55,
      "flocc": 0.42,
      "knots": 0.82
    },
    "camera": {
      "inclDeg": 34,
      "azDeg": 20,
      "paDeg": 16,
      "zoom": 1.08
    },
    "obsPatch": {},
    "base": "galaxy"
  },
  {
    "id": "tidal_shells",
    "originName": "Shell galaxy",
    "family": "creative",
    "label": "Shell galaxy (NGC 474 Phase-Wrapped Caustic Ladder)",
    "params": {
      "seed": 474,
      "bulgeFlat": 0.85,
      "sersicN": 3.6,
      "bulgeSize": 0.44,
      "tidalShells": 1,
      "shellTime": 68,
      "shellAxisDeg": 28,
      "streamStrength": 0.24,
      "streamCount": 1,
      "gcSwarm": 0.55
    },
    "camera": {
      "inclDeg": 42,
      "azDeg": 18,
      "paDeg": 0,
      "zoom": 0.84
    },
    "obsPatch": {},
    "base": "elliptical"
  },
  {
    "id": "plates_slipped",
    "originName": "Plates slipped",
    "family": "creative",
    "label": "Plates slipped (Tidal Tail + Companion Perturbation)",
    "params": {
      "seed": 3190,
      "arms": 2,
      "pitchDeg": 20,
      "outerTail": 0.85,
      "companions": 0.65,
      "lopsidedM1": 0.3,
      "warpStrength": 0.35
    },
    "camera": {
      "inclDeg": 32,
      "azDeg": 18,
      "paDeg": 0,
      "zoom": 0.92
    },
    "obsPatch": {},
    "base": "galaxy"
  },
  {
    "id": "stellar_populations",
    "originName": "Stellar populations",
    "family": "creative",
    "label": "Stellar populations (Golden Bulge + Sapphire OB + Ruby H II)",
    "params": {
      "seed": 5457,
      "arms": 2,
      "pitchDeg": 22,
      "bulge": 0.28,
      "bulgeSize": 0.3,
      "armStrength": 0.9,
      "knots": 0.95,
      "dust": 0.72
    },
    "camera": {
      "inclDeg": 24,
      "azDeg": 15,
      "paDeg": 0,
      "zoom": 1.15
    },
    "obsPatch": {},
    "base": "galaxy"
  },
  {
    "id": "clumpy_vdi",
    "family": "tng50_benchmarks",
    "label": "TNG50 · High-z Clumpy VDI Disc (z ~ 2 Giant Starburst Clumps)",
    "params": {},
    "camera": {
      "inclDeg": 36,
      "azDeg": 15,
      "paDeg": 0,
      "zoom": 1.15
    },
    "obsPatch": {},
    "base": "galaxy",
    "preset": "clumpy_vdi"
  },
  {
    "id": "quenched_s0",
    "family": "tng50_benchmarks",
    "label": "TNG50 · Kinetic-AGN Quenched Lenticular S0 + Ionization Bicone",
    "params": {},
    "camera": {
      "inclDeg": 58,
      "azDeg": 24,
      "paDeg": 0,
      "zoom": 1.12
    },
    "obsPatch": {},
    "base": "galaxy",
    "preset": "quenched_s0"
  },
  {
    "id": "tng_centaurus_a",
    "family": "tng50_benchmarks",
    "label": "Benchmark · Centaurus A (NGC 5128 S-Warped Dust + Radio Jet + Shells)",
    "params": {
      "seed": 5128,
      "bulgeFlat": 0.82,
      "sersicN": 4.1,
      "bulgeSize": 0.62,
      "dust": 1.18,
      "knots": 0.32,
      "nDustEmit": 4600,
      "warpStrength": 0.55,
      "jetStrength": 0.85,
      "jetTiltDeg": 32,
      "tidalShells": 0.65,
      "shellTime": 78,
      "gcSwarm": 0.8
    },
    "camera": {
      "inclDeg": 76,
      "azDeg": 18,
      "paDeg": 28,
      "zoom": 1.02
    },
    "obsPatch": {},
    "base": "elliptical"
  },
  {
    "id": "cartwheel_ring",
    "family": "tng50_benchmarks",
    "label": "TNG50 · Collisional Ring + Wagon-Wheel Spokes (Cartwheel)",
    "params": {},
    "camera": {
      "inclDeg": 38,
      "azDeg": 25,
      "paDeg": 0,
      "zoom": 0.96
    },
    "obsPatch": {},
    "base": "galaxy",
    "preset": "cartwheel_ring"
  },
  {
    "id": "polar_ring",
    "family": "tng50_benchmarks",
    "label": "TNG50 · Orthogonal Polar-Ring S0 (NGC 4650A)",
    "params": {},
    "camera": {
      "inclDeg": 74,
      "azDeg": 28,
      "paDeg": 0,
      "zoom": 1.04
    },
    "obsPatch": {},
    "base": "galaxy",
    "preset": "polar_ring"
  },
  {
    "id": "jellyfish_rps",
    "family": "tng50_benchmarks",
    "label": "TNG50 · Ram-Pressure Jellyfish Wake (JW100 Stripped Tentacles)",
    "params": {},
    "camera": {
      "inclDeg": 46,
      "azDeg": -18,
      "paDeg": 0,
      "zoom": 0.88
    },
    "obsPatch": {},
    "base": "galaxy",
    "preset": "jellyfish_rps"
  },
  {
    "id": "dwarf_irr",
    "family": "tng50_benchmarks",
    "label": "TNG50 · Lopsided Low-Metallicity Dwarf Irregular (dIrr)",
    "params": {
      "irregularMode": 0.45
    },
    "camera": {
      "inclDeg": 34,
      "azDeg": 20,
      "paDeg": 0,
      "zoom": 1.24
    },
    "obsPatch": {},
    "base": "galaxy",
    "preset": "dwarf_irr"
  },
  {
    "id": "ring12",
    "family": "tng50_benchmarks",
    "label": "Sandbox · 12-Arm Multi-Ring Unrestricted Counterfactual",
    "params": {},
    "camera": {
      "inclDeg": 32,
      "azDeg": 20,
      "paDeg": 0,
      "zoom": 1.05
    },
    "obsPatch": {},
    "base": "galaxy",
    "preset": "ring12"
  }
];
export const LEGACY_SCENARIO_NAMES: Readonly<Record<string, string>> = {
  "layered_star_beside": "layered: spiral beside a bright star",
  "layered_edge_star": "layered: edge-on, star on top"
};
export const SCENARIO_ALIASES: Readonly<Record<string, string>> = {
  "centaurus_a": "tng_centaurus_a",
  "centaurus a": "tng_centaurus_a",
  "lens: einstein cross": "lens_einstein_cross",
  "lens: double ring": "lens_double_ring",
  "lens: double einstein ring": "lens_double_ring",
  "star: bright (spikes)": "star_bright",
  "star: bright": "star_bright"
};
export const GZ2_PEAK_VOTE_ARCHETYPES: readonly Gz2ArchetypeRecord[] = [
  {
    "id": "gz2_smooth",
    "label": "GZ2 · Smooth Round Elliptical (DR7 587739608639209641)",
    "objid": "587739608639209641",
    "ra": 215.8772,
    "dec": 28.3457,
    "seed": 658,
    "extras": {
      "q": 0.91,
      "pa": 24,
      "conc": 3.18,
      "gr": 0.94,
      "fdev": 0.96
    },
    "votesRaw": {
      "t01_smooth_or_features_a01_smooth_fraction": 0.98,
      "t01_smooth_or_features_a02_features_or_disk_fraction": 0.02,
      "t07_rounded_a16_completely_round_fraction": 0.92,
      "t07_rounded_a17_in_between_fraction": 0.08
    }
  },
  {
    "id": "gz2_spiral",
    "label": "GZ2 · Grand-Design 2-Arm Spiral (DR7 587722981742084144)",
    "objid": "587722981742084144",
    "ra": 184.5356,
    "dec": -1.0641,
    "seed": 4678,
    "extras": {
      "q": 0.84,
      "pa": 32,
      "wind": 1,
      "conc": 2.45,
      "gr": 0.56
    },
    "votesRaw": {
      "t01_smooth_or_features_a02_features_or_disk_fraction": 0.98,
      "t02_edgeon_a05_no_fraction": 0.99,
      "t03_bar_a07_no_bar_fraction": 0.92,
      "t04_spiral_a08_spiral_fraction": 0.99,
      "t05_bulge_prominence_a11_just_noticeable_fraction": 0.65,
      "t05_bulge_prominence_a12_obvious_fraction": 0.35,
      "t10_arms_winding_a29_medium_fraction": 0.78,
      "t10_arms_winding_a28_tight_fraction": 0.22,
      "t11_arms_number_a32_2_fraction": 0.96
    }
  },
  {
    "id": "gz2_barred",
    "label": "GZ2 · Strong Barred Spiral SBb (DR7 587722981750014126)",
    "objid": "587722981750014126",
    "ra": 202.7358,
    "dec": -1.1525,
    "seed": 6125,
    "extras": {
      "q": 0.79,
      "pa": 18,
      "wind": -1,
      "conc": 2.62,
      "gr": 0.66
    },
    "votesRaw": {
      "t01_smooth_or_features_a02_features_or_disk_fraction": 0.99,
      "t03_bar_a06_bar_fraction": 0.98,
      "t04_spiral_a08_spiral_fraction": 0.97,
      "t05_bulge_prominence_a12_obvious_fraction": 0.74,
      "t10_arms_winding_a29_medium_fraction": 0.72,
      "t11_arms_number_a32_2_fraction": 0.95
    }
  },
  {
    "id": "gz2_edge_on",
    "label": "GZ2 · Edge-On Boxy-Bulge Disc (DR7 587732771579953183)",
    "objid": "587732771579953183",
    "ra": 153.6757,
    "dec": 8.6011,
    "seed": 7090,
    "extras": {
      "q": 0.19,
      "pa": 42,
      "conc": 2.74,
      "gr": 0.68
    },
    "votesRaw": {
      "t01_smooth_or_features_a02_features_or_disk_fraction": 0.99,
      "t02_edgeon_a04_yes_fraction": 0.99,
      "t06_odd_a14_yes_fraction": 0.62,
      "t08_odd_feature_a38_dust_lane_fraction": 0.78,
      "t09_bulge_shape_a26_boxy_fraction": 0.68,
      "t09_bulge_shape_a25_rounded_fraction": 0.32
    }
  },
  {
    "id": "gz2_merger",
    "label": "GZ2 · Tidal Interacting Merger (DR7 587731514215432360)",
    "objid": "587731514215432360",
    "ra": 16.5832,
    "dec": 1.1393,
    "seed": 1074,
    "extras": {
      "q": 0.68,
      "pa": 28,
      "conc": 2.52,
      "gr": 0.52
    },
    "votesRaw": {
      "t01_smooth_or_features_a02_features_or_disk_fraction": 0.94,
      "t04_spiral_a08_spiral_fraction": 0.72,
      "t06_odd_a14_yes_fraction": 0.99,
      "t08_odd_feature_a24_merger_fraction": 0.96
    }
  },
  {
    "id": "gz2_ring",
    "label": "GZ2 · Resonance Ringed Galaxy (DR7 587722982285312179)",
    "objid": "587722982285312179",
    "ra": 199.114,
    "dec": -0.6791,
    "seed": 3403,
    "extras": {
      "q": 0.85,
      "pa": 12,
      "conc": 2.78,
      "gr": 0.72
    },
    "votesRaw": {
      "t01_smooth_or_features_a02_features_or_disk_fraction": 0.96,
      "t03_bar_a06_bar_fraction": 0.68,
      "t04_spiral_a08_spiral_fraction": 0.45,
      "t05_bulge_prominence_a12_obvious_fraction": 0.72,
      "t06_odd_a14_yes_fraction": 0.97,
      "t08_odd_feature_a19_ring_fraction": 0.95
    }
  },
  {
    "id": "gz2_irregular",
    "label": "GZ2 · Clumpy Blue Irregular (DR7 587732048403497138)",
    "objid": "587732048403497138",
    "ra": 130.0765,
    "dec": 40.7965,
    "seed": 8381,
    "extras": {
      "q": 0.64,
      "pa": 35,
      "conc": 2.12,
      "gr": 0.36
    },
    "votesRaw": {
      "t01_smooth_or_features_a02_features_or_disk_fraction": 0.95,
      "t04_spiral_a09_no_spiral_fraction": 0.72,
      "t05_bulge_prominence_a10_no_bulge_fraction": 0.88,
      "t06_odd_a14_yes_fraction": 0.94,
      "t08_odd_feature_a22_irregular_fraction": 0.93
    }
  },
  {
    "id": "gz2_many_arms",
    "label": "GZ2 · Multi-Arm (>4 Arms) Spiral (DR7 587729653428191602)",
    "objid": "587729653428191602",
    "ra": 258.2823,
    "dec": 29.5018,
    "seed": 2897,
    "extras": {
      "q": 0.86,
      "pa": 15,
      "wind": 1,
      "conc": 2.38,
      "gr": 0.51
    },
    "votesRaw": {
      "t01_smooth_or_features_a02_features_or_disk_fraction": 0.98,
      "t04_spiral_a08_spiral_fraction": 0.98,
      "t05_bulge_prominence_a11_just_noticeable_fraction": 0.76,
      "t10_arms_winding_a29_medium_fraction": 0.64,
      "t10_arms_winding_a30_loose_fraction": 0.36,
      "t11_arms_number_a36_more_than_4_fraction": 0.94
    }
  },
  {
    "id": "gz2_tight_arms",
    "label": "GZ2 · Tightly-Wound Sa Spiral (DR7 587725575886274642)",
    "objid": "587725575886274642",
    "ra": 256.7609,
    "dec": 64.326,
    "seed": 6994,
    "extras": {
      "q": 0.82,
      "pa": 22,
      "wind": -1,
      "conc": 2.86,
      "gr": 0.71
    },
    "votesRaw": {
      "t01_smooth_or_features_a02_features_or_disk_fraction": 0.98,
      "t04_spiral_a08_spiral_fraction": 0.98,
      "t05_bulge_prominence_a12_obvious_fraction": 0.62,
      "t05_bulge_prominence_a13_dominant_fraction": 0.38,
      "t10_arms_winding_a28_tight_fraction": 0.97,
      "t11_arms_number_a32_2_fraction": 0.82
    }
  },
  {
    "id": "gz2_loose_arms",
    "label": "GZ2 · Open Loosely-Wound Sc Spiral (DR7 587724648183234759)",
    "objid": "587724648183234759",
    "ra": 179.9344,
    "dec": -3.399,
    "seed": 7637,
    "extras": {
      "q": 0.78,
      "pa": 40,
      "wind": 1,
      "conc": 2.22,
      "gr": 0.44
    },
    "votesRaw": {
      "t01_smooth_or_features_a02_features_or_disk_fraction": 0.98,
      "t04_spiral_a08_spiral_fraction": 0.98,
      "t05_bulge_prominence_a10_no_bulge_fraction": 0.58,
      "t05_bulge_prominence_a11_just_noticeable_fraction": 0.42,
      "t10_arms_winding_a30_loose_fraction": 0.96,
      "t11_arms_number_a32_2_fraction": 0.88
    }
  }
];
export const PHYSICAL_CAMERA_PRESETS: Record<PhysicalCameraPresetId, PhysicalCameraConfig> = {
  "alexa65": {
    "apertureShape": "circular",
    "apertureDiameterM": 0.017857142857142856,
    "focalLengthM": 0.05,
    "centralObstructionRatio": 0,
    "spiderVanes": [],
    "mirrorPadCount": 0,
    "wavefrontRmsNm": 0,
    "seeingFwhmArcsec": 1.5,
    "aureoleEnergyFrac": 0.003,
    "aureoleCorePx": 4.5,
    "filterFracBandwidth": 0.22,
    "enableRealisticOptics": true,
    "spikeMode": "clean",
    "detectorType": "cmos_abg",
    "pixelSizeUm": 8.25,
    "qeBands": [
      0.45,
      0.55,
      0.4
    ],
    "gainEPerAdu": 1,
    "fullWellElectrons": 80000,
    "readNoiseElectrons": 4,
    "darkCurrentEPerSec": 0.2,
    "enableSaturationBleed": false,
    "exposureTimeSec": 0.020833333333333332,
    "stackCount": 1,
    "skyMagArcsec2": 21.8,
    "presetId": "alexa65",
    "label": "IMAX digital (Alexa 65)",
    "group": "Cinema",
    "instrument": null,
    "timing": {
      "programmable": true,
      "minSec": 0.0002314814814814815,
      "maxSec": 0.04972222222222222,
      "frameSec": 0.0000046296296296296296,
      "overheadSec": 0
    },
    "lens": {
      "fNumberRange": [
        2.8,
        22
      ],
      "exposureIndex": 800,
      "exposureIndexRange": [
        200,
        3200
      ]
    }
  },
  "ideal_space": {
    "apertureShape": "circular",
    "apertureDiameterM": 4,
    "focalLengthM": 48,
    "centralObstructionRatio": 0,
    "spiderVanes": [],
    "mirrorPadCount": 0,
    "wavefrontRmsNm": 0,
    "seeingFwhmArcsec": 0,
    "aureoleEnergyFrac": 0.018,
    "aureoleCorePx": 4.5,
    "filterFracBandwidth": 0.22,
    "enableRealisticOptics": false,
    "spikeMode": "clean",
    "detectorType": "ideal",
    "pixelSizeUm": 10,
    "qeBands": [
      1,
      1,
      1
    ],
    "gainEPerAdu": 1,
    "fullWellElectrons": 1000000000,
    "readNoiseElectrons": 0,
    "darkCurrentEPerSec": 0,
    "enableSaturationBleed": false,
    "exposureTimeSec": 300,
    "stackCount": 1,
    "skyMagArcsec2": 32,
    "presetId": "ideal_space",
    "label": "Ideal",
    "group": "Space optical",
    "instrument": null,
    "virtualCamera": true,
    "timing": {
      "programmable": true,
      "maxSec": 3600
    }
  },
  "hst_acs": {
    "apertureShape": "circular",
    "apertureDiameterM": 2.4,
    "focalLengthM": 62.4,
    "centralObstructionRatio": 0.33,
    "spiderVanes": [
      {
        "angleDeg": 45,
        "widthFrac": 0.011
      },
      {
        "angleDeg": 135,
        "widthFrac": 0.011
      }
    ],
    "mirrorPadCount": 3,
    "wavefrontRmsNm": 22,
    "seeingFwhmArcsec": 0,
    "aureoleEnergyFrac": 0.036,
    "aureoleCorePx": 5,
    "filterFracBandwidth": 0.22,
    "enableRealisticOptics": true,
    "spikeMode": "hst_4vane",
    "detectorType": "ccd",
    "pixelSizeUm": 15,
    "qeBands": [
      0.82,
      0.85,
      0.78
    ],
    "gainEPerAdu": 2,
    "fullWellElectrons": 77400,
    "readNoiseElectrons": 4.7,
    "darkCurrentEPerSec": 0.0161,
    "enableSaturationBleed": false,
    "exposureTimeSec": 500,
    "stackCount": 4,
    "skyMagArcsec2": 22.7,
    "primaryFocalLengthM": 57.6,
    "presetId": "hst_acs",
    "label": "Hubble ACS",
    "group": "Space optical",
    "instrument": "hst_acs_wfc",
    "timing": {
      "frameSec": 0.1,
      "minSec": 0.5,
      "maxSec": 3600,
      "overheadSec": 100
    },
    "selectableGain": {
      "adcMax": 65535
    },
    "pixelResponse": {
      "um": [
        0.4,
        0.55,
        0.8
      ],
      "side": [
        0.11,
        0.1,
        0.07
      ],
      "corner": [
        0.04,
        0.03,
        0.02
      ]
    }
  },
  "jwst_nircam": {
    "apertureShape": "hexagonal_18",
    "apertureDiameterM": 6.5,
    "focalLengthM": 119.76666169180646,
    "centralObstructionRatio": 0.114,
    "spiderVanes": [
      {
        "angleDeg": 90,
        "widthFrac": 0.01828769,
        "halfChord": true
      },
      {
        "angleDeg": 240,
        "widthFrac": 0.01883538,
        "halfChord": true
      },
      {
        "angleDeg": 300,
        "widthFrac": 0.01883538,
        "halfChord": true
      }
    ],
    "mirrorPadCount": 0,
    "wavefrontRmsNm": 74.23,
    "seeingFwhmArcsec": 0,
    "aureoleEnergyFrac": 0.034,
    "aureoleCorePx": 5.2,
    "filterFracBandwidth": 0.23,
    "enableRealisticOptics": true,
    "spikeMode": "jwst_6plus2",
    "detectorType": "h2rg",
    "pixelSizeUm": 18,
    "qeBands": [
      0.88,
      0.85,
      0.82
    ],
    "gainEPerAdu": 2.05,
    "fullWellElectrons": 105750,
    "readNoiseElectrons": 7.79,
    "darkCurrentEPerSec": 0.0019,
    "enableSaturationBleed": false,
    "exposureTimeSec": 310,
    "stackCount": 4,
    "skyMagArcsec2": 23.2,
    "stpsf": "NIRCam",
    "companionInstrument": "jwst_miri_imager",
    "presetId": "jwst_nircam",
    "label": "JWST NIRCam short",
    "group": "Infrared",
    "instrument": "jwst_nircam",
    "timing": {
      "frameSec": 10.737
    }
  },
  "jwst_miri": {
    "apertureShape": "hexagonal_18",
    "apertureDiameterM": 6.5,
    "focalLengthM": 46.87836505613637,
    "centralObstructionRatio": 0.114,
    "spiderVanes": [
      {
        "angleDeg": 90,
        "widthFrac": 0.01828769,
        "halfChord": true
      },
      {
        "angleDeg": 240,
        "widthFrac": 0.01883538,
        "halfChord": true
      },
      {
        "angleDeg": 300,
        "widthFrac": 0.01883538,
        "halfChord": true
      }
    ],
    "mirrorPadCount": 0,
    "wavefrontRmsNm": 101.73,
    "seeingFwhmArcsec": 0,
    "aureoleEnergyFrac": 0.042,
    "aureoleCorePx": 5.8,
    "filterFracBandwidth": 0.24,
    "enableRealisticOptics": true,
    "spikeMode": "jwst_6plus2",
    "detectorType": "si_as",
    "pixelSizeUm": 25,
    "qeBands": [
      0.68,
      0.72,
      0.7
    ],
    "gainEPerAdu": 4.4,
    "fullWellElectrons": 200000,
    "readNoiseElectrons": 14,
    "darkCurrentEPerSec": 0.2,
    "enableSaturationBleed": false,
    "exposureTimeSec": 277,
    "stackCount": 4,
    "skyMagArcsec2": 18.8,
    "stpsf": "MIRI",
    "presetId": "jwst_miri",
    "label": "JWST MIRI",
    "group": "Infrared",
    "instrument": "jwst_miri_imager",
    "pixelResponse": {
      "um": [
        1
      ],
      "side": [
        0.033
      ],
      "vertical": [
        0.024
      ],
      "corner": [
        0.013
      ]
    },
    "timing": {
      "frameSec": 2.775
    },
    "thermal": {
      "kelvin": 48,
      "emissivity": 0.04
    }
  },
  "roman_wfi": {
    "apertureShape": "circular",
    "apertureDiameterM": 2.4,
    "focalLengthM": 18.751346022454545,
    "centralObstructionRatio": 0.3085,
    "spiderVanes": [
      {
        "angleDeg": 18.48514,
        "widthFrac": 0.0305461,
        "offsetFrac": -0.1973707,
        "halfChord": true
      },
      {
        "angleDeg": 42.39032,
        "widthFrac": 0.0352752,
        "offsetFrac": 0.1581275,
        "halfChord": true
      },
      {
        "angleDeg": 137.50106,
        "widthFrac": 0.0352115,
        "offsetFrac": -0.1553868,
        "halfChord": true
      },
      {
        "angleDeg": 161.52405,
        "widthFrac": 0.0304852,
        "offsetFrac": 0.1978262,
        "halfChord": true
      },
      {
        "angleDeg": 257.37847,
        "widthFrac": 0.0308418,
        "offsetFrac": -0.176773,
        "halfChord": true
      },
      {
        "angleDeg": 282.64139,
        "widthFrac": 0.0308888,
        "offsetFrac": 0.17475,
        "halfChord": true
      }
    ],
    "mirrorPadCount": 0,
    "wavefrontRmsNm": 61.51,
    "seeingFwhmArcsec": 0,
    "aureoleEnergyFrac": 0.038,
    "aureoleCorePx": 5.4,
    "filterFracBandwidth": 0.24,
    "enableRealisticOptics": true,
    "spikeMode": "roman_6vane",
    "detectorType": "h4rg_10",
    "pixelSizeUm": 10,
    "qeBands": [
      0.88,
      0.85,
      0.85
    ],
    "gainEPerAdu": 1.5,
    "fullWellElectrons": 100000,
    "readNoiseElectrons": 5.58,
    "darkCurrentEPerSec": 0.018,
    "enableSaturationBleed": false,
    "exposureTimeSec": 146,
    "stackCount": 6,
    "skyMagArcsec2": 23,
    "outerPupilRatio": 0.969,
    "stpsf": "WFI",
    "presetId": "roman_wfi",
    "label": "Roman WFI",
    "group": "Infrared",
    "instrument": "roman_wfi",
    "pixelResponse": {
      "um": [
        1
      ],
      "side": [
        0.02
      ],
      "corner": [
        0.002
      ]
    }
  },
  "euclid_vis": {
    "apertureShape": "circular",
    "apertureDiameterM": 1.2,
    "focalLengthM": 24.87,
    "centralObstructionRatio": 0.326,
    "spiderVanes": [
      {
        "angleDeg": 0,
        "widthFrac": 0.01,
        "offsetFrac": 0.08,
        "halfChord": true
      },
      {
        "angleDeg": 120,
        "widthFrac": 0.01,
        "offsetFrac": 0.08,
        "halfChord": true
      },
      {
        "angleDeg": 240,
        "widthFrac": 0.01,
        "offsetFrac": 0.08,
        "halfChord": true
      }
    ],
    "mirrorPadCount": 0,
    "wavefrontRmsNm": 28,
    "seeingFwhmArcsec": 0,
    "aureoleEnergyFrac": 0.032,
    "aureoleCorePx": 4.8,
    "filterFracBandwidth": 0.35,
    "enableRealisticOptics": true,
    "spikeMode": "euclid_6vane",
    "detectorType": "ccd",
    "pixelSizeUm": 12,
    "qeBands": [
      0.82,
      0.82,
      0.8
    ],
    "gainEPerAdu": 3.5,
    "fullWellElectrons": 175000,
    "readNoiseElectrons": 4.5,
    "darkCurrentEPerSec": 0.001,
    "enableSaturationBleed": false,
    "exposureTimeSec": 566,
    "stackCount": 4,
    "skyMagArcsec2": 22.3,
    "presetId": "euclid_vis",
    "label": "Euclid VIS",
    "group": "Space optical",
    "instrument": "euclid_vis"
  },
  "galex_uv": {
    "apertureShape": "circular",
    "apertureDiameterM": 0.5,
    "focalLengthM": 2.9979999999999998,
    "centralObstructionRatio": 0.46,
    "spiderVanes": [
      {
        "angleDeg": 0,
        "widthFrac": 0.016
      },
      {
        "angleDeg": 60,
        "widthFrac": 0.016
      },
      {
        "angleDeg": 120,
        "widthFrac": 0.016
      }
    ],
    "mirrorPadCount": 0,
    "wavefrontRmsNm": 65,
    "seeingFwhmArcsec": 0,
    "aureoleEnergyFrac": 0.075,
    "aureoleCorePx": 6.4,
    "filterFracBandwidth": 0.26,
    "enableRealisticOptics": true,
    "spikeMode": "ground_moffat",
    "detectorType": "mcp",
    "pixelSizeUm": 21.802071239506017,
    "qeBands": [
      0.12,
      0.11,
      0.1
    ],
    "gainEPerAdu": 1,
    "fullWellElectrons": 0,
    "readNoiseElectrons": 0,
    "darkCurrentEPerSec": 0.000009,
    "enableSaturationBleed": false,
    "exposureTimeSec": 1500,
    "stackCount": 1,
    "skyMagArcsec2": 27.6,
    "presetId": "galex_uv",
    "label": "GALEX",
    "group": "Ultraviolet",
    "instrument": "galex",
    "pulseResponse": {
      "galex.fuv": {
        "first": 7,
        "widths": [
          5.58,
          5.28,
          5.42,
          4.67,
          4.69,
          4.54,
          4.5,
          4.29,
          4.15,
          4.23,
          4.29,
          4.13
        ],
        "control": "pulseFuv"
      },
      "galex.nuv": {
        "first": 8,
        "widths": [
          6.95,
          6.38,
          5.54,
          5.34,
          5.31,
          5.17,
          5.23,
          5.27,
          5.32
        ],
        "control": "pulseNuv"
      }
    }
  },
  "decals_decam": {
    "apertureShape": "circular",
    "apertureDiameterM": 4,
    "focalLengthM": 11.76,
    "centralObstructionRatio": 0.38,
    "spiderVanes": [
      {
        "angleDeg": 45,
        "widthFrac": 0.008
      },
      {
        "angleDeg": 135,
        "widthFrac": 0.008
      }
    ],
    "mirrorPadCount": 0,
    "wavefrontRmsNm": 45,
    "seeingFwhmArcsec": 1.18,
    "aureoleEnergyFrac": 0.065,
    "aureoleCorePx": 6.8,
    "filterFracBandwidth": 0.22,
    "enableRealisticOptics": true,
    "spikeMode": "ground_moffat",
    "detectorType": "ccd",
    "pixelSizeUm": 15,
    "qeBands": [
      0.85,
      0.85,
      0.78
    ],
    "gainEPerAdu": 4,
    "fullWellElectrons": 170000,
    "readNoiseElectrons": 7.5,
    "darkCurrentEPerSec": 0.0069,
    "enableSaturationBleed": true,
    "exposureTimeSec": 90,
    "stackCount": 3,
    "skyMagArcsec2": 21,
    "presetId": "decals_decam",
    "label": "DECam",
    "group": "Ground optical",
    "instrument": "ctio_blanco_decam",
    "chargeShiftPerElectron": [
      1.4e-7,
      1e-7
    ]
  },
  "sdss_2p5m": {
    "apertureShape": "circular",
    "apertureDiameterM": 2.5,
    "focalLengthM": 12.5,
    "centralObstructionRatio": 0.52,
    "spiderVanes": [
      {
        "angleDeg": 0,
        "widthFrac": 0.014
      },
      {
        "angleDeg": 90,
        "widthFrac": 0.014
      }
    ],
    "mirrorPadCount": 0,
    "wavefrontRmsNm": 55,
    "seeingFwhmArcsec": 1.32,
    "aureoleEnergyFrac": 0.072,
    "aureoleCorePx": 7.2,
    "filterFracBandwidth": 0.22,
    "enableRealisticOptics": true,
    "spikeMode": "ground_moffat",
    "detectorType": "ccd",
    "pixelSizeUm": 24,
    "qeBands": [
      0.76,
      0.82,
      0.72
    ],
    "gainEPerAdu": 2,
    "fullWellElectrons": 300000,
    "readNoiseElectrons": 5,
    "darkCurrentEPerSec": 0.01,
    "enableSaturationBleed": true,
    "exposureTimeSec": 54,
    "stackCount": 1,
    "skyMagArcsec2": 20.84,
    "presetId": "sdss_2p5m",
    "label": "SDSS",
    "group": "Ground optical",
    "instrument": "sdss_imaging_camera",
    "vignetting": {
      "centre": 0.286,
      "edge": 0.318,
      "radiusDeg": 1.51
    },
    "aureoleBeta": 1.245,
    "aureoleOuterArcsec": 480
  },
  "amateur_cmos": {
    "apertureShape": "circular",
    "apertureDiameterM": 0.205,
    "focalLengthM": 0.8,
    "centralObstructionRatio": 0.32,
    "spiderVanes": [
      {
        "angleDeg": 0,
        "widthFrac": 0.0024390243902439024
      },
      {
        "angleDeg": 90,
        "widthFrac": 0.0024390243902439024
      }
    ],
    "mirrorPadCount": 0,
    "wavefrontRmsNm": 48,
    "seeingFwhmArcsec": 2.1,
    "aureoleEnergyFrac": 0.055,
    "aureoleCorePx": 6.2,
    "filterFracBandwidth": 0.24,
    "enableRealisticOptics": true,
    "spikeMode": "hst_4vane",
    "detectorType": "cmos_abg",
    "pixelSizeUm": 3.76,
    "qeBands": [
      0.78,
      0.8,
      0.76
    ],
    "gainEPerAdu": 1,
    "fullWellElectrons": 73000,
    "readNoiseElectrons": 3.3,
    "darkCurrentEPerSec": 0.0022,
    "enableSaturationBleed": false,
    "exposureTimeSec": 180,
    "stackCount": 40,
    "skyMagArcsec2": 20.8,
    "presetId": "amateur_cmos",
    "label": "Newtonian",
    "group": "Ground optical",
    "instrument": null
  },
  "human_eye": {
    "apertureShape": "circular",
    "apertureDiameterM": 0.007,
    "focalLengthM": 0.01581363514561072,
    "centralObstructionRatio": 0,
    "spiderVanes": [],
    "mirrorPadCount": 0,
    "wavefrontRmsNm": 532.9883275425199,
    "seeingFwhmArcsec": 0,
    "aureoleEnergyFrac": 0.085,
    "aureoleCorePx": 8.5,
    "filterFracBandwidth": 0.3,
    "enableRealisticOptics": true,
    "spikeMode": "ground_moffat",
    "detectorType": "retina",
    "pixelSizeUm": 2.2416791983111017,
    "qeBands": [
      0.05,
      0.09,
      0.07
    ],
    "gainEPerAdu": 1,
    "fullWellElectrons": 4000,
    "readNoiseElectrons": 1.8,
    "darkCurrentEPerSec": 4,
    "enableSaturationBleed": false,
    "exposureTimeSec": 0.2,
    "stackCount": 1,
    "skyMagArcsec2": 21.8,
    "presetId": "human_eye",
    "label": "Human eye",
    "group": "Ground optical",
    "instrument": null,
    "timing": {
      "minSec": 0.01,
      "maxSec": 0.2,
      "maxStack": 1
    }
  },
  "jwst_nircam_lw": {
    "apertureShape": "hexagonal_18",
    "apertureDiameterM": 6.5,
    "focalLengthM": 58.93280178485714,
    "centralObstructionRatio": 0.114,
    "spiderVanes": [
      {
        "angleDeg": 90,
        "widthFrac": 0.01828769,
        "halfChord": true
      },
      {
        "angleDeg": 240,
        "widthFrac": 0.01883538,
        "halfChord": true
      },
      {
        "angleDeg": 300,
        "widthFrac": 0.01883538,
        "halfChord": true
      }
    ],
    "mirrorPadCount": 0,
    "wavefrontRmsNm": 107.27,
    "seeingFwhmArcsec": 0,
    "aureoleEnergyFrac": 0.034,
    "aureoleCorePx": 5.2,
    "filterFracBandwidth": 0.23,
    "enableRealisticOptics": true,
    "spikeMode": "jwst_6plus2",
    "detectorType": "h2rg",
    "pixelSizeUm": 18,
    "qeBands": [
      0.88,
      0.85,
      0.82
    ],
    "gainEPerAdu": 1.82,
    "fullWellElectrons": 83300,
    "readNoiseElectrons": 9.28,
    "darkCurrentEPerSec": 0.0342,
    "enableSaturationBleed": false,
    "exposureTimeSec": 310,
    "stackCount": 4,
    "skyMagArcsec2": 23.2,
    "stpsf": "NIRCam",
    "companionInstrument": "jwst_miri_imager",
    "presetId": "jwst_nircam_lw",
    "label": "JWST NIRCam long",
    "group": "Infrared",
    "instrument": "jwst_nircam",
    "timing": {
      "frameSec": 10.737
    }
  },
  "ps1_gpc1": {
    "apertureShape": "circular",
    "apertureDiameterM": 1.8,
    "focalLengthM": 8,
    "centralObstructionRatio": 0.5261111111111111,
    "spiderVanes": [
      {
        "angleDeg": 45,
        "widthFrac": 0.008
      },
      {
        "angleDeg": 135,
        "widthFrac": 0.008
      }
    ],
    "mirrorPadCount": 0,
    "wavefrontRmsNm": 45,
    "seeingFwhmArcsec": 0.84,
    "aureoleEnergyFrac": 0.065,
    "aureoleCorePx": 6.8,
    "filterFracBandwidth": 0.22,
    "enableRealisticOptics": true,
    "spikeMode": "ground_moffat",
    "detectorType": "ccd",
    "pixelSizeUm": 10,
    "qeBands": [
      0.85,
      0.85,
      0.78
    ],
    "gainEPerAdu": 1,
    "fullWellElectrons": 60400,
    "readNoiseElectrons": 8,
    "darkCurrentEPerSec": 0,
    "enableSaturationBleed": true,
    "exposureTimeSec": 43,
    "stackCount": 12,
    "skyMagArcsec2": 21,
    "presetId": "ps1_gpc1",
    "label": "Pan-STARRS",
    "group": "Ground optical",
    "instrument": "ps1_gpc1",
    "rotatingSpider": true,
    "collectingAreaM2": 1.7284
  },
  "subaru_hsc": {
    "apertureShape": "circular",
    "apertureDiameterM": 8.2,
    "focalLengthM": 18.32,
    "centralObstructionRatio": 0.38,
    "spiderVanes": [
      {
        "angleDeg": 51.75,
        "widthFrac": 0.02731707317073171,
        "offsetFrac": -0.1223945168,
        "halfChord": true
      },
      {
        "angleDeg": 128.25,
        "widthFrac": 0.02731707317073171,
        "offsetFrac": 0.1223945168,
        "halfChord": true
      },
      {
        "angleDeg": 231.75,
        "widthFrac": 0.02731707317073171,
        "offsetFrac": -0.1223945168,
        "halfChord": true
      },
      {
        "angleDeg": 308.25,
        "widthFrac": 0.02731707317073171,
        "offsetFrac": 0.1223945168,
        "halfChord": true
      }
    ],
    "mirrorPadCount": 0,
    "wavefrontRmsNm": 45,
    "seeingFwhmArcsec": 1.18,
    "aureoleEnergyFrac": 0.065,
    "aureoleCorePx": 6.8,
    "filterFracBandwidth": 0.22,
    "enableRealisticOptics": true,
    "spikeMode": "ground_moffat",
    "detectorType": "ccd",
    "pixelSizeUm": 15,
    "qeBands": [
      0.85,
      0.85,
      0.78
    ],
    "gainEPerAdu": 3,
    "fullWellElectrons": 180000,
    "readNoiseElectrons": 4.5,
    "darkCurrentEPerSec": 0.00039,
    "enableSaturationBleed": true,
    "exposureTimeSec": 150,
    "stackCount": 4,
    "skyMagArcsec2": 21,
    "presetId": "subaru_hsc",
    "label": "Subaru HSC",
    "group": "Ground optical",
    "instrument": "subaru_hsc",
    "rotatingSpider": true
  },
  "vst_omegacam": {
    "apertureShape": "circular",
    "apertureDiameterM": 2.61,
    "focalLengthM": 14.457813521985983,
    "centralObstructionRatio": 0.38,
    "spiderVanes": [
      {
        "angleDeg": 45,
        "widthFrac": 0.008
      },
      {
        "angleDeg": 135,
        "widthFrac": 0.008
      }
    ],
    "mirrorPadCount": 0,
    "wavefrontRmsNm": 45,
    "seeingFwhmArcsec": 1.18,
    "aureoleEnergyFrac": 0.065,
    "aureoleCorePx": 6.8,
    "filterFracBandwidth": 0.22,
    "enableRealisticOptics": true,
    "spikeMode": "ground_moffat",
    "detectorType": "ccd",
    "pixelSizeUm": 15,
    "qeBands": [
      0.85,
      0.85,
      0.78
    ],
    "gainEPerAdu": 2.6,
    "fullWellElectrons": 200000,
    "readNoiseElectrons": 6,
    "darkCurrentEPerSec": 0.00056,
    "enableSaturationBleed": true,
    "exposureTimeSec": 360,
    "stackCount": 5,
    "skyMagArcsec2": 21,
    "presetId": "vst_omegacam",
    "label": "VST OmegaCAM",
    "group": "Ground optical",
    "instrument": "vst_omegacam",
    "rotatingSpider": true
  },
  "cfht_megacam": {
    "apertureShape": "megaprime",
    "apertureDiameterM": 3.58,
    "focalLengthM": 14.890774782537433,
    "centralObstructionRatio": 0.37709497,
    "spiderVanes": [
      {
        "angleDeg": 45,
        "widthFrac": 0.01396648
      },
      {
        "angleDeg": 135,
        "widthFrac": 0.01396648
      }
    ],
    "mirrorPadCount": 0,
    "wavefrontRmsNm": 45,
    "seeingFwhmArcsec": 0.77,
    "aureoleEnergyFrac": 0.065,
    "aureoleCorePx": 6.8,
    "filterFracBandwidth": 0.22,
    "enableRealisticOptics": true,
    "spikeMode": "ground_moffat",
    "detectorType": "ccd",
    "pixelSizeUm": 13.5,
    "qeBands": [
      0.85,
      0.85,
      0.78
    ],
    "gainEPerAdu": 1.67,
    "fullWellElectrons": 150000,
    "readNoiseElectrons": 5,
    "darkCurrentEPerSec": 0.0005,
    "enableSaturationBleed": true,
    "exposureTimeSec": 90,
    "stackCount": 1,
    "skyMagArcsec2": 21,
    "presetId": "cfht_megacam",
    "label": "CFHT MegaCam",
    "group": "Ground optical",
    "instrument": "cfht_megacam"
  },
  "rubin_lsstcam": {
    "apertureShape": "circular",
    "apertureDiameterM": 8.4,
    "focalLengthM": 10.31324031235,
    "centralObstructionRatio": 0.609047619047619,
    "spiderVanes": [
      {
        "angleDeg": 45,
        "widthFrac": 0.005952380952380952,
        "offsetFrac": -0.09523809523809523
      },
      {
        "angleDeg": 45,
        "widthFrac": 0.005952380952380952,
        "offsetFrac": 0.09523809523809523
      },
      {
        "angleDeg": 135,
        "widthFrac": 0.005952380952380952,
        "offsetFrac": -0.09523809523809523
      },
      {
        "angleDeg": 135,
        "widthFrac": 0.005952380952380952,
        "offsetFrac": 0.09523809523809523
      }
    ],
    "mirrorPadCount": 0,
    "wavefrontRmsNm": 45,
    "seeingFwhmArcsec": 0.67,
    "aureoleEnergyFrac": 0.065,
    "aureoleCorePx": 6.8,
    "filterFracBandwidth": 0.22,
    "enableRealisticOptics": true,
    "spikeMode": "ground_moffat",
    "detectorType": "ccd",
    "pixelSizeUm": 10,
    "qeBands": [
      0.85,
      0.85,
      0.78
    ],
    "gainEPerAdu": 1.68,
    "fullWellElectrons": 129000,
    "readNoiseElectrons": 6.21,
    "darkCurrentEPerSec": 0.021,
    "enableSaturationBleed": true,
    "exposureTimeSec": 30,
    "stackCount": 1,
    "skyMagArcsec2": 21,
    "presetId": "rubin_lsstcam",
    "label": "Rubin LSST",
    "group": "Ground optical",
    "instrument": "rubin_lsstcam",
    "rotatingSpider": true,
    "outerPupilRatio": 0.9952380952380951
  },
  "vista_vircam": {
    "apertureShape": "circular",
    "apertureDiameterM": 4.1,
    "focalLengthM": 12.072,
    "centralObstructionRatio": 0.4,
    "spiderVanes": [
      {
        "angleDeg": 45,
        "widthFrac": 0.00878049
      },
      {
        "angleDeg": 135,
        "widthFrac": 0.00878049
      }
    ],
    "mirrorPadCount": 0,
    "wavefrontRmsNm": 45,
    "seeingFwhmArcsec": 0.9,
    "aureoleEnergyFrac": 0.065,
    "aureoleCorePx": 6.8,
    "filterFracBandwidth": 0.22,
    "enableRealisticOptics": true,
    "spikeMode": "ground_moffat",
    "detectorType": "hgcdte",
    "pixelSizeUm": 20,
    "qeBands": [
      0.85,
      0.85,
      0.78
    ],
    "gainEPerAdu": 4.19,
    "fullWellElectrons": 145000,
    "readNoiseElectrons": 24,
    "darkCurrentEPerSec": 0.2,
    "enableSaturationBleed": false,
    "exposureTimeSec": 10,
    "stackCount": 40,
    "skyMagArcsec2": 21,
    "presetId": "vista_vircam",
    "label": "VISTA",
    "group": "Infrared",
    "instrument": "vista_vircam",
    "rotatingSpider": true
  },
  "ukirt_wfcam": {
    "apertureShape": "circular",
    "apertureDiameterM": 3.8,
    "focalLengthM": 9.281916281115,
    "centralObstructionRatio": 0.38,
    "spiderVanes": [
      {
        "angleDeg": 0,
        "widthFrac": 0.008
      },
      {
        "angleDeg": 45,
        "widthFrac": 0.008
      },
      {
        "angleDeg": 90,
        "widthFrac": 0.008
      },
      {
        "angleDeg": 135,
        "widthFrac": 0.008
      }
    ],
    "mirrorPadCount": 0,
    "wavefrontRmsNm": 45,
    "seeingFwhmArcsec": 0.6,
    "aureoleEnergyFrac": 0.065,
    "aureoleCorePx": 6.8,
    "filterFracBandwidth": 0.22,
    "enableRealisticOptics": true,
    "spikeMode": "ground_moffat",
    "detectorType": "hgcdte",
    "pixelSizeUm": 18,
    "qeBands": [
      0.85,
      0.85,
      0.78
    ],
    "gainEPerAdu": 4.7,
    "fullWellElectrons": 186000,
    "readNoiseElectrons": 30,
    "darkCurrentEPerSec": 0,
    "enableSaturationBleed": false,
    "exposureTimeSec": 40,
    "stackCount": 1,
    "skyMagArcsec2": 21,
    "presetId": "ukirt_wfcam",
    "label": "UKIRT",
    "group": "Infrared",
    "instrument": "ukirt_wfcam",
    "pixelResponse": {
      "um": [
        1
      ],
      "side": [
        0.05
      ],
      "corner": [
        0
      ]
    }
  },
  "twomass_camera": {
    "apertureShape": "circular",
    "apertureDiameterM": 1.3,
    "focalLengthM": 4.12529612494,
    "centralObstructionRatio": 0.178,
    "spiderVanes": [
      {
        "angleDeg": 0,
        "widthFrac": 0.008
      },
      {
        "angleDeg": 90,
        "widthFrac": 0.008
      }
    ],
    "mirrorPadCount": 0,
    "wavefrontRmsNm": 45,
    "seeingFwhmArcsec": 2.6,
    "aureoleEnergyFrac": 0.065,
    "aureoleCorePx": 6.8,
    "filterFracBandwidth": 0.22,
    "enableRealisticOptics": true,
    "spikeMode": "ground_moffat",
    "detectorType": "hgcdte",
    "pixelSizeUm": 40,
    "qeBands": [
      0.85,
      0.85,
      0.78
    ],
    "gainEPerAdu": 8,
    "fullWellElectrons": 400000,
    "readNoiseElectrons": 40,
    "darkCurrentEPerSec": 0,
    "enableSaturationBleed": false,
    "exposureTimeSec": 1.3,
    "stackCount": 6,
    "skyMagArcsec2": 21,
    "presetId": "twomass_camera",
    "label": "2MASS",
    "group": "Infrared",
    "instrument": "twomass_camera"
  },
  "hst_wfc3_uvis": {
    "apertureShape": "circular",
    "apertureDiameterM": 2.4,
    "focalLengthM": 77.34930234262501,
    "centralObstructionRatio": 0.33,
    "spiderVanes": [
      {
        "angleDeg": 45,
        "widthFrac": 0.011
      },
      {
        "angleDeg": 135,
        "widthFrac": 0.011
      }
    ],
    "mirrorPadCount": 3,
    "wavefrontRmsNm": 22,
    "seeingFwhmArcsec": 0,
    "aureoleEnergyFrac": 0.036,
    "aureoleCorePx": 5,
    "filterFracBandwidth": 0.22,
    "enableRealisticOptics": true,
    "spikeMode": "hst_4vane",
    "detectorType": "ccd",
    "pixelSizeUm": 15,
    "qeBands": [
      0.82,
      0.85,
      0.78
    ],
    "gainEPerAdu": 1.56,
    "fullWellElectrons": 67500,
    "readNoiseElectrons": 3.1500000000000004,
    "darkCurrentEPerSec": 0.002916666666666667,
    "enableSaturationBleed": false,
    "exposureTimeSec": 500,
    "stackCount": 4,
    "skyMagArcsec2": 22.7,
    "primaryFocalLengthM": 57.6,
    "presetId": "hst_wfc3_uvis",
    "label": "Hubble WFC3 UVIS",
    "group": "Space optical",
    "instrument": "hst_wfc3_uvis",
    "timing": {
      "frameSec": 0.1,
      "minSec": 0.5,
      "maxSec": 3600,
      "overheadSec": 96,
      "forbiddenSec": 0.6
    }
  },
  "hst_wfc3_ir": {
    "apertureShape": "circular",
    "apertureDiameterM": 2.4,
    "focalLengthM": 28.559742403430768,
    "centralObstructionRatio": 0.37,
    "spiderVanes": [
      {
        "angleDeg": 45,
        "widthFrac": 0.0385
      },
      {
        "angleDeg": 135,
        "widthFrac": 0.0385
      }
    ],
    "mirrorPadCount": 3,
    "wavefrontRmsNm": 22,
    "seeingFwhmArcsec": 0,
    "aureoleEnergyFrac": 0.036,
    "aureoleCorePx": 5,
    "filterFracBandwidth": 0.22,
    "enableRealisticOptics": true,
    "spikeMode": "hst_4vane",
    "detectorType": "hgcdte",
    "pixelSizeUm": 18,
    "qeBands": [
      0.82,
      0.85,
      0.78
    ],
    "gainEPerAdu": 2.3,
    "fullWellElectrons": 77900,
    "readNoiseElectrons": 12,
    "darkCurrentEPerSec": 0.048,
    "enableSaturationBleed": false,
    "exposureTimeSec": 500,
    "stackCount": 4,
    "skyMagArcsec2": 22.7,
    "primaryFocalLengthM": 57.6,
    "presetId": "hst_wfc3_ir",
    "label": "Hubble WFC3 IR",
    "group": "Infrared",
    "instrument": "hst_wfc3_ir",
    "outerPupilRatio": 0.9755
  },
  "euclid_nisp_p": {
    "apertureShape": "circular",
    "apertureDiameterM": 1.2,
    "focalLengthM": 12.458948028342283,
    "centralObstructionRatio": 0.326,
    "spiderVanes": [
      {
        "angleDeg": 0,
        "widthFrac": 0.01,
        "offsetFrac": 0.08,
        "halfChord": true
      },
      {
        "angleDeg": 120,
        "widthFrac": 0.01,
        "offsetFrac": 0.08,
        "halfChord": true
      },
      {
        "angleDeg": 240,
        "widthFrac": 0.01,
        "offsetFrac": 0.08,
        "halfChord": true
      }
    ],
    "mirrorPadCount": 0,
    "wavefrontRmsNm": 28,
    "seeingFwhmArcsec": 0,
    "aureoleEnergyFrac": 0.032,
    "aureoleCorePx": 4.8,
    "filterFracBandwidth": 0.35,
    "enableRealisticOptics": true,
    "spikeMode": "euclid_6vane",
    "detectorType": "h2rg",
    "pixelSizeUm": 18,
    "qeBands": [
      0.82,
      0.82,
      0.8
    ],
    "gainEPerAdu": 1.923,
    "fullWellElectrons": 1000000000,
    "readNoiseElectrons": 6.1,
    "darkCurrentEPerSec": 0.02,
    "enableSaturationBleed": false,
    "exposureTimeSec": 112,
    "stackCount": 4,
    "skyMagArcsec2": 32,
    "presetId": "euclid_nisp_p",
    "label": "Euclid NISP",
    "group": "Infrared",
    "instrument": "euclid_nisp_p",
    "pixelResponse": {
      "um": [
        1
      ],
      "side": [
        0.006575
      ],
      "corner": [
        0.0006
      ]
    }
  },
  "spitzer_irac": {
    "apertureShape": "circular",
    "apertureDiameterM": 0.85,
    "focalLengthM": 5.067931357420147,
    "centralObstructionRatio": 0.3765,
    "spiderVanes": [
      {
        "angleDeg": 90,
        "widthFrac": 0.01,
        "halfChord": true
      },
      {
        "angleDeg": 210,
        "widthFrac": 0.01,
        "halfChord": true
      },
      {
        "angleDeg": 330,
        "widthFrac": 0.01,
        "halfChord": true
      }
    ],
    "mirrorPadCount": 0,
    "wavefrontRmsNm": 0,
    "seeingFwhmArcsec": 0,
    "aureoleEnergyFrac": 0.018,
    "aureoleCorePx": 4.5,
    "filterFracBandwidth": 0.22,
    "enableRealisticOptics": true,
    "spikeMode": "clean",
    "detectorType": "insb",
    "pixelSizeUm": 30,
    "qeBands": [
      1,
      1,
      1
    ],
    "gainEPerAdu": 3.3,
    "fullWellElectrons": 145000,
    "readNoiseElectrons": 7.8,
    "darkCurrentEPerSec": 0,
    "enableSaturationBleed": false,
    "exposureTimeSec": 30,
    "stackCount": 1,
    "skyMagArcsec2": 32,
    "presetId": "spitzer_irac",
    "label": "Spitzer IRAC",
    "group": "Infrared",
    "instrument": "spitzer_irac",
    "timing": {
      "minSec": 0.4,
      "maxSec": 400,
      "allowedSec": [
        0.4,
        2,
        6,
        12,
        30,
        100,
        200,
        400
      ]
    }
  },
  "spitzer_mips24": {
    "apertureShape": "circular",
    "apertureDiameterM": 0.85,
    "focalLengthM": 10.2,
    "centralObstructionRatio": 0.3765,
    "spiderVanes": [
      {
        "angleDeg": 90,
        "widthFrac": 0.01,
        "halfChord": true
      },
      {
        "angleDeg": 210,
        "widthFrac": 0.01,
        "halfChord": true
      },
      {
        "angleDeg": 330,
        "widthFrac": 0.01,
        "halfChord": true
      }
    ],
    "mirrorPadCount": 0,
    "wavefrontRmsNm": 0,
    "seeingFwhmArcsec": 0,
    "aureoleEnergyFrac": 0.018,
    "aureoleCorePx": 4.5,
    "filterFracBandwidth": 0.22,
    "enableRealisticOptics": true,
    "spikeMode": "clean",
    "detectorType": "si_as",
    "pixelSizeUm": 126.10003845664922,
    "qeBands": [
      0.6,
      0.6,
      0.6
    ],
    "gainEPerAdu": 5,
    "fullWellElectrons": 300000,
    "readNoiseElectrons": 40,
    "darkCurrentEPerSec": 3,
    "enableSaturationBleed": false,
    "exposureTimeSec": 300,
    "stackCount": 1,
    "skyMagArcsec2": 32,
    "presetId": "spitzer_mips24",
    "label": "Spitzer MIPS",
    "group": "Infrared",
    "instrument": "spitzer_mips24"
  },
  "wise": {
    "apertureShape": "circular",
    "apertureDiameterM": 0.4,
    "focalLengthM": 1.3500969136167273,
    "centralObstructionRatio": 0,
    "spiderVanes": [
      {
        "angleDeg": 45,
        "widthFrac": 0.01
      },
      {
        "angleDeg": 135,
        "widthFrac": 0.01
      }
    ],
    "mirrorPadCount": 0,
    "wavefrontRmsNm": 0,
    "seeingFwhmArcsec": 0,
    "aureoleEnergyFrac": 0.018,
    "aureoleCorePx": 4.5,
    "filterFracBandwidth": 0.22,
    "enableRealisticOptics": true,
    "spikeMode": "clean",
    "detectorType": "hgcdte",
    "pixelSizeUm": 18,
    "qeBands": [
      1,
      1,
      1
    ],
    "gainEPerAdu": 3.2,
    "fullWellElectrons": 1000000000,
    "readNoiseElectrons": 9.888,
    "darkCurrentEPerSec": 0,
    "enableSaturationBleed": false,
    "exposureTimeSec": 7.7,
    "stackCount": 12,
    "skyMagArcsec2": 32,
    "presetId": "wise",
    "label": "WISE",
    "group": "Infrared",
    "instrument": "wise"
  },
  "herschel_pacs_phot": {
    "apertureShape": "circular",
    "apertureDiameterM": 3.5,
    "focalLengthM": 0.644577519521875,
    "centralObstructionRatio": 0,
    "spiderVanes": [
      {
        "angleDeg": 90,
        "widthFrac": 0.01,
        "halfChord": true
      },
      {
        "angleDeg": 210,
        "widthFrac": 0.01,
        "halfChord": true
      },
      {
        "angleDeg": 330,
        "widthFrac": 0.01,
        "halfChord": true
      }
    ],
    "mirrorPadCount": 0,
    "wavefrontRmsNm": 0,
    "seeingFwhmArcsec": 0,
    "aureoleEnergyFrac": 0.018,
    "aureoleCorePx": 4.5,
    "filterFracBandwidth": 0.22,
    "enableRealisticOptics": true,
    "spikeMode": "clean",
    "detectorType": "bolometer",
    "pixelSizeUm": 10,
    "qeBands": [
      1,
      1,
      1
    ],
    "gainEPerAdu": 1,
    "fullWellElectrons": 1000000000,
    "readNoiseElectrons": 0,
    "darkCurrentEPerSec": 0,
    "enableSaturationBleed": false,
    "exposureTimeSec": 300,
    "stackCount": 1,
    "skyMagArcsec2": 32,
    "presetId": "herschel_pacs_phot",
    "label": "Herschel PACS",
    "group": "Infrared",
    "instrument": "herschel_pacs_phot"
  },
  "herschel_spire_phot": {
    "apertureShape": "circular",
    "apertureDiameterM": 3.5,
    "focalLengthM": 0.34377467707833337,
    "centralObstructionRatio": 0,
    "spiderVanes": [
      {
        "angleDeg": 90,
        "widthFrac": 0.01,
        "halfChord": true
      },
      {
        "angleDeg": 210,
        "widthFrac": 0.01,
        "halfChord": true
      },
      {
        "angleDeg": 330,
        "widthFrac": 0.01,
        "halfChord": true
      }
    ],
    "mirrorPadCount": 0,
    "wavefrontRmsNm": 0,
    "seeingFwhmArcsec": 0,
    "aureoleEnergyFrac": 0.018,
    "aureoleCorePx": 4.5,
    "filterFracBandwidth": 0.22,
    "enableRealisticOptics": true,
    "spikeMode": "clean",
    "detectorType": "bolometer",
    "pixelSizeUm": 10,
    "qeBands": [
      1,
      1,
      1
    ],
    "gainEPerAdu": 1,
    "fullWellElectrons": 1000000000,
    "readNoiseElectrons": 0,
    "darkCurrentEPerSec": 0,
    "enableSaturationBleed": false,
    "exposureTimeSec": 300,
    "stackCount": 1,
    "skyMagArcsec2": 32,
    "presetId": "herschel_spire_phot",
    "label": "Herschel SPIRE",
    "group": "Infrared",
    "instrument": "herschel_spire_phot",
    "outerPupilRatio": 0.94
  },
  "gaia_astro_photometer": {
    "apertureShape": "gaia_rectangular",
    "apertureDiameterM": 1.45,
    "focalLengthM": 35,
    "centralObstructionRatio": 0,
    "spiderVanes": [],
    "mirrorPadCount": 0,
    "wavefrontRmsNm": 0,
    "seeingFwhmArcsec": 0,
    "aureoleEnergyFrac": 0.018,
    "aureoleCorePx": 4.5,
    "filterFracBandwidth": 0.22,
    "enableRealisticOptics": true,
    "spikeMode": "clean",
    "detectorType": "ccd",
    "pixelSizeUm": 10,
    "qeBands": [
      1,
      1,
      1
    ],
    "gainEPerAdu": 1,
    "fullWellElectrons": 190000,
    "readNoiseElectrons": 0,
    "darkCurrentEPerSec": 0,
    "enableSaturationBleed": false,
    "exposureTimeSec": 4.42,
    "stackCount": 1,
    "skyMagArcsec2": 32,
    "presetId": "gaia_astro_photometer",
    "label": "Gaia",
    "group": "Space optical",
    "instrument": "gaia_astro_photometer"
  }
};
export const EXPOSURE: AutoExposureConfig = {
  "enabled": false,
  "meteringMode": "matrix",
  "lowPercentile": 0.45,
  "highPercentile": 0.985,
  "adaptationTimeSec": 0.85,
  "targetKeyLuminance": 0.24,
  "minExposureMult": 0.18,
  "maxExposureMult": 6.5,
  "manualExposureMult": 1
};
export const REGISTERED_BANDS: readonly RegisteredBandInfo[] = [
  {"id":"galex.fuv","svoFilterId":"GALEX/GALEX.FUV","instrument":"galex","throughputKind":"effective_area_cm2","response":"photon","effectiveWavelengthUm":0.154885,"pivotWavelengthUm":0.153508,"zeroPoint":18.82,"skyMagArcsec2":28.8,"psfFwhmArcsec":4.2,"darkCurrentEPerSec":0.000003,"psfWavelengthsUm":[0.1364,0.1394,0.1423,0.1442,0.1457,0.1472,0.1487,0.1502,0.1518,0.1534,0.1554,0.1575,0.1598,0.1621,0.1651,0.1694,0.1748],"weights":[[8,0.02627494830188565],[9,0.09305853014468955],[10,0.16239823394002986],[11,0.20795018344139332],[12,0.1743590268835908],[13,0.143891329363764],[14,0.09618126731105146],[15,0.06752843803754062],[16,0.02774154504233576],[17,0.0006164975337190564]]},
  {"id":"galex.nuv","svoFilterId":"GALEX/GALEX.NUV","instrument":"galex","throughputKind":"effective_area_cm2","response":"photon","effectiveWavelengthUm":0.230337,"pivotWavelengthUm":0.230078,"zeroPoint":20.08,"skyMagArcsec2":27.6,"psfFwhmArcsec":5.3,"darkCurrentEPerSec":0.000009,"psfWavelengthsUm":[0.1841,0.1932,0.1994,0.2045,0.2094,0.2139,0.2181,0.2223,0.2268,0.2318,0.2373,0.2428,0.2482,0.2537,0.2595,0.2659,0.2746],"weights":[[14,0.00036192897419895064],[15,0.004704234562070004],[16,0.014692506777520181],[17,0.03242670942520872],[18,0.05276692523215936],[19,0.07479721883672287],[20,0.08941504274258975],[21,0.10436909326891806],[22,0.10853296118471877],[23,0.09728851956606568],[24,0.09191790344691186],[25,0.09644242628262173],[26,0.09368931018005068],[27,0.08061166190369105],[28,0.04508333377267113],[29,0.010158140707039503],[30,0.0024053714517182872],[31,0.0003367116851234386]]},
  {"id":"hst.wfc3.f275w","svoFilterId":"HST/WFC3_UVIS2.F275W","instrument":"hst_wfc3_uvis","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.271386,"pivotWavelengthUm":0.270292,"zeroPoint":24.158,"psfWavelengthsUm":[0.2437,0.2496,0.2527,0.2552,0.2575,0.2598,0.2620781982,0.2646,0.2673,0.2703,0.2736,0.2770818115,0.281,0.2854,0.2902,0.2955,0.30208796390000003],"weights":[[21,0.00004079505278873576],[22,0.0007385696917938987],[23,0.0048543553796521685],[24,0.02029561651363971],[25,0.09736713559861483],[26,0.21702633592470477],[27,0.21181443293099717],[28,0.16693299840523876],[29,0.1339526705882732],[30,0.10589709906068678],[31,0.039826587623021596],[32,0.0012334201594248844],[33,0.000019983071163461424]]},
  {"id":"hst.wfc3.f336w","svoFilterId":"HST/WFC3_UVIS2.F336W","instrument":"hst_wfc3_uvis","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.335911,"pivotWavelengthUm":0.33546,"zeroPoint":24.692,"psfWavelengthsUm":[0.3097,0.3134,0.3165,0.3195,0.3225,0.3254,0.3284,0.3314,0.3344,0.3375,0.3406,0.3438,0.3470993652,0.3505,0.3542,0.3583,0.3632],"weights":[[29,1.1501550955869385e-8],[30,0.0009909142439711379],[31,0.07047841115386291],[32,0.21341816867032296],[33,0.23338045953999956],[34,0.2267042630125693],[35,0.19011997566740169],[36,0.06455038318464763],[37,0.00035741302567370676]]},
  {"id":"sdss.u","svoFilterId":"SLOAN/SDSS.u","instrument":"sdss_imaging_camera","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.360804,"pivotWavelengthUm":0.355652,"zeroPoint":null,"skyMagArcsec2":22.01,"gainEPerAdu":2,"psfWavelengthsUm":[0.3205,0.328,0.333,0.338,0.3405,0.3455,0.348,0.353,0.3555,0.3605,0.363,0.3655,0.3705,0.373,0.378,0.3805,0.388],"weights":[[30,0.00015290294404491565],[31,0.006613169654587958],[32,0.051616667902302994],[33,0.12511449864541718],[34,0.18121027245554344],[35,0.2158989779255619],[36,0.22234611187846035],[37,0.15888506316421488],[38,0.03669425246112201],[39,0.0014611496043574492],[40,0.000006933364386975815]]},
  {"id":"omegacam.u_sdss","svoFilterId":"Paranal/OmegaCAM.u_SDSS","instrument":"vst_omegacam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.360556,"pivotWavelengthUm":0.356962,"zeroPoint":null,"skyMagArcsec2":22.6,"psfWavelengthsUm":[0.326716,0.33267199999999997,0.33567800000000003,0.338683,0.344694,0.347699,0.35070300000000004,0.353707,0.356711,0.359715,0.362718,0.365721,0.368724,0.371726,0.374728,0.380788,0.383789],"weights":[[32,0.011695420439249376],[33,0.1298447558333766],[34,0.19382807174102962],[35,0.22431064414760304],[36,0.2486960843420064],[37,0.17186320246523845],[38,0.018983221269992384],[39,0.0007735625493186021],[40,0.000005037212185581638]]},
  {"id":"megacam.u","svoFilterId":"CFHT/MegaCam.u","instrument":"cfht_megacam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.374703,"pivotWavelengthUm":0.367612,"zeroPoint":25.74,"psfWavelengthsUm":[0.327,0.336,0.342,0.347,0.353,0.358,0.362,0.367,0.369,0.373,0.378,0.38,0.384,0.386,0.389,0.393,0.397],"weights":[[30,1.508092712414068e-8],[31,0.00040071150091702167],[32,0.0150209231661679],[33,0.07058444210270537],[34,0.12187137742843089],[35,0.15744725284066466],[36,0.2011945175034956],[37,0.24339679355850738],[38,0.18320931777142618],[39,0.006874649046757729]]},
  {"id":"lsst_v1.u","svoFilterId":"LSST/LSST.u","instrument":"rubin_lsstcam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.37512,"pivotWavelengthUm":0.368004,"zeroPoint":null,"psfWavelengthsUm":[0.3321,0.3396,0.3452,0.35,0.3544,0.3584,0.3622,0.3657,0.3691,0.3724,0.3755,0.3785,0.3815,0.3846,0.3881,0.3924,0.3985],"weights":[[32,0.00411076459116694],[33,0.05114274324588083],[34,0.12400071024034921],[35,0.17870627943828457],[36,0.22889061924352744],[37,0.25073862168375355],[38,0.14370741698418382],[39,0.018702844572853764]]},
  {"id":"lsst.u","svoFilterId":"LSST/LSSTv19.u","instrument":"rubin_lsstcam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.376629,"pivotWavelengthUm":0.370637,"zeroPoint":null,"skyMagArcsec2":22.99,"psfWavelengthsUm":[0.3386,0.3456,0.3507,0.3549,0.3588,0.3625,0.3658,0.369,0.372,0.3748,0.3775,0.3802,0.3828,0.3855,0.3884,0.3917,0.3963],"weights":[[32,0.00015158843863252104],[33,0.017713940950555656],[34,0.09659185902670511],[35,0.17938615516464326],[36,0.24570492257810184],[37,0.2906730898605287],[38,0.16085731108526094],[39,0.00892113289557201]]},
  {"id":"megacam.u_gen1","svoFilterId":"CFHT/MegaCam.u_1","instrument":"cfht_megacam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.388438,"pivotWavelengthUm":0.379943,"zeroPoint":25.74,"psfWavelengthsUm":[0.3395,0.3465,0.3525,0.3575,0.363,0.3675,0.373,0.378,0.382,0.3855,0.389,0.393,0.397,0.4005,0.404,0.4075,0.412],"weights":[[32,0.0000025749036331364524],[33,0.011294589038998359],[34,0.0892565785280868],[35,0.1392487772876683],[36,0.15357949772652624],[37,0.19490725371279333],[38,0.23060166611312632],[39,0.16569689214763747],[40,0.015255070908302396],[41,0.00015709963322783777]]},
  {"id":"decam.u","svoFilterId":"CTIO/DECam.u","instrument":"ctio_blanco_decam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.385688,"pivotWavelengthUm":0.381433,"zeroPoint":null,"psfWavelengthsUm":[0.349,0.36,0.366,0.37,0.374,0.377,0.379,0.382,0.384,0.386,0.388,0.39,0.392,0.394,0.395,0.397,0.399],"weights":[[33,0.0024472144643638907],[34,0.023275183708529018],[35,0.07050618701125226],[36,0.1794639436539622],[37,0.33199509606403194],[38,0.35877850267011546],[39,0.033533872427745165]]},
  {"id":"hsc.nb387","svoFilterId":"Subaru/HSC.NB387_filter","instrument":"subaru_hsc","throughputKind":"filter_only","response":"photon","effectiveWavelengthUm":0.385973,"pivotWavelengthUm":0.385857,"zeroPoint":null,"psfWavelengthsUm":[0.3826,0.3834,0.3838,0.3842,0.3846,0.385,0.385,0.3854,0.3858,0.3862,0.3866,0.387,0.387,0.3874,0.3878,0.3886,0.389],"weights":[[37,0.6199401085375366],[38,0.38003337889411],[39,0.000026512568353389088]]},
  {"id":"hst.wfc3.f438w","svoFilterId":"HST/WFC3_UVIS2.F438W","instrument":"hst_wfc3_uvis","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.432226,"pivotWavelengthUm":0.432515,"zeroPoint":24.839,"psfWavelengthsUm":[0.3992,0.4038,0.40811518550000003,0.4123,0.4164,0.4204,0.4245,0.4285,0.4324,0.4363,0.4402,0.4441,0.4479,0.4517,0.4556,0.4597,0.4642],"weights":[[36,0.0000013503552268449772],[37,0.0006567340732097697],[38,0.06654114298206927],[39,0.20010397451569772],[40,0.22543858300999578],[41,0.24025121674668426],[42,0.22176339515578622],[43,0.04523686272224471],[44,0.0000067404390853617475]]},
  {"id":"hst.acs.f435w","svoFilterId":"HST/ACS_WFC.F435W","instrument":"hst_acs_wfc","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.434162,"pivotWavelengthUm":0.432985,"zeroPoint":25.652,"psfWavelengthsUm":[0.378,0.3891,0.3968,0.4036,0.4098,0.4158,0.4217,0.4274,0.4331,0.4387,0.4443,0.45,0.4556,0.4612,0.467,0.473,0.4791],"weights":[[34,3.8864811203123446e-7],[35,0.0007477089676585044],[36,0.016830862598915888],[37,0.062350528292118026],[38,0.11101786085668762],[39,0.14010150528012777],[40,0.15653628448816495],[41,0.16583330060074317],[42,0.1711538518343854],[43,0.14893599980174876],[44,0.02647405760508903],[45,0.00001765102624897706]]},
  {"id":"hsc.nb468","svoFilterId":"Subaru/HSC.NB468_filter","instrument":"subaru_hsc","throughputKind":"filter_only","response":"photon","effectiveWavelengthUm":0.468851,"pivotWavelengthUm":0.468879,"zeroPoint":null,"qe":0.6266576470588234,"psfWavelengthsUm":[0.4636,0.46484,0.46567,0.46608,0.4665,0.46733,0.46774,0.46815,0.46898,0.4694,0.46981000000000006,0.47063999999999995,0.47105,0.47147,0.4723,0.47313,0.47436999999999996],"weights":[[42,0.2315870323441524],[43,0.7607140034387654],[44,0.007698964217082231]]},
  {"id":"sdss.g","svoFilterId":"SLOAN/SDSS.g","instrument":"sdss_imaging_camera","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.467178,"pivotWavelengthUm":0.47025,"zeroPoint":null,"skyMagArcsec2":21.84,"gainEPerAdu":5,"psfWavelengthsUm":[0.4005,0.413,0.4205,0.4305,0.438,0.448,0.4555,0.463,0.4705,0.478,0.4855,0.493,0.5005,0.508,0.5155,0.523,0.5305],"weights":[[35,0.000002706806450524358],[36,0.00034428085719350853],[37,0.004988081018692618],[38,0.034509986476535685],[39,0.07593418456342496],[40,0.09960933828649605],[41,0.11418846485995084],[42,0.12572524698184045],[43,0.134218961853423],[44,0.14002050998659196],[45,0.14520589173080206],[46,0.10678094131467926],[47,0.017796534912700234],[48,0.0006306732452060095],[49,0.00004419710601288168]]},
  {"id":"omegacam.g_sdss","svoFilterId":"Paranal/OmegaCAM.g_SDSS","instrument":"vst_omegacam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.467869,"pivotWavelengthUm":0.471199,"zeroPoint":null,"skyMagArcsec2":22,"psfWavelengthsUm":[0.407785,0.41683400000000004,0.422828,0.43181499999999995,0.437862,0.44684399999999996,0.45283,0.461862,0.467901,0.476871,0.48290500000000003,0.491925,0.500942,0.5069130000000001,0.5159229999999999,0.524929,0.536968],"weights":[[36,0.0000016878291736884324],[37,0.00026559902015433425],[38,0.011733599658796461],[39,0.08257909938940022],[40,0.12038104402957202],[41,0.12521465340359755],[42,0.12769709049394226],[43,0.12836284765917652],[44,0.13102567551979316],[45,0.12834938077848096],[46,0.11188721336985806],[47,0.031818663132553944],[48,0.0006725636204535768],[49,0.000010882095047187028]]},
  {"id":"hst.acs.f475w","svoFilterId":"HST/ACS_WFC.F475W","instrument":"hst_acs_wfc","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.470887,"pivotWavelengthUm":0.474694,"zeroPoint":26.045,"psfWavelengthsUm":[0.4026,0.414,0.4233,0.4317,0.4397,0.4478,0.4558,0.4641,0.4722,0.4804,0.4888,0.4973,0.5058,0.5146,0.5237,0.5333,0.5435],"weights":[[36,6.809981374413207e-8],[37,0.0013535193611022528],[38,0.027223514765060405],[39,0.07575077856527614],[40,0.10319213316459909],[41,0.11566197695105797],[42,0.11943865430141486],[43,0.12218587486564923],[44,0.12353265498977345],[45,0.12337628519762292],[46,0.11765656009865666],[47,0.06877248369696973],[48,0.0018469699061414646],[49,0.00000852603686214887]]},
  {"id":"megacam.g","svoFilterId":"CFHT/MegaCam.g","instrument":"cfht_megacam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.472106,"pivotWavelengthUm":0.476398,"zeroPoint":27.11,"psfWavelengthsUm":[0.40324,0.41153999999999996,0.42175,0.42983000000000005,0.43971000000000005,0.44777,0.45775,0.46568999999999994,0.47346000000000005,0.4831,0.49071000000000004,0.5002800000000001,0.50976,0.51918,0.52836,0.5373600000000001,0.54787],"weights":[[36,7.45276450006709e-7],[37,0.00017888817272948568],[38,0.02674453623197538],[39,0.08983996583784674],[40,0.099831146768663],[41,0.10475685663651173],[42,0.11142738297997247],[43,0.11636887247979935],[44,0.11837462747556965],[45,0.12005571176807182],[46,0.11815509169389053],[47,0.0882439595296693],[48,0.0060222151488504025]]},
  {"id":"bass.g","svoFilterId":"BOK/BASS.g","instrument":"desi_legacy_imaging_surveys","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.47293,"pivotWavelengthUm":0.476948,"zeroPoint":null,"psfFwhmArcsec":1.61,"psfWavelengthsUm":[0.404486,0.41419399999999995,0.424033,0.431505,0.440435,0.44933599999999996,0.45846499999999996,0.46804799999999996,0.474893,0.483601,0.49256400000000006,0.501509,0.507724,0.5179590000000001,0.526964,0.53551,0.545006],"weights":[[37,0.00013082218339242142],[38,0.02324438005972228],[39,0.08294430684741949],[40,0.09970436721786656],[41,0.10576476511596765],[42,0.10763270654178743],[43,0.11760254938591777],[44,0.12566985279270373],[45,0.12898614694713612],[46,0.12745883598459654],[47,0.07793445197832721],[48,0.002926814945162533]]},
  {"id":"lsst_v1.g","svoFilterId":"LSST/LSST.g","instrument":"rubin_lsstcam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.474066,"pivotWavelengthUm":0.478226,"zeroPoint":null,"psfWavelengthsUm":[0.4045,0.4157,0.4246,0.4333,0.4419,0.4504,0.4588,0.4673,0.4757,0.4843,0.4929,0.5016,0.5105,0.5194,0.5285,0.5378,0.5492],"weights":[[37,0.0007316020260684627],[38,0.0215610034075435],[39,0.07251052994153925],[40,0.10143060696217626],[41,0.10921768842075283],[42,0.11456633445357065],[43,0.11828751125899578],[44,0.12058492594999663],[45,0.12156485052520886],[46,0.1214212911324543],[47,0.08469381442189991],[48,0.01342929311444882],[49,5.483853446790092e-7]]},
  {"id":"lsst.g","svoFilterId":"LSST/LSSTv19.g","instrument":"rubin_lsstcam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.474431,"pivotWavelengthUm":0.478616,"zeroPoint":null,"skyMagArcsec2":22.26,"psfWavelengthsUm":[0.4042,0.4149,0.4245,0.4337,0.4426,0.4513,0.4599,0.4683,0.4768,0.4853,0.4938,0.5023,0.511,0.5197,0.5285,0.5375,0.5487],"weights":[[37,0.000312345513069486],[38,0.02175680696344615],[39,0.07662815141369464],[40,0.09568941423836404],[41,0.10530629195429604],[42,0.11300766531783592],[43,0.11850171338516784],[44,0.12253167724104314],[45,0.1244773751780236],[46,0.1252242550931684],[47,0.0844922627903685],[48,0.01204966014782944],[49,0.00002238076369272748]]},
  {"id":"hsc.g","svoFilterId":"Subaru/HSC.g","instrument":"subaru_hsc","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.475871,"pivotWavelengthUm":0.479821,"zeroPoint":null,"skyMagArcsec2":22,"psfFwhmArcsec":0.79,"qe":0.6543529411764706,"psfWavelengthsUm":[0.406,0.417,0.428,0.437,0.446,0.455,0.463,0.471,0.48,0.488,0.496,0.504,0.512,0.52,0.527,0.535,0.543],"weights":[[37,0.000010151374222558313],[38,0.014899701560572074],[39,0.06983244192791703],[40,0.08916122958403128],[41,0.10244928105055369],[42,0.11410868032749485],[43,0.12246643934349913],[44,0.12937008629590793],[45,0.135967653561557],[46,0.1414705388537272],[47,0.0788700768863828],[48,0.001393025516288061],[49,6.937178466430348e-7]]},
  {"id":"decam.g","svoFilterId":"CTIO/DECam.g","instrument":"ctio_blanco_decam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.47699,"pivotWavelengthUm":0.480849,"zeroPoint":26.572516,"skyMagArcsec2":21.924756,"psfFwhmArcsec":1.11,"qe":0.7,"psfWavelengthsUm":[0.404,0.417,0.428,0.438,0.4475,0.456,0.4645,0.473,0.4815,0.4895,0.4975,0.5055,0.513,0.521,0.5285,0.536,0.544],"weights":[[37,0.0001417932451344434],[38,0.021557179512068012],[39,0.06595958660106839],[40,0.08226376507438687],[41,0.09827297478590155],[42,0.11109573170450911],[43,0.12123931360685943],[44,0.12960993218206154],[45,0.13759323026185089],[46,0.1454107778596176],[47,0.08578126671939382],[48,0.0010744484471484194]]},
  {"id":"megacam.g_gen1","svoFilterId":"CFHT/MegaCam.g_1","instrument":"cfht_megacam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.480342,"pivotWavelengthUm":0.484642,"zeroPoint":27,"psfWavelengthsUm":[0.4165,0.4255,0.4335,0.4415,0.4495,0.4575,0.4655,0.4735,0.4815,0.4895,0.4975,0.5055,0.5145,0.5245,0.5335,0.5435,0.5555],"weights":[[38,0.0003556974018150021],[39,0.032635065710501066],[40,0.1022766209261464],[41,0.11582936036368024],[42,0.12273633793773778],[43,0.12666562622797017],[44,0.12864492484645884],[45,0.12128120102780801],[46,0.11943805932741754],[47,0.09937847096585081],[48,0.03023277328121215],[49,0.0005258619834019557]]},
  {"id":"ps1.g","svoFilterId":"PAN-STARRS/PS1.g","instrument":"ps1_gpc1","throughputKind":"effective_area_m2","response":"photon","effectiveWavelengthUm":0.481016,"pivotWavelengthUm":0.484911,"zeroPoint":24.555498643149782,"skyMagArcsec2":21.9,"psfFwhmArcsec":1.47,"psfWavelengthsUm":[0.409,0.423,0.434,0.444,0.452,0.461,0.469,0.477,0.485,0.493,0.5,0.508,0.516,0.524,0.532,0.539,0.547],"weights":[[37,0.000009656378530517136],[38,0.009883970188928514],[39,0.04999233106477503],[40,0.07510652703490182],[41,0.09826994197394229],[42,0.11487741003629919],[43,0.12312602867861462],[44,0.13556042870955798],[45,0.13808408467189068],[46,0.1436844757983987],[47,0.10519623637000063],[48,0.0062089090941601826]]},
  {"id":"gaia.bp","svoFilterId":"GAIA/GAIA3.Gbp","instrument":"gaia_astro_photometer","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.503575,"pivotWavelengthUm":0.510971,"zeroPoint":25.354,"psfWavelengthsUm":[0.351,0.389,0.409,0.424,0.439,0.454,0.469,0.484,0.5,0.516,0.533,0.551,0.57,0.589,0.609,0.628,0.649],"weights":[[32,0.0000049188274620842215],[33,0.003607864914356401],[34,0.019819646953242943],[35,0.021697075748656022],[36,0.021977190249416932],[37,0.01932481559454499],[38,0.035051531109843014],[39,0.053737845182767925],[40,0.06090268697215112],[41,0.06381174535085767],[42,0.06517866057893483],[43,0.06555780274634071],[44,0.06595359788209922],[45,0.0655795657290772],[46,0.0650138700756807],[47,0.0645853021682785],[48,0.06384078282449443],[49,0.06525020811980288],[50,0.06527537525623978],[51,0.06651790270964208],[52,0.04298557158720611],[53,0.00431720309417124],[54,0.000008749642963067638],[55,8.496287690024122e-8],[56,1.7188934541894422e-9]]},
  {"id":"hsc.nb515","svoFilterId":"Subaru/HSC.NB515_filter","instrument":"subaru_hsc","throughputKind":"filter_only","response":"photon","effectiveWavelengthUm":0.515448,"pivotWavelengthUm":0.51548,"zeroPoint":null,"qe":0.7664117647058818,"psfWavelengthsUm":[0.511,0.512,0.5125,0.513,0.5135,0.514,0.5145,0.515,0.5155,0.516,0.5165,0.517,0.5175,0.5175,0.5185,0.519,0.52],"weights":[[44,0.0000012171840846439346],[45,0.601165807316236],[46,0.39883297549967933]]},
  {"id":"hsc.nb527","svoFilterId":"Subaru/HSC.NB527_filter","instrument":"subaru_hsc","throughputKind":"filter_only","response":"photon","effectiveWavelengthUm":0.525326,"pivotWavelengthUm":0.525345,"zeroPoint":null,"qe":0.7959299999999997,"psfWavelengthsUm":[0.52071,0.5219699999999999,0.5223899999999999,0.52323,0.52365,0.52407,0.52449,0.52491,0.52533,0.52576,0.52618,0.5266,0.5270199999999999,0.5274399999999999,0.52828,0.5287,0.52954],"weights":[[45,0.09858518521700883],[46,0.8768952929711332],[47,0.024519521811858038]]},
  {"id":"hst.wfc3.f555w","svoFilterId":"HST/WFC3_UVIS2.F555W","instrument":"hst_wfc3_uvis","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.523533,"pivotWavelengthUm":0.53079,"zeroPoint":25.813,"psfWavelengthsUm":[0.4507,0.4605,0.4694,0.4783,0.487,0.4958,0.5046,0.5135,0.5225,0.5318,0.5413,0.5514,0.5621560059,0.5741,0.5879,0.6059,0.6363],"weights":[[40,0.000027491856329818397],[41,0.020527970914798875],[42,0.09232562630203751],[43,0.11346067422956323],[44,0.11874800187287249],[45,0.12134294303175393],[46,0.12067618702961044],[47,0.11507689084157136],[48,0.10240071703836169],[49,0.081809332777404],[50,0.05695790051689568],[51,0.0334302385855288],[52,0.015692469623716218],[53,0.005591262482159697],[54,0.0015348417986918426],[55,0.0003347613557409487],[56,0.0000599939421287806],[57,0.0000026958008345282563]]},
  {"id":"hst.acs.f555w","svoFilterId":"HST/ACS_WFC.F555W","instrument":"hst_acs_wfc","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.533175,"pivotWavelengthUm":0.536103,"zeroPoint":25.704,"psfWavelengthsUm":[0.4761,0.4858,0.4931,0.5,0.5065,0.5131,0.5199,0.5266,0.5334,0.5405,0.5474,0.5543,0.5615,0.5693,0.5779,0.5877,0.6003],"weights":[[41,0.000020575681051370202],[42,0.0040807257084650335],[43,0.05714959005377447],[44,0.13722187323709759],[45,0.16209654458994827],[46,0.16422038576157907],[47,0.1658500596325797],[48,0.152136769413981],[49,0.11484547539086759],[50,0.04151280260131238],[51,0.0008604387531118981],[52,0.000004759176231519989]]},
  {"id":"hst.wfc3.f606w","svoFilterId":"HST/WFC3_UVIS2.F606W","instrument":"hst_wfc3_uvis","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.578081,"pivotWavelengthUm":0.58877,"zeroPoint":26.09,"psfWavelengthsUm":[0.4839,0.4952,0.5067,0.5185,0.5304,0.5424,0.5548,0.5676,0.5808,0.5944,0.6083,0.6224,0.637,0.6518,0.667,0.6833,0.701],"weights":[[42,0.00006612065777403051],[43,0.021344029469263403],[44,0.08645282960352796],[45,0.09213009430965992],[46,0.09387307299469155],[47,0.09417549661129507],[48,0.09327286743586732],[49,0.09202345993760808],[50,0.09187657399183356],[51,0.092372795393084],[52,0.09182896412644129],[53,0.08725813040534137],[54,0.059753750168061975],[55,0.003570288973601156],[56,0.0000015259219491819132]]},
  {"id":"hst.acs.f606w","svoFilterId":"HST/ACS_WFC.F606W","instrument":"hst_acs_wfc","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.580926,"pivotWavelengthUm":0.592188,"zeroPoint":26.489,"psfWavelengthsUm":[0.48,0.494,0.5076,0.5208,0.5343,0.5474,0.5603,0.5735,0.5869,0.6003,0.6137,0.6279,0.642,0.6562,0.6707,0.6857,0.7017],"weights":[[42,0.0015813455715936147],[43,0.03503908189389922],[44,0.0736926122228301],[45,0.08010187630178238],[46,0.08391191198932178],[47,0.08900867464327544],[48,0.09130654896918494],[49,0.09323549312231758],[50,0.09465501072828834],[51,0.09538489069648952],[52,0.09645094171018316],[53,0.09573475291799056],[54,0.06649527530508288],[55,0.003401583927760439]]},
  {"id":"sdss.r","svoFilterId":"SLOAN/SDSS.r","instrument":"sdss_imaging_camera","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.614112,"pivotWavelengthUm":0.617558,"zeroPoint":null,"skyMagArcsec2":20.84,"gainEPerAdu":6,"psfWavelengthsUm":[0.558,0.568,0.5755,0.583,0.5905,0.5955,0.603,0.6105,0.6155,0.623,0.6305,0.638,0.643,0.6505,0.658,0.6655,0.673],"weights":[[46,0.000142799725400511],[47,0.02650421533840347],[48,0.1282389772390303],[49,0.18036277821717003],[50,0.19206587302560016],[51,0.19856202686572214],[52,0.19095117646900583],[53,0.07997037775853018],[54,0.003127384587464062],[55,0.00007439077367335944]]},
  {"id":"hsc.r2","svoFilterId":"Subaru/HSC.r2_filter","instrument":"subaru_hsc","throughputKind":"filter_only","response":"energy","effectiveWavelengthUm":0.613027,"pivotWavelengthUm":0.618313,"zeroPoint":null,"qe":0.9105281764705879,"psfWavelengthsUm":[0.54979,0.5574100000000001,0.56462,0.57226,0.58035,0.58845,0.5965600000000001,0.60512,0.61369,0.62271,0.63174,0.64166,0.6511600000000001,0.66155,0.6715300000000001,0.6824,0.69372],"weights":[[44,0.0001677242061644635],[45,0.001506794853321347],[46,0.0031653513695377054],[47,0.07456485462456432],[48,0.1572685834304935],[49,0.15402240776514864],[50,0.14859378987845],[51,0.143440254723115],[52,0.1386739178022428],[53,0.13009475420851013],[54,0.04691999436290814],[55,0.001338553302113387],[56,0.00024301947343063825]]},
  {"id":"ps1.r","svoFilterId":"PAN-STARRS/PS1.r","instrument":"ps1_gpc1","throughputKind":"effective_area_m2","response":"photon","effectiveWavelengthUm":0.615547,"pivotWavelengthUm":0.62012,"zeroPoint":24.76024678808361,"skyMagArcsec2":21,"psfFwhmArcsec":1.31,"psfWavelengthsUm":[0.552,0.561,0.569,0.578,0.586,0.594,0.602,0.61,0.618,0.627,0.635,0.643,0.651,0.66,0.668,0.677,0.686],"weights":[[46,0.0005463561093381833],[47,0.05599524728573464],[48,0.14144861197431674],[49,0.15172144466546061],[50,0.15933268432643358],[51,0.1631315750154149],[52,0.16741275261709795],[53,0.13766151416390393],[54,0.022726743767554996],[55,0.00002307007474451969]]},
  {"id":"lsst.r","svoFilterId":"LSST/LSSTv19.r","instrument":"rubin_lsstcam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.61604,"pivotWavelengthUm":0.620754,"zeroPoint":null,"skyMagArcsec2":21.2,"psfWavelengthsUm":[0.5514,0.5608,0.5692,0.5775,0.5858,0.5942,0.6027,0.6111,0.6194,0.6277,0.6361,0.6444,0.6527,0.661,0.6694,0.6778,0.6879],"weights":[[45,0.00000898255285582756],[46,0.0016171285918291907],[47,0.05841962341319657],[48,0.13918254850491568],[49,0.14908432876234387],[50,0.1542781844748486],[51,0.16078673063452711],[52,0.16715076019524427],[53,0.1423617857639436],[54,0.027091385550030978],[55,0.000018541556264378517]]},
  {"id":"gaia.g","svoFilterId":"GAIA/GAIA3.G","instrument":"gaia_astro_photometer","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.582239,"pivotWavelengthUm":0.621759,"zeroPoint":25.801,"psfWavelengthsUm":[0.383,0.42,0.445,0.469,0.493,0.517,0.541,0.566,0.592,0.619,0.646,0.674,0.704,0.736,0.772,0.816,0.886],"weights":[[32,0.000004906036032171262],[33,0.0012573518683887863],[34,0.006206103684238456],[35,0.008504503053790774],[36,0.007825998379173445],[37,0.009122503786793986],[38,0.01847092346628457],[39,0.028985149481577828],[40,0.035003813350929835],[41,0.03843906054026377],[42,0.04075229392382557],[43,0.04237251279228621],[44,0.043698843743165926],[45,0.04475395701923999],[46,0.04566797419408819],[47,0.04654021854453688],[48,0.04724738006379549],[49,0.04795048684833298],[50,0.048544104026472606],[51,0.04909492987136253],[52,0.049366905330417585],[53,0.049293643280768906],[54,0.04861090378661818],[55,0.04704086477070541],[56,0.0442486688189447],[57,0.040070759032459026],[58,0.03452328939186164],[59,0.027938674797564574],[60,0.020853199923331],[61,0.01400302317421537],[62,0.008152552195503777],[63,0.003871416656687446],[64,0.0013414050342359133],[65,0.00024077200592602073],[66,9.071261803871899e-7]]},
  {"id":"lsst_v1.r","svoFilterId":"LSST/LSST.r","instrument":"rubin_lsstcam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.617234,"pivotWavelengthUm":0.621782,"zeroPoint":null,"psfWavelengthsUm":[0.5532,0.5636,0.5716,0.5796,0.5877,0.5958,0.6039,0.6121,0.6202,0.6284,0.6366,0.6447,0.6529,0.6612,0.6695,0.6778,0.6887],"weights":[[46,0.001073608608043498],[47,0.04656204981671613],[48,0.13570728507058236],[49,0.1545504093838114],[50,0.1586459558689172],[51,0.1642593889919971],[52,0.16892511386099474],[53,0.14124389780197777],[54,0.02901281283189584],[55,0.0000194777650640185]]},
  {"id":"hsc.r","svoFilterId":"Subaru/HSC.r","instrument":"subaru_hsc","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.616633,"pivotWavelengthUm":0.621844,"zeroPoint":null,"skyMagArcsec2":21.2,"psfFwhmArcsec":0.75,"qe":0.912399970588235,"psfWavelengthsUm":[0.55064,0.5591,0.5675899999999999,0.57609,0.5846100000000001,0.59314,0.60169,0.61026,0.61927,0.6278699999999999,0.6369199999999999,0.64598,0.6550600000000001,0.66459,0.67414,0.6837,0.69416],"weights":[[44,0.00011803609049197656],[45,0.0010971504382158157],[46,0.002531036518846592],[47,0.06407979524363218],[48,0.14096407530344165],[49,0.14607549675799084],[50,0.14908654676048427],[51,0.1508034842388711],[52,0.15025633933683735],[53,0.14219979409988354],[54,0.05103741082092243],[55,0.0014764737554750719],[56,0.00027436063490727353]]},
  {"id":"megacam.r_gen1","svoFilterId":"CFHT/MegaCam.r_1","instrument":"cfht_megacam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.620719,"pivotWavelengthUm":0.624527,"zeroPoint":26.5,"psfWavelengthsUm":[0.561,0.571,0.579,0.587,0.595,0.603,0.61,0.617,0.624,0.63,0.637,0.644,0.651,0.659,0.668,0.677,0.686],"weights":[[46,0.00047171337487493547],[47,0.017389842710911735],[48,0.11176956831016448],[49,0.15845640239330921],[50,0.17958051704755548],[51,0.19485425995534214],[52,0.17899699734826566],[53,0.13538598376757696],[54,0.02301852467698725],[55,0.00007619041501210566]]},
  {"id":"ps1.w","svoFilterId":"PAN-STARRS/PS1.w","instrument":"ps1_gpc1","throughputKind":"effective_area_m2","response":"photon","effectiveWavelengthUm":0.59807,"pivotWavelengthUm":0.628591,"zeroPoint":26.03616676066367,"psfWavelengthsUm":[0.426,0.456,0.481,0.506,0.531,0.554,0.577,0.599,0.621,0.643,0.664,0.685,0.707,0.73,0.752,0.778,0.802],"weights":[[37,0.00004044489664670892],[38,0.001858320619222441],[39,0.014213786330035779],[40,0.0238832343046408],[41,0.03126482628271268],[42,0.03648740912838881],[43,0.03914552809908129],[44,0.041717116331982315],[45,0.04382174070815286],[46,0.04674436605811651],[47,0.04992660967022673],[48,0.05266751451305799],[49,0.05564441738923669],[50,0.058794436320396846],[51,0.06210509969736679],[52,0.06512709166055865],[53,0.06672904394117857],[54,0.0682377039336853],[55,0.06886633147342294],[56,0.06481593882864378],[57,0.06756901774656188],[58,0.03870403118894694],[59,0.001627756538524501],[60,0.000008234339212195569]]},
  {"id":"omegacam.r_sdss","svoFilterId":"Paranal/OmegaCAM.r_SDSS","instrument":"vst_omegacam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.624129,"pivotWavelengthUm":0.628595,"zeroPoint":null,"skyMagArcsec2":21,"psfWavelengthsUm":[0.5610970000000001,0.5731149999999999,0.579121,0.588098,0.5940989999999999,0.603124,0.60912,0.618138,0.624184,0.633193,0.642197,0.651196,0.6601899999999999,0.669235,0.678218,0.6872520000000001,0.69628],"weights":[[46,0.00031907574048436153],[47,0.016050799524085106],[48,0.11051190254105783],[49,0.16403014745429548],[50,0.16757480629005933],[51,0.1623271986167392],[52,0.16106841498549898],[53,0.1519947123110028],[54,0.061276096312516216],[55,0.004844270091496716],[56,0.0000025761327639702874]]},
  {"id":"roman.wfi.f062","svoFilterId":"Roman/WFI.F062","instrument":"roman_wfi","throughputKind":"effective_area_m2","response":"photon","effectiveWavelengthUm":0.614154,"pivotWavelengthUm":0.62908,"zeroPoint":26.73386567784075,"psfFwhmArcsec":0.058,"psfWavelengthsUm":[0.49,0.51,0.53,0.55,0.565,0.58,0.595,0.61,0.625,0.64,0.655,0.67,0.685,0.7,0.72,0.735,0.75],"weights":[[42,0.00012541615137164582],[43,0.011386091101864587],[44,0.04723924951156844],[45,0.053266203005185024],[46,0.05734875605562067],[47,0.06418589401271518],[48,0.07284489990394054],[49,0.08179938842540588],[50,0.08853192593319893],[51,0.09194609260453454],[52,0.0933760718524432],[53,0.0926701495341435],[54,0.09247223614531902],[55,0.09103648425317765],[56,0.0568612386810634],[57,0.004906339285962821],[58,0.0000035635424847666807]]},
  {"id":"hst.acs.f625w","svoFilterId":"HST/ACS_WFC.F625W","instrument":"hst_acs_wfc","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.62662,"pivotWavelengthUm":0.631185,"zeroPoint":25.895,"psfWavelengthsUm":[0.5595,0.5706,0.58,0.5886,0.5972,0.6056,0.614,0.6221,0.6301,0.6383,0.6464,0.6548,0.663,0.6712,0.6797,0.6884,0.6977],"weights":[[46,0.00004033314973616299],[47,0.021494751232533128],[48,0.10466933606229795],[49,0.1426844941078448],[50,0.15560802314403013],[51,0.16506776279411672],[52,0.1684386357934934],[53,0.16681008551862836],[54,0.0747617400736242],[55,0.00042483812369526695]]},
  {"id":"megacam.r","svoFilterId":"CFHT/MegaCam.r","instrument":"cfht_megacam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.633565,"pivotWavelengthUm":0.638259,"zeroPoint":26.74,"psfWavelengthsUm":[0.56986,0.5782,0.5864,0.59445,0.60232,0.61,0.61747,0.62646,0.6358699999999999,0.64344,0.65271,0.66163,0.67023,0.6792,0.68963,0.69968,0.70968],"weights":[[47,0.0003780970184992667],[48,0.07858331126455391],[49,0.1576766626707334],[50,0.15684383446494024],[51,0.1559715514827206],[52,0.1566822432146272],[53,0.15307242177935257],[54,0.12523410876367638],[55,0.015557769340896355]]},
  {"id":"bass.r","svoFilterId":"BOK/BASS.r","instrument":"desi_legacy_imaging_surveys","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.634524,"pivotWavelengthUm":0.63902,"zeroPoint":null,"psfFwhmArcsec":1.47,"psfWavelengthsUm":[0.572,0.58,0.588,0.595,0.603,0.611,0.619,0.628,0.636,0.645,0.653,0.662,0.671,0.68,0.689,0.699,0.708],"weights":[[47,0.00017558483128478637],[48,0.06325316763928901],[49,0.1615638584729758],[50,0.1612807357622687],[51,0.15824278281285753],[52,0.15808878840715193],[53,0.1591088936073045],[54,0.12490735732081969],[55,0.013341161127755859],[56,0.000037670018292105586]]},
  {"id":"decam.r","svoFilterId":"CTIO/DECam.r","instrument":"ctio_blanco_decam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.637044,"pivotWavelengthUm":0.641765,"zeroPoint":26.653597,"skyMagArcsec2":21.125617,"psfFwhmArcsec":0.95,"qe":0.9,"psfWavelengthsUm":[0.5705,0.5795,0.588,0.597,0.6055,0.6145,0.623,0.6315,0.64,0.649,0.6575,0.666,0.6745,0.6835,0.693,0.702,0.711],"weights":[[46,0.00002241017534034732],[47,0.0014955479570443802],[48,0.06871038520456282],[49,0.14177632859459294],[50,0.14853815282450217],[51,0.15538747583229123],[52,0.16137887452868385],[53,0.16274008661954298],[54,0.13976956198741594],[55,0.02017912892759844],[56,0.0000020473484249444957]]},
  {"id":"hsc.nb656","svoFilterId":"Subaru/HSC.NB656_filter","instrument":"subaru_hsc","throughputKind":"filter_only","response":"photon","effectiveWavelengthUm":0.654118,"pivotWavelengthUm":0.654352,"zeroPoint":null,"qe":0.9387720588235291,"psfWavelengthsUm":[0.648,0.6495,0.6505,0.651,0.6515,0.6525,0.653,0.6535,0.6545,0.655,0.6555,0.6565,0.657,0.6575,0.6585,0.6595,0.6605],"weights":[[51,0.0613889156739682],[52,0.8719679260335947],[53,0.06664315829243703]]},
  {"id":"hst.wfc3.f657n","svoFilterId":"HST/WFC3_UVIS2.F657N","instrument":"hst_wfc3_uvis","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.656646,"pivotWavelengthUm":0.656658,"zeroPoint":22.659,"psfWavelengthsUm":[0.6502796387,0.6511798827999999,0.6519800781,0.6528,0.6536805176,0.6544,0.655180957,0.6558811523,0.6565812987999999,0.6573,0.6580817382999999,0.6588,0.6595821289,0.6603823242000001,0.6611825684,0.6621,0.6635832031],"weights":[[51,0.028192801461772696],[52,0.8413989469439747],[53,0.13040825159425268]]},
  {"id":"hst.acs.f658n","svoFilterId":"HST/ACS_WFC.F658N","instrument":"hst_acs_wfc","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.658596,"pivotWavelengthUm":0.658395,"zeroPoint":22.748,"psfWavelengthsUm":[0.6541,0.6551,0.6557,0.6562,0.6566,0.657,0.6575,0.6579,0.6584,0.6588,0.6593,0.6597,0.6602,0.6606,0.6611,0.6617,0.6628],"weights":[[51,0.0015520744057687717],[52,0.8212375465372428],[53,0.1772103790569884]]},
  {"id":"jwst.nircam_v2022.f070w","svoFilterId":"JWST/NIRCam.F070W","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.698843,"pivotWavelengthUm":0.703912,"zeroPoint":null,"psfFwhmArcsec":0.029,"qe":0.7255963235294116,"psfWavelengthsUm":[0.61815,0.63115,0.64315,0.65415,0.66515,0.67515,0.68515,0.69515,0.70415,0.71415,0.72415,0.73315,0.74215,0.75115,0.75915,0.76815,0.77715],"weights":[[49,0.00014649882381658445],[50,0.03954573655695878],[51,0.10513728117194147],[52,0.12871236560166807],[53,0.14324799016168124],[54,0.1549114016945789],[55,0.1683033409930311],[56,0.17883016066453503],[57,0.08068984067560163],[58,0.00047538365618713004]]},
  {"id":"jwst.nircam.f070w","svoFilterId":"JWST/NIRCam2025.F070W","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.699606,"pivotWavelengthUm":0.70471,"zeroPoint":27.199939362565107,"psfFwhmArcsec":0.029,"qe":0.7257580943352939,"psfWavelengthsUm":[0.6181500244,0.6311500244,0.6431500244,0.6541500244,0.6651500243999999,0.6761500243999999,0.6861500244,0.6961500244,0.7061500244,0.7151500244,0.7251500244,0.7341500244,0.7431500244,0.7511500244,0.7601500244,0.7691500244,0.7771500244],"weights":[[49,0.00015008730947158548],[50,0.03946426307781035],[51,0.10364208520635441],[52,0.1259255658219412],[53,0.14044843019516026],[54,0.1538420328027117],[55,0.16977883004877817],[56,0.18292156536985218],[57,0.08333607127477513],[58,0.0004910688931449224]]},
  {"id":"euclid.vis","svoFilterId":"Euclid/VIS.vis","instrument":"euclid_vis","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.686974,"pivotWavelengthUm":0.710337,"zeroPoint":25.76281141905945,"skyMagArcsec2":22.3,"psfFwhmArcsec":0.157,"psfWavelengthsUm":[0.548854,0.565844,0.582834,0.599824,0.6178130000000001,0.6358020000000001,0.653792,0.67378,0.692769,0.713757,0.734744,0.755732,0.778718,0.803704,0.8296879999999999,0.86067,0.898648],"weights":[[40,0.0000014021169941599606],[41,0.00012869016911686492],[42,0.00023377559479864068],[43,0.00021546595477809244],[44,0.0005629709612542414],[45,0.0009940366717107608],[46,0.0037764401376197024],[47,0.0498056471328636],[48,0.07048254247546772],[49,0.07227428078691503],[50,0.07330849881233657],[51,0.07372109068381277],[52,0.0737186038302747],[53,0.07365976289286048],[54,0.07354570801824181],[55,0.07309392991184423],[56,0.07194007293210494],[57,0.06983418833013855],[58,0.06599099726419845],[59,0.05977871329042612],[60,0.05060589341585628],[61,0.036215756900685014],[62,0.006035298512910462],[63,0.00007261096407685178],[64,0.000003622238713916756]]},
  {"id":"hsc.nb718","svoFilterId":"Subaru/HSC.NB718_filter","instrument":"subaru_hsc","throughputKind":"filter_only","response":"photon","effectiveWavelengthUm":0.716552,"pivotWavelengthUm":0.71658,"zeroPoint":null,"qe":0.9233630882352939,"psfWavelengthsUm":[0.7098800000000001,0.71119,0.7125,0.71338,0.71382,0.7146899999999999,0.71513,0.71601,0.71644,0.71732,0.7177600000000001,0.71863,0.71907,0.71995,0.72082,0.7217,0.72302],"weights":[[53,0.00003469910575868444],[54,0.4817093125314559],[55,0.5182272140225139],[56,0.000028774340271501943]]},
  {"id":"sdss.i","svoFilterId":"SLOAN/SDSS.i","instrument":"sdss_imaging_camera","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.745789,"pivotWavelengthUm":0.748998,"zeroPoint":null,"skyMagArcsec2":20.16,"gainEPerAdu":6,"psfWavelengthsUm":[0.688,0.698,0.7055,0.7105,0.718,0.723,0.7305,0.738,0.743,0.7505,0.758,0.768,0.778,0.7855,0.7955,0.8055,0.8155],"weights":[[51,0.00001304983913279],[52,0.0007212689513008733],[53,0.046193567787933126],[54,0.20429681854808074],[55,0.23549130258875953],[56,0.19833141364944834],[57,0.18174112607097526],[58,0.12242667420290713],[59,0.010704793292226174],[60,0.00007998506923595085]]},
  {"id":"lsst_v1.i","svoFilterId":"LSST/LSST.i","instrument":"rubin_lsstcam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.750097,"pivotWavelengthUm":0.753228,"zeroPoint":null,"psfWavelengthsUm":[0.6915,0.701,0.7079,0.7147,0.7218,0.7291,0.7362,0.7432,0.7503,0.7575,0.7677,0.7751,0.7826,0.7902,0.7979,0.8058,0.8161],"weights":[[52,0.000013936109928207276],[53,0.03541269462518482],[54,0.18098562956006614],[55,0.21782006801896078],[56,0.2048562465365848],[57,0.21352968495977553],[58,0.13775635695897187],[59,0.009625383230527827]]},
  {"id":"ps1.i","svoFilterId":"PAN-STARRS/PS1.i","instrument":"ps1_gpc1","throughputKind":"effective_area_m2","response":"photon","effectiveWavelengthUm":0.750303,"pivotWavelengthUm":0.753496,"zeroPoint":24.738884866663383,"skyMagArcsec2":20.3,"psfFwhmArcsec":1.19,"psfWavelengthsUm":[0.693,0.7,0.707,0.714,0.721,0.729,0.736,0.743,0.75,0.758,0.768,0.776,0.783,0.791,0.799,0.808,0.816],"weights":[[52,0.00003168205740613308],[53,0.03347590608119921],[54,0.18795833063456996],[55,0.21341464364953894],[56,0.2008165279086903],[57,0.20688021255992942],[58,0.14893661987212134],[59,0.00848607723654472]]},
  {"id":"megacam.i_gen2","svoFilterId":"CFHT/MegaCam.i_2","instrument":"cfht_megacam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.749731,"pivotWavelengthUm":0.754283,"zeroPoint":26.42479055006742,"psfWavelengthsUm":[0.6845,0.693,0.7005,0.708,0.7155,0.7235,0.7315,0.7395,0.748,0.7565,0.7685,0.7775,0.7875,0.798,0.809,0.822,0.8365],"weights":[[51,0.0000011706015943876687],[52,0.0011814496206693286],[53,0.07399138697222214],[54,0.19291859377953405],[55,0.19232153404111602],[56,0.17040576758940015],[57,0.16258324646285421],[58,0.1399783714756014],[59,0.06549339338055114],[60,0.0011250860764569974]]},
  {"id":"lsst.i","svoFilterId":"LSST/LSSTv19.i","instrument":"rubin_lsstcam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.751617,"pivotWavelengthUm":0.754928,"zeroPoint":null,"skyMagArcsec2":20.48,"psfWavelengthsUm":[0.6912,0.7009,0.7081,0.7151,0.7226,0.7302,0.7376,0.7449,0.7522,0.7597,0.77,0.7775,0.7851,0.7929,0.8007,0.8087,0.8191],"weights":[[52,0.0003616151748769297],[53,0.03669983752618434],[54,0.1751692000909482],[55,0.20903101596657542],[56,0.1999359831157267],[57,0.21135230532406885],[58,0.15232018667882216],[59,0.015129856122797372]]},
  {"id":"omegacam.i_sdss","svoFilterId":"Paranal/OmegaCAM.i_SDSS","instrument":"vst_omegacam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.750773,"pivotWavelengthUm":0.755508,"zeroPoint":null,"skyMagArcsec2":19.8,"psfWavelengthsUm":[0.684146,0.693175,0.699191,0.7082109999999999,0.717224,0.72323,0.732234,0.741233,0.750225,0.759267,0.768247,0.780266,0.789288,0.7983020000000001,0.810348,0.8223280000000001,0.837382],"weights":[[51,0.00019516763290636685],[52,0.0035528331253737644],[53,0.07723039779283307],[54,0.18197009955001453],[55,0.18442597043472783],[56,0.17176303879565694],[57,0.16461565876690432],[58,0.14284104509741227],[59,0.06960051545951108],[60,0.003693332837414902],[61,0.0001119405072448177]]},
  {"id":"megacam.i_gen1","svoFilterId":"CFHT/MegaCam.i_1","instrument":"cfht_megacam","throughputKind":"system_incl_atmosphere","response":"energy","effectiveWavelengthUm":0.761375,"pivotWavelengthUm":0.765353,"zeroPoint":26.38,"psfWavelengthsUm":[0.7,0.708,0.716,0.724,0.728,0.736,0.744,0.752,0.76,0.768,0.776,0.784,0.796,0.804,0.816,0.832,0.848],"weights":[[52,0.00032477254720521015],[53,0.011559601037736681],[54,0.13448421375240616],[55,0.22668222027478258],[56,0.20322157287037032],[57,0.17591076862764823],[58,0.14620582838901097],[59,0.08818986733692194],[60,0.01314658807685992],[61,0.00027213234488965884],[62,0.0000024347421684499844]]},
  {"id":"megacam.i","svoFilterId":"CFHT/MegaCam.i","instrument":"cfht_megacam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.76412,"pivotWavelengthUm":0.768293,"zeroPoint":26.22,"psfWavelengthsUm":[0.70204,0.7097899999999999,0.7148399999999999,0.7222,0.73164,0.73838,0.74475,0.75415,0.7630899999999999,0.77358,0.7819699999999999,0.7904,0.8003600000000001,0.8103199999999999,0.82137,0.83426,0.84777],"weights":[[53,0.005005853874691947],[54,0.143679416572913],[55,0.20652161379223444],[56,0.18679553848726344],[57,0.17987115399665582],[58,0.15746587443238358],[59,0.11010400995444047],[60,0.010556538889417441]]},
  {"id":"hst.acs.f775w","svoFilterId":"HST/ACS_WFC.F775W","instrument":"hst_acs_wfc","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.765244,"pivotWavelengthUm":0.769347,"zeroPoint":25.658,"psfWavelengthsUm":[0.6998,0.7102,0.7183,0.7258,0.7333,0.7409,0.7486,0.7565,0.7646,0.773,0.7819,0.7911,0.8009,0.8113,0.822,0.8338,0.8469],"weights":[[51,0.0000014183161816536007],[52,0.00043705156290447465],[53,0.011549567899475715],[54,0.12105345182483497],[55,0.20177564449541552],[56,0.20024309407792684],[57,0.18235587597719066],[58,0.16154224816132304],[59,0.11113246433441552],[60,0.009908803502660426],[61,3.798476710440643e-7]]},
  {"id":"hsc.i2","svoFilterId":"Subaru/HSC.i2_filter","instrument":"subaru_hsc","throughputKind":"filter_only","response":"energy","effectiveWavelengthUm":0.767662,"pivotWavelengthUm":0.772072,"zeroPoint":null,"qe":0.8976685196078433,"psfWavelengthsUm":[0.70114,0.709,0.71732,0.72521,0.73355,0.7419,0.75026,0.75908,0.76791,0.7771899999999999,0.7864899999999999,0.79624,0.80601,0.81624,0.8264799999999999,0.8376299999999999,0.84925],"weights":[[51,0.000015439324802911057],[52,0.0007626150093506796],[53,0.007158192851756316],[54,0.13069703534468],[55,0.1882527393177879],[56,0.18340469921529723],[57,0.17681429221792824],[58,0.1690862785590329],[59,0.12761546184679864],[60,0.01532394908967971],[61,0.0008692972228854512]]},
  {"id":"hsc.i","svoFilterId":"Subaru/HSC.i","instrument":"subaru_hsc","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.768236,"pivotWavelengthUm":0.772701,"zeroPoint":null,"skyMagArcsec2":20.4,"psfFwhmArcsec":0.61,"qe":0.8972343333333332,"psfWavelengthsUm":[0.70114,0.709,0.71732,0.72565,0.7339899999999999,0.7419,0.75026,0.75908,0.7701100000000001,0.77896,0.78782,0.79713,0.8069,0.81713,0.82737,0.8380799999999999,0.84969],"weights":[[51,0.000015057539466942031],[52,0.0007501229147153714],[53,0.007129471854318255],[54,0.13050725527700363],[55,0.187309061924253],[56,0.17626635410927557],[57,0.1785456502606437],[58,0.17155359926847621],[59,0.13080580287866003],[60,0.01619481388156841],[61,0.0009228100916188586]]},
  {"id":"gaia.rp","svoFilterId":"GAIA/GAIA3.Grp","instrument":"gaia_astro_photometer","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.761996,"pivotWavelengthUm":0.776902,"zeroPoint":25.104,"psfWavelengthsUm":[0.636,0.651,0.667,0.682,0.697,0.712,0.728,0.744,0.761,0.778,0.796,0.815,0.834,0.856,0.88,0.911,0.957],"weights":[[50,0.0012843559426958674],[51,0.05262743584747939],[52,0.09191141770074102],[53,0.09521909102677735],[54,0.09608275586231742],[55,0.0965394403051436],[56,0.09646953492130857],[57,0.09343129150803896],[58,0.09089819524941217],[59,0.08440164826623718],[60,0.072471974456209],[61,0.05747016482112141],[62,0.039716505913055276],[63,0.02227463167532927],[64,0.007992608746409181],[65,0.001152161693342396],[66,0.00005678606438214652]]},
  {"id":"decam.i","svoFilterId":"CTIO/DECam.i","instrument":"ctio_blanco_decam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.77743,"pivotWavelengthUm":0.781458,"zeroPoint":null,"skyMagArcsec2":20.3,"psfFwhmArcsec":0.88,"qe":0.9,"psfWavelengthsUm":[0.711,0.7195,0.728,0.736,0.744,0.7525,0.762,0.772,0.78,0.7885,0.7975,0.806,0.815,0.8245,0.8335,0.843,0.852],"weights":[[52,0.0000011386040238526215],[53,0.000614017302284539],[54,0.06759964019681043],[55,0.18360672552863988],[56,0.1794793809207988],[57,0.19115425919755955],[58,0.19078085396450253],[59,0.16526334391345776],[60,0.02150064037192277]]},
  {"id":"hst.wfc3.f814w","svoFilterId":"HST/WFC3_UVIS2.F814W","instrument":"hst_wfc3_uvis","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.795484,"pivotWavelengthUm":0.80293,"zeroPoint":25.126,"psfWavelengthsUm":[0.7099,0.7181979004,0.7268,0.7357,0.7447,0.7544,0.7644,0.7751,0.7869,0.7994,0.813,0.8284,0.8451,0.8639,0.8848,0.9093,0.9399],"weights":[[53,0.00017207569862426567],[54,0.07448661655115515],[55,0.17440914236525543],[56,0.16200827698603879],[57,0.1406517843979899],[58,0.12049577515462696],[59,0.10307272156618792],[60,0.08862418705793511],[61,0.07378627373709366],[62,0.05244445587250646],[63,0.009845307913225382],[64,0.0000033826993609210865]]},
  {"id":"hst.acs.f814w","svoFilterId":"HST/ACS_WFC.F814W","instrument":"hst_acs_wfc","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.797339,"pivotWavelengthUm":0.804553,"zeroPoint":25.937,"psfWavelengthsUm":[0.70665,0.71895,0.72895,0.7387,0.7485,0.7588000488,0.7693,0.78055,0.7921,0.8043000488,0.8172999512,0.8313,0.8466,0.8634,0.88275,0.90605,0.9361],"weights":[[52,0.000003385285138012056],[53,0.003576245427107657],[54,0.07251881551238945],[55,0.151981679007896],[56,0.15554751440970244],[57,0.1446551659519754],[58,0.13141019858207298],[59,0.11468293971319245],[60,0.0956777126959186],[61,0.07434507452624332],[62,0.04904581937301727],[63,0.006555016766749547],[64,4.327485969995023e-7]]},
  {"id":"hsc.nb816","svoFilterId":"Subaru/HSC.NB816_filter","instrument":"subaru_hsc","throughputKind":"filter_only","response":"photon","effectiveWavelengthUm":0.816771,"pivotWavelengthUm":0.816809,"zeroPoint":null,"qe":0.8694038039215687,"psfWavelengthsUm":[0.81001,0.81179,0.8126800000000001,0.81357,0.81401,0.8149,0.81535,0.81624,0.8166800000000001,0.81757,0.81802,0.81891,0.81935,0.82025,0.82114,0.8220299999999999,0.82381],"weights":[[57,0.008165501402374032],[58,0.8388638578360575],[59,0.1529706407615684]]},
  {"id":"ps1.z","svoFilterId":"PAN-STARRS/PS1.z","instrument":"ps1_gpc1","throughputKind":"effective_area_m2","response":"photon","effectiveWavelengthUm":0.866836,"pivotWavelengthUm":0.86742,"zeroPoint":24.325203629825545,"skyMagArcsec2":19.5,"psfFwhmArcsec":1.14,"psfWavelengthsUm":[0.819,0.826,0.831,0.837,0.842,0.848,0.854,0.86,0.865,0.871,0.877,0.884,0.89,0.897,0.904,0.912,0.92],"weights":[[57,0.0007481424142279497],[58,0.11218654548540387],[59,0.30997039449176406],[60,0.303614554816427],[61,0.2350809749195616],[62,0.03838640455897669],[63,0.000012983313638835458]]},
  {"id":"lsst.z","svoFilterId":"LSST/LSSTv19.z","instrument":"rubin_lsstcam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.866827,"pivotWavelengthUm":0.867499,"zeroPoint":null,"skyMagArcsec2":19.6,"psfWavelengthsUm":[0.8164,0.8249,0.8309,0.8367,0.8424,0.8481,0.8539,0.8598,0.8657,0.8717,0.8778,0.884,0.8904,0.8971,0.9044,0.9122,0.922],"weights":[[57,0.001979680286186588],[58,0.11882999469791697],[59,0.30033255969886097],[60,0.3021683522493918],[61,0.23331574109679493],[62,0.04337152855393301],[63,0.000002143416915758167]]},
  {"id":"lsst_v1.z","svoFilterId":"LSST/LSST.z","instrument":"rubin_lsstcam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.86789,"pivotWavelengthUm":0.868506,"zeroPoint":null,"psfWavelengthsUm":[0.8171,0.8262,0.8324,0.8381,0.8438,0.8496,0.8554,0.8612,0.8671,0.873,0.879,0.8851,0.8912,0.8977,0.9048,0.912,0.9219],"weights":[[57,0.001169114676531743],[58,0.1092015314145243],[59,0.2965620300034068],[60,0.3084521834037642],[61,0.24146898345325668],[62,0.04314615704851619]]},
  {"id":"roman.wfi.f087","svoFilterId":"Roman/WFI.F087","instrument":"roman_wfi","throughputKind":"effective_area_m2","response":"photon","effectiveWavelengthUm":0.865097,"pivotWavelengthUm":0.869598,"zeroPoint":26.401455823979617,"psfFwhmArcsec":0.073,"psfWavelengthsUm":[0.765,0.78,0.79,0.805,0.815,0.83,0.84,0.855,0.865,0.88,0.89,0.905,0.92,0.93,0.945,0.955,0.975],"weights":[[54,8.097330114568597e-8],[55,0.0015305176011711139],[56,0.05136602570598541],[57,0.12760441723139052],[58,0.1368799733884154],[59,0.1405183427292665],[60,0.14574104303895172],[61,0.15179055826689247],[62,0.15056145780765592],[63,0.08758132519907162],[64,0.006423608402704596],[65,0.0000026496551936320693]]},
  {"id":"vista.z","svoFilterId":"Paranal/VISTA.Z","instrument":"vista_vircam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.878899,"pivotWavelengthUm":0.879359,"zeroPoint":26.03,"skyMagArcsec2":19.2,"psfWavelengthsUm":[0.831,0.838,0.844,0.85,0.856,0.862,0.868,0.874,0.879,0.885,0.891,0.896,0.902,0.908,0.913,0.919,0.926],"weights":[[57,0.000036017799997766455],[58,0.03384386108296408],[59,0.249432063767111],[60,0.3207331085155334],[61,0.3168732789059164],[62,0.07905305732264628],[63,0.000028612605831144603]]},
  {"id":"megacam.z_gen1","svoFilterId":"CFHT/MegaCam.z_1","instrument":"cfht_megacam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.879344,"pivotWavelengthUm":0.8815,"zeroPoint":25.34,"psfWavelengthsUm":[0.8185,0.8265,0.8325,0.8385,0.8435,0.8495,0.8555,0.8615,0.8685,0.8755,0.8835,0.8925,0.9035,0.9155,0.9315,0.9605,0.9985],"weights":[[57,0.002296454252648946],[58,0.1041434468566376],[59,0.29345676727701053],[60,0.25088661473410195],[61,0.1656699750674762],[62,0.08628936773752244],[63,0.05799320660666703],[64,0.030203560883888102],[65,0.008859147707424934],[66,0.00020145887662210665]]},
  {"id":"ukidss.z","svoFilterId":"UKIRT/UKIDSS.Z","instrument":"ukirt_wfcam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.8817,"pivotWavelengthUm":0.882635,"zeroPoint":null,"skyMagArcsec2":19.2,"psfWavelengthsUm":[0.8345,0.8425,0.849,0.8545,0.8605,0.866,0.8715,0.8775,0.8825,0.888,0.8935,0.899,0.9045,0.91,0.9155,0.921,0.927],"weights":[[58,0.018626316759984086],[59,0.2204883698986462],[60,0.33373172997900097],[61,0.33364192980519697],[62,0.09349059915095775],[63,0.00002105440621407953]]},
  {"id":"omegacam.z_sdss","svoFilterId":"Paranal/OmegaCAM.z_SDSS","instrument":"vst_omegacam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.888162,"pivotWavelengthUm":0.888856,"zeroPoint":null,"psfWavelengthsUm":[0.840357,0.846361,0.8523620000000001,0.858359,0.8613850000000001,0.8673780000000001,0.8734219999999999,0.876389,0.8824280000000001,0.88841,0.894444,0.9004190000000001,0.909458,0.9184889999999999,0.930465,0.9424809999999999,0.9575370000000001],"weights":[[57,0.000013236279288754231],[58,0.008285975276955446],[59,0.20457159449901638],[60,0.35088243934620345],[61,0.24622864674465975],[62,0.15049762420933027],[63,0.03866824037532771],[64,0.0008522432692182826]]},
  {"id":"hsc.z","svoFilterId":"Subaru/HSC.z","instrument":"subaru_hsc","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.890654,"pivotWavelengthUm":0.89085,"zeroPoint":null,"skyMagArcsec2":19.5,"psfFwhmArcsec":0.68,"qe":0.8019372549019607,"psfWavelengthsUm":[0.852,0.858,0.864,0.868,0.872,0.876,0.88,0.886,0.89,0.894,0.898,0.904,0.908,0.914,0.918,0.924,0.932],"weights":[[58,0.0004803512552667336],[59,0.10283688736993703],[60,0.390206049074162],[61,0.38220985335755486],[62,0.12364238392232867],[63,0.0006244750207505795]]},
  {"id":"sdss.z","svoFilterId":"SLOAN/SDSS.z","instrument":"sdss_imaging_camera","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.892278,"pivotWavelengthUm":0.894671,"zeroPoint":null,"skyMagArcsec2":18.96,"gainEPerAdu":6,"psfWavelengthsUm":[0.823,0.8355,0.843,0.8505,0.8555,0.863,0.868,0.8755,0.883,0.8905,0.898,0.908,0.9205,0.933,0.953,0.9755,1.0055],"weights":[[56,0.000010979544719887722],[57,0.0019329852217453013],[58,0.05702188517905886],[59,0.22173093459473245],[60,0.26914999402159834],[61,0.1952514992141007],[62,0.11553882679846415],[63,0.08474277595422149],[64,0.040469498561973856],[65,0.010798776168853308],[66,0.00296562078024369],[67,0.0003862239602879413]]},
  {"id":"megacam.z","svoFilterId":"CFHT/MegaCam.z","instrument":"cfht_megacam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.896953,"pivotWavelengthUm":0.897962,"zeroPoint":25.02,"psfWavelengthsUm":[0.8492,0.85403,0.8588600000000001,0.8636799999999999,0.8685,0.8733200000000001,0.87813,0.88294,0.88774,0.89494,0.90212,0.9092899999999999,0.9164399999999999,0.92596,0.94229,0.96114,0.9845200000000001],"weights":[[58,0.0005719499479839404],[59,0.1435153011616814],[60,0.36353533095995877],[61,0.25159808879426293],[62,0.13406898285582358],[63,0.08499234215780813],[64,0.02167858506642262],[65,0.00003941905605877475]]},
  {"id":"jwst.nircam_v2022.f090w","svoFilterId":"JWST/NIRCam.F090W","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.898498,"pivotWavelengthUm":0.902153,"zeroPoint":null,"psfFwhmArcsec":0.033,"qe":0.7750149999999999,"psfWavelengthsUm":[0.80055,0.81355,0.82555,0.83855,0.85055,0.86255,0.87555,0.88755,0.89955,0.91255,0.92455,0.93655,0.94955,0.96155,0.97455,0.98755,1.00055],"weights":[[56,4.032065647997339e-9],[57,0.027745864224084888],[58,0.12655115818707863],[59,0.14501231449964977],[60,0.15128229295825013],[61,0.15533377704302953],[62,0.16034829887507934],[63,0.16189729393758237],[64,0.07107093089199598],[65,0.0007580653511834634]]},
  {"id":"jwst.nircam.f090w","svoFilterId":"JWST/NIRCam2025.F090W","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.89875,"pivotWavelengthUm":0.9024,"zeroPoint":27.49802760372837,"psfFwhmArcsec":0.033,"qe":0.7750738205882354,"psfWavelengthsUm":[0.8005499878,0.8135499878,0.8265499878000001,0.8385499878,0.8505499878,0.8635499878,0.8755499878,0.8875499878,0.8995499878000001,0.9125499878000001,0.9245499878000001,0.9375499878000001,0.9495499878000001,0.9625499878,0.9745499878,0.9875499878,1.000549988],"weights":[[57,0.027327696802148468],[58,0.1256503899966638],[59,0.14473438585331275],[60,0.15128412624715698],[61,0.15557436470655095],[62,0.16064283130048593],[63,0.16250905579811434],[64,0.07151659744594674],[65,0.0007605518496201563]]},
  {"id":"hst.acs.f850lp","svoFilterId":"HST/ACS_WFC.F850LP","instrument":"hst_acs_wfc","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":0.900499,"pivotWavelengthUm":0.903148,"zeroPoint":24.851,"psfWavelengthsUm":[0.8264,0.8386,0.847,0.8545,0.8617,0.8689,0.8763,0.884,0.8921,0.9008,0.9101,0.9203,0.9316,0.9445,0.9605,0.9828,1.0224],"weights":[[56,0.0000016605057259247613],[57,0.0008101348670312115],[58,0.04093126650025691],[59,0.19205754909141717],[60,0.24448355277241984],[61,0.20550401007975994],[62,0.15140191126948593],[63,0.09117943918456496],[64,0.047828092468217516],[65,0.021138023780499154],[66,0.004650826146402821],[67,0.000013533334218467867]]},
  {"id":"decam.z","svoFilterId":"CTIO/DECam.z","instrument":"ctio_blanco_decam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.915488,"pivotWavelengthUm":0.916885,"zeroPoint":26.545675,"skyMagArcsec2":18.753208,"psfFwhmArcsec":0.83,"qe":0.75,"psfWavelengthsUm":[0.852,0.8595,0.8665,0.874,0.881,0.888,0.8955,0.9035,0.911,0.919,0.927,0.9375,0.9495,0.961,0.971,0.9815,0.993],"weights":[[58,0.00036530249322101093],[59,0.08176169307915732],[60,0.24989641456923262],[61,0.24680229557051073],[62,0.19170455884338536],[63,0.18192207272375527],[64,0.04754087564712899],[65,0.0000067870736086763335]]},
  {"id":"mzls.z","svoFilterId":"KPNO/MzLS.z","instrument":"desi_legacy_imaging_surveys","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.918547,"pivotWavelengthUm":0.920033,"zeroPoint":null,"psfFwhmArcsec":1.01,"psfWavelengthsUm":[0.855,0.863,0.87,0.877,0.884,0.891,0.898,0.906,0.914,0.923,0.932,0.942,0.953,0.963,0.973,0.984,0.995],"weights":[[58,0.00030152935260789143],[59,0.06323796781618311],[60,0.24577164521291928],[61,0.24227388641788153],[62,0.20081099188093737],[63,0.19139672090672386],[64,0.056088357790900566],[65,0.00011890062184625003]]},
  {"id":"hsc.nb921","svoFilterId":"Subaru/HSC.NB921_filter","instrument":"subaru_hsc","throughputKind":"filter_only","response":"photon","effectiveWavelengthUm":0.920205,"pivotWavelengthUm":0.920459,"zeroPoint":null,"qe":0.7715248529411763,"psfWavelengthsUm":[0.9124,0.9142,0.9154,0.91635,0.9172,0.918,0.9188,0.9196,0.9204,0.9212,0.922,0.9228,0.9236,0.9245,0.9255,0.92675,0.9287],"weights":[[60,0.00005289217076934748],[61,0.5495536853426677],[62,0.4502615365034086],[63,0.00013188598315438518]]},
  {"id":"hsc.nb926","svoFilterId":"Subaru/HSC.NB926_filter","instrument":"subaru_hsc","throughputKind":"filter_only","response":"photon","effectiveWavelengthUm":0.925475,"pivotWavelengthUm":0.925346,"zeroPoint":null,"qe":0.7536979411764705,"psfWavelengthsUm":[0.917,0.9188,0.9202,0.9211,0.922,0.9229,0.9238,0.9242,0.9251,0.926,0.927,0.9279,0.9288,0.9297,0.9306,0.9319,0.9337],"weights":[[60,0.000009127342746875036],[61,0.40309460822901855],[62,0.5966041773526716],[63,0.0002920870755629212]]},
  {"id":"hsc.ib945","svoFilterId":"Subaru/HSC.IB945_filter","instrument":"subaru_hsc","throughputKind":"filter_only","response":"photon","effectiveWavelengthUm":0.944219,"pivotWavelengthUm":0.944704,"zeroPoint":null,"qe":0.6630801470588236,"psfWavelengthsUm":[0.92785,0.93101,0.9328200000000001,0.9350700000000001,0.9368799999999999,0.9386899999999999,0.9404899999999999,0.94275,0.9445600000000001,0.94637,0.9481700000000001,0.9504299999999999,0.95224,0.95405,0.95631,0.95857,0.96219],"weights":[[61,0.05572287921328928],[62,0.7199285281476303],[63,0.22405941443696092],[64,0.00028917820211947314]]},
  {"id":"ps1.y","svoFilterId":"PAN-STARRS/PS1.y","instrument":"ps1_gpc1","throughputKind":"effective_area_m2","response":"photon","effectiveWavelengthUm":0.96136,"pivotWavelengthUm":0.962779,"zeroPoint":23.33290494215288,"skyMagArcsec2":18.3,"psfFwhmArcsec":1.09,"psfWavelengthsUm":[0.92,0.925,0.928,0.932,0.937,0.941,0.946,0.951,0.957,0.962,0.968,0.974,0.981,0.988,0.998,1.011,1.034],"weights":[[60,0.00002387491789079868],[61,0.09325911437853893],[62,0.39636961927319997],[63,0.31493901138947217],[64,0.14986246233153408],[65,0.03848037665111218],[66,0.006813836759338866],[67,0.00025170429891307913]]},
  {"id":"hsc.nb973","svoFilterId":"Subaru/HSC.NB973_filter","instrument":"subaru_hsc","throughputKind":"filter_only","response":"photon","effectiveWavelengthUm":0.969723,"pivotWavelengthUm":0.969719,"zeroPoint":null,"qe":0.5440423529411768,"psfWavelengthsUm":[0.96083,0.96355,0.96491,0.9658100000000001,0.96672,0.96762,0.9685299999999999,0.96898,0.9698899999999999,0.97034,0.97125,0.9717,0.9726,0.97351,0.9744200000000001,0.97578,0.9780399999999999],"weights":[[62,0.11973376190307086],[63,0.8644064093169223],[64,0.015859828780006812]]},
  {"id":"lsst_v1.y","svoFilterId":"LSST/LSST.y","instrument":"rubin_lsstcam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.971182,"pivotWavelengthUm":0.973005,"zeroPoint":null,"psfWavelengthsUm":[0.9203,0.9274,0.9336,0.9399,0.9455,0.9513,0.9572,0.963,0.9686,0.9743,0.9806,0.9871,0.9942,1.0024,1.0121,1.0244,1.0452],"weights":[[61,0.06347145604332496],[62,0.3079256877140405],[63,0.3330521827743351],[64,0.21284045998244014],[65,0.07291474306406663],[66,0.009612911251332434],[67,0.00018255917046010038]]},
  {"id":"lsst.y","svoFilterId":"LSST/LSSTv19.y","instrument":"rubin_lsstcam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.973259,"pivotWavelengthUm":0.975052,"zeroPoint":null,"skyMagArcsec2":18.61,"psfWavelengthsUm":[0.9231,0.9307,0.9376,0.9429,0.9486,0.9542,0.9598,0.9653,0.9706,0.9762,0.9822,0.9886,0.9956,1.0035,1.013,1.0251,1.0456],"weights":[[60,0.00024234534035944471],[61,0.045943351214569314],[62,0.2972323557714348],[63,0.3488714000822084],[64,0.2222126806806688],[65,0.0755260502560921],[66,0.009788822590873198],[67,0.0001829940637938026]]},
  {"id":"hsc.y","svoFilterId":"Subaru/HSC.Y","instrument":"subaru_hsc","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.975962,"pivotWavelengthUm":0.977507,"zeroPoint":null,"skyMagArcsec2":18.6,"psfFwhmArcsec":0.68,"psfWavelengthsUm":[0.93,0.94,0.944,0.95,0.954,0.958,0.964,0.968,0.974,0.978,0.984,0.99,0.996,1.002,1.012,1.022,1.044],"weights":[[60,0.00006301864382898241],[61,0.018242485550267737],[62,0.2717372869906342],[63,0.3948630595860219],[64,0.23874990649680797],[65,0.0695687727636119],[66,0.006774859895980529],[67,6.10072846937334e-7]]},
  {"id":"decam.y","svoFilterId":"CTIO/DECam.Y","instrument":"ctio_blanco_decam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":0.988645,"pivotWavelengthUm":0.989611,"zeroPoint":null,"skyMagArcsec2":18,"psfFwhmArcsec":0.9,"psfWavelengthsUm":[0.9515,0.9565,0.961,0.965,0.969,0.973,0.977,0.9815,0.9855,0.99,0.9945,0.9995,1.005,1.0115,1.019,1.029,1.0475],"weights":[[61,0.00012143519128494525],[62,0.11011417866538804],[63,0.45626305797456024],[64,0.32587905256118266],[65,0.10031663963725762],[66,0.007305635970326543]]},
  {"id":"vista.y","svoFilterId":"Paranal/VISTA.Y","instrument":"vista_vircam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":1.019644,"pivotWavelengthUm":1.021071,"zeroPoint":25.68,"skyMagArcsec2":17.9,"psfWavelengthsUm":[0.971,0.98,0.986,0.992,0.998,1.004,1.01,1.015,1.02,1.026,1.032,1.038,1.043,1.049,1.054,1.061,1.071],"weights":[[61,0.00007730337300436631],[62,0.008039719545684047],[63,0.18946925495221736],[64,0.3753867670943849],[65,0.3480422251217864],[66,0.07783289239327949],[67,0.0011465600462728118],[68,0.000005277473370707199]]},
  {"id":"ukidss.y","svoFilterId":"UKIRT/UKIDSS.Y","instrument":"ukirt_wfcam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":1.0305,"pivotWavelengthUm":1.031407,"zeroPoint":null,"skyMagArcsec2":17.9,"psfWavelengthsUm":[0.979,0.987,0.994,1.0005,1.0065,1.0125,1.019,1.025,1.031,1.037,1.0435,1.0495,1.0555,1.0615,1.0675,1.074,1.082],"weights":[[62,0.0007909847264812401],[63,0.12816556000379253],[64,0.3378075939047615],[65,0.3609366319714533],[66,0.16986670790538896],[67,0.0024325214881223394]]},
  {"id":"hst.wfc3.f105w","svoFilterId":"HST/WFC3_IR.F105W","instrument":"hst_wfc3_ir","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":1.043083,"pivotWavelengthUm":1.055025,"zeroPoint":26.266,"psfWavelengthsUm":[0.9142508788999999,0.932,0.949,0.9662649414,0.983,1.000274121,1.018,1.035,1.051,1.068,1.085,1.102,1.119,1.137,1.155,1.173,1.191],"weights":[[59,0.0000012260173309463179],[60,0.0005034931136986082],[61,0.05562846414114469],[62,0.11479243959210142],[63,0.12106379796809467],[64,0.12511881836234873],[65,0.1325094671634609],[66,0.1354784502020369],[67,0.13573735451806612],[68,0.1353481296915706],[69,0.04378917608161736],[70,0.00002918314852905692]]},
  {"id":"roman.wfi.f106","svoFilterId":"Roman/WFI.F106","instrument":"roman_wfi","throughputKind":"effective_area_m2","response":"photon","effectiveWavelengthUm":1.046504,"pivotWavelengthUm":1.056652,"zeroPoint":26.46065362928786,"psfFwhmArcsec":0.087,"psfWavelengthsUm":[0.93,0.945,0.96,0.975,0.99,1.005,1.02,1.035,1.05,1.065,1.085,1.1,1.115,1.13,1.15,1.165,1.185],"weights":[[60,0.00004557170884263365],[61,0.016151340557601205],[62,0.10807548046850585],[63,0.14360246391979867],[64,0.1434413436054601],[65,0.14269172893700177],[66,0.14320972740148688],[67,0.14333524023172223],[68,0.12562081913267806],[69,0.03348173037253096],[70,0.0003445536643716539]]},
  {"id":"euclid.nisp.y","svoFilterId":"Euclid/NISP.Y","instrument":"euclid_nisp_p","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":1.06886,"pivotWavelengthUm":1.078539,"zeroPoint":24.95,"skyMagArcsec2":22.1,"psfFwhmArcsec":0.35,"psfWavelengthsUm":[0.956,0.97,0.984,0.999,1.013,1.028,1.042,1.057,1.073,1.088,1.104,1.121,1.137,1.154,1.17,1.187,1.204],"weights":[[61,8.906301918594515e-7],[62,0.035506514916787704],[63,0.13969460306928044],[64,0.1484932018348688],[65,0.1479565306719986],[66,0.1463394756630902],[67,0.14605616936692345],[68,0.14761453856855938],[69,0.08714103197219074],[70,0.0011970433061087523]]},
  {"id":"hst.wfc3.f110w","svoFilterId":"HST/WFC3_IR.F110W","instrument":"hst_wfc3_ir","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":1.120052,"pivotWavelengthUm":1.153446,"zeroPoint":26.822,"psfFwhmArcsec":0.13,"psfWavelengthsUm":[0.9132505859000001,0.9432586914,0.9722666015999999,1.001,1.029282031,1.057289648,1.085297168,1.1133047850000002,1.142,1.171,1.2,1.229336328,1.259,1.288352344,1.319,1.35,1.384],"weights":[[59,3.682634466760904e-7],[60,0.002975449808259955],[61,0.04339001045119492],[62,0.06739920118107671],[63,0.0722068979546823],[64,0.0748977965012307],[65,0.07967482824991273],[66,0.08240898106796644],[67,0.08355351973196967],[68,0.08563794950126422],[69,0.08787146138765951],[70,0.08986681408956144],[71,0.09094106722754705],[72,0.08887902450969419],[73,0.04962511271076251],[74,0.0006715173637710332]]},
  {"id":"jwst.nircam.f115w","svoFilterId":"JWST/NIRCam2025.F115W","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":1.143159,"pivotWavelengthUm":1.154078,"zeroPoint":27.572274828679287,"psfFwhmArcsec":0.04,"qe":0.8151199954588239,"psfWavelengthsUm":[1.017200012,1.035199951,1.052199951,1.0691999509999999,1.088199951,1.105199951,1.122199951,1.139199951,1.155199951,1.170199951,1.185199951,1.2001999509999999,1.216199951,1.231199951,1.246199951,1.261199951,1.276199951],"weights":[[63,0.0011199723619366932],[64,0.06290725754885959],[65,0.12731196416517276],[66,0.1300831965554136],[67,0.14193823776617448],[68,0.16161766892740836],[69,0.1673197720170517],[70,0.16712825270409737],[71,0.04050014338093366],[72,0.0000735345729517049]]},
  {"id":"jwst.nircam_v2022.f115w","svoFilterId":"JWST/NIRCam.F115W","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":1.143362,"pivotWavelengthUm":1.154261,"zeroPoint":null,"psfFwhmArcsec":0.04,"qe":0.815137647058824,"psfWavelengthsUm":[1.0172,1.0352,1.0522,1.0702,1.0882,1.1052,1.1222,1.1392,1.1552,1.1702,1.1852,1.2012,1.2162,1.2322,1.2462,1.2612,1.2762],"weights":[[63,0.0011114226768272055],[64,0.06254512073330644],[65,0.12663527831983531],[66,0.12989380966376413],[67,0.1421902715451168],[68,0.1617416960001511],[69,0.16795065958980845],[70,0.16742003572397182],[71,0.04043351220330132],[72,0.000078193543917246]]},
  {"id":"2mass.j","svoFilterId":"2MASS/2MASS.J","instrument":"twomass_camera","throughputKind":"relative_normalised_peak1","response":"photon","effectiveWavelengthUm":1.235,"pivotWavelengthUm":1.239309,"zeroPoint":null,"skyMagArcsec2":16.8,"psfWavelengthsUm":[1.112,1.14,1.167,1.179,1.188,1.202,1.216,1.227,1.24,1.247,1.26,1.275,1.292,1.305,1.316,1.326,1.343],"weights":[[65,0.00009072721140961944],[66,0.017936522608867276],[67,0.0796020709644745],[68,0.15248034240761993],[69,0.2091361033946792],[70,0.22443537184873022],[71,0.20220928176678818],[72,0.11070270294865893],[73,0.003096626437437522],[74,0.0003102504113345924]]},
  {"id":"hst.wfc3.f125w","svoFilterId":"HST/WFC3_IR.F125W","instrument":"hst_wfc3_ir","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":1.236355,"pivotWavelengthUm":1.248607,"zeroPoint":26.229,"qe":0.7822812436764703,"psfWavelengthsUm":[1.106803027,1.123807617,1.140812305,1.158,1.175,1.192,1.209330859,1.226835644,1.244,1.261345019,1.2793499019999999,1.29685459,1.31535957,1.333,1.351869629,1.370874707,1.3903799810000002],"weights":[[65,0.0000198224486096584],[66,0.03128875642262754],[67,0.13118591857144452],[68,0.1446496091720512],[69,0.1485946089456426],[70,0.1522639322656877],[71,0.15358118862281245],[72,0.15298215334385648],[73,0.08448923226484142],[74,0.0009447779424262929]]},
  {"id":"ukidss.j","svoFilterId":"UKIRT/UKIDSS.J","instrument":"ukirt_wfcam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":1.2483,"pivotWavelengthUm":1.250118,"zeroPoint":null,"skyMagArcsec2":17,"psfWavelengthsUm":[1.1705,1.1815,1.1915,1.202,1.212,1.2215,1.2305,1.2405,1.2495,1.2585,1.2685,1.278,1.287,1.296,1.3055,1.3155,1.327],"weights":[[67,0.0017399593066870613],[68,0.12135902708812998],[69,0.26085577173802],[70,0.2834270599252523],[71,0.26873582598162],[72,0.0638358060234156],[73,0.00004654993687512264]]},
  {"id":"vista.j","svoFilterId":"Paranal/VISTA.J","instrument":"vista_vircam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":1.248104,"pivotWavelengthUm":1.252525,"zeroPoint":26.290000000000003,"skyMagArcsec2":17.4,"psfWavelengthsUm":[1.169,1.18,1.191,1.201,1.211,1.221,1.231,1.24,1.25,1.26,1.271,1.282,1.293,1.303,1.313,1.323,1.336],"weights":[[66,1.708677494709181e-7],[67,0.002439429236954637],[68,0.1267961976086955],[69,0.25587820323444915],[70,0.26209186989497457],[71,0.2545431966142393],[72,0.09733188423564539],[73,0.0009153465427317474],[74,0.0000037017645602054665]]},
  {"id":"roman.wfi.f129","svoFilterId":"Roman/WFI.F129","instrument":"roman_wfi","throughputKind":"effective_area_m2","response":"photon","effectiveWavelengthUm":1.275999,"pivotWavelengthUm":1.290134,"zeroPoint":26.476713629304484,"psfFwhmArcsec":0.106,"psfWavelengthsUm":[1.135,1.155,1.175,1.19,1.21,1.23,1.245,1.265,1.285,1.305,1.32,1.34,1.36,1.38,1.4,1.425,1.445],"weights":[[65,7.886741914864144e-8],[66,0.0016260996180558352],[67,0.05481160679802],[68,0.13437003257708494],[69,0.1428271593110651],[70,0.143577227567306],[71,0.14396111890253016],[72,0.14435923298220515],[73,0.14342860638300148],[74,0.08467397130403215],[75,0.006362334774218455],[76,0.0000025309150615827477]]},
  {"id":"euclid.nisp.j","svoFilterId":"Euclid/NISP.J","instrument":"euclid_nisp_p","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":1.342262,"pivotWavelengthUm":1.362063,"zeroPoint":25.19,"skyMagArcsec2":22.2,"psfFwhmArcsec":0.34,"psfWavelengthsUm":[1.178,1.198,1.219,1.241,1.262,1.284,1.307,1.329,1.352,1.375,1.399,1.424,1.449,1.474,1.5,1.527,1.554],"weights":[[67,0.00012721276425988438],[68,0.057351917028510634],[69,0.12172593797308927],[70,0.12304534774539423],[71,0.1234201610267012],[72,0.12428713314641865],[73,0.12307899258879366],[74,0.12200897378039434],[75,0.12156317743635986],[76,0.08074045745906734],[77,0.002650689051010899]]},
  {"id":"hst.wfc3.f140w","svoFilterId":"HST/WFC3_IR.F140W","instrument":"hst_wfc3_ir","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":1.373466,"pivotWavelengthUm":1.392321,"zeroPoint":26.454,"psfFwhmArcsec":0.141,"qe":0.7872275114882351,"psfWavelengthsUm":[1.21,1.231,1.252,1.273,1.294353906,1.316,1.338,1.36,1.383,1.406384375,1.43,1.454,1.478,1.502410547,1.528,1.554,1.582],"weights":[[67,0.000009635661322130997],[68,0.003378761478424976],[69,0.08528812104392883],[70,0.125988063594019],[71,0.12849105396630356],[72,0.12862753291129847],[73,0.1267007607118282],[74,0.129049134197826],[75,0.12794957720820277],[76,0.11573036674519495],[77,0.028773697100988933],[78,0.000013295380662105999]]},
  {"id":"jwst.nircam_v2022.f140m","svoFilterId":"JWST/NIRCam.F140M","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":1.402362,"pivotWavelengthUm":1.405323,"zeroPoint":null,"psfFwhmArcsec":0.048,"qe":0.8404585294117649,"psfWavelengthsUm":[1.33235,1.34235,1.35035,1.35935,1.36835,1.37735,1.38635,1.39535,1.40535,1.41435,1.42235,1.43135,1.44035,1.44935,1.45835,1.46735,1.47735],"weights":[[70,0.000017411119792552034],[71,0.02693860618904115],[72,0.2603014718346589],[73,0.32767997998481907],[74,0.3162212408779832],[75,0.06873604866996755],[76,0.00010524132373755523]]},
  {"id":"jwst.nircam.f140m","svoFilterId":"JWST/NIRCam2025.F140M","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":1.402379,"pivotWavelengthUm":1.405341,"zeroPoint":27.01119762702507,"psfFwhmArcsec":0.048,"qe":0.8404702917176472,"psfWavelengthsUm":[1.3323499760000002,1.3423499760000002,1.351349976,1.359349976,1.368349976,1.377349976,1.386349976,1.395349976,1.4053499760000001,1.414349976,1.4233499760000001,1.4313499760000001,1.440349976,1.4493499760000002,1.458349976,1.4673499760000002,1.477349976],"weights":[[70,0.000013061745899129372],[71,0.026847444794224806],[72,0.2604831475003308],[73,0.3274335651764005],[74,0.3161990645203512],[75,0.06892855033246074],[76,0.0000951659303329456]]},
  {"id":"roman.wfi.f146","svoFilterId":"Roman/WFI.F146","instrument":"roman_wfi","throughputKind":"effective_area_m2","response":"photon","effectiveWavelengthUm":1.304963,"pivotWavelengthUm":1.437783,"zeroPoint":27.707152877763747,"psfFwhmArcsec":0.105,"psfWavelengthsUm":[0.95,0.995,1.04,1.09,1.145,1.2,1.255,1.315,1.375,1.44,1.505,1.575,1.645,1.72,1.795,1.875,1.955],"weights":[[60,0.000014457580349582057],[61,0.005123997098097146],[62,0.03428684116473894],[63,0.04555774214409433],[64,0.04550662688092648],[65,0.045268812355737494],[66,0.045433146865270904],[67,0.04549474142641099],[68,0.04563536255255102],[69,0.0459886367120143],[70,0.046228506568746205],[71,0.046352110592955235],[72,0.046480420630045045],[73,0.04689447680698682],[74,0.0470074466384613],[75,0.04719825226931269],[76,0.047478856540239395],[77,0.048020674868770576],[78,0.04863172217057593],[79,0.049095451576754066],[80,0.04885930250675459],[81,0.04905417635449175],[82,0.04728715843222495],[83,0.022185467376231498],[84,0.0009155636327183638],[85,4.825454029971834e-8]]},
  {"id":"jwst.nircam_v2022.f150w","svoFilterId":"JWST/NIRCam.F150W","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":1.487256,"pivotWavelengthUm":1.500744,"zeroPoint":null,"psfFwhmArcsec":0.05,"qe":0.8497613529411767,"psfWavelengthsUm":[1.33879,1.35779,1.37779,1.3977899999999999,1.4177899999999999,1.43679,1.45679,1.47679,1.49679,1.5167899999999999,1.5367899999999999,1.55679,1.57779,1.59779,1.61779,1.6387900000000002,1.65979],"weights":[[70,0.00001240227423202001],[71,0.012511484861345509],[72,0.11666133179913876],[73,0.14979564133559317],[74,0.15625684369744097],[75,0.16006914050510213],[76,0.16294300867351502],[77,0.16616186451139728],[78,0.07503194525626095],[79,0.0005563370859743238]]},
  {"id":"jwst.nircam.f150w","svoFilterId":"JWST/NIRCam2025.F150W","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":1.487409,"pivotWavelengthUm":1.500898,"zeroPoint":27.897830413906792,"psfFwhmArcsec":0.05,"qe":0.8497672391941179,"psfWavelengthsUm":[1.338790039,1.3577900390000002,1.377790039,1.397790039,1.417790039,1.437790039,1.4567900390000001,1.4767900390000002,1.496790039,1.516790039,1.536790039,1.556790039,1.5777900390000001,1.5977900390000002,1.6177900390000002,1.6387900389999999,1.659790039],"weights":[[70,0.000009999306007592843],[71,0.012474108283583788],[72,0.11657434004582323],[73,0.1494037471769879],[74,0.15595978104212369],[75,0.15993144770008258],[76,0.16345611028798027],[77,0.16661430198099114],[78,0.07502648174514773],[79,0.0005496824312721863]]},
  {"id":"hst.wfc3.f160w","svoFilterId":"HST/WFC3_IR.F160W","instrument":"hst_wfc3_ir","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":1.527847,"pivotWavelengthUm":1.537034,"zeroPoint":25.941,"psfFwhmArcsec":0.151,"psfWavelengthsUm":[1.406384375,1.422388672,1.437,1.452,1.467,1.483,1.499,1.514413672,1.530418066,1.548,1.564427344,1.581,1.599,1.617,1.636446875,1.656452344,1.677],"weights":[[72,0.00024916594510376194],[73,0.08980023893132431],[74,0.20189345620737342],[75,0.2008735709863006],[76,0.1954243968701934],[77,0.18487524849490697],[78,0.12151804007417907],[79,0.005365882490618567]]},
  {"id":"roman.wfi.f158","svoFilterId":"Roman/WFI.F158","instrument":"roman_wfi","throughputKind":"effective_area_m2","response":"photon","effectiveWavelengthUm":1.557783,"pivotWavelengthUm":1.574867,"zeroPoint":26.511236818108564,"psfFwhmArcsec":0.128,"psfWavelengthsUm":[1.385,1.41,1.435,1.455,1.475,1.5,1.52,1.545,1.565,1.59,1.615,1.64,1.66,1.685,1.71,1.735,1.765],"weights":[[71,0.00004165928355526559],[72,0.014861057930363603],[73,0.10380472474093384],[74,0.14092901793434318],[75,0.1420012896139116],[76,0.14284553663164273],[77,0.1444756586593352],[78,0.1462507116509045],[79,0.12955203153482509],[80,0.03486972117593564],[81,0.0003685908442494647]]},
  {"id":"jwst.nircam.f162m","svoFilterId":"JWST/NIRCam2025.F162M","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":1.624308,"pivotWavelengthUm":1.627222,"zeroPoint":27.100664817623517,"psfFwhmArcsec":0.055,"qe":0.8626458847529415,"psfWavelengthsUm":[1.5434000239999999,1.5554000239999999,1.565400024,1.575400024,1.585400024,1.595400024,1.605400024,1.615400024,1.6264000239999998,1.6364000239999998,1.646400024,1.656400024,1.6674000240000002,1.6774000240000002,1.688400024,1.6984000240000001,1.711400024],"weights":[[74,0.0000032513964675603067],[75,0.01835891800839766],[76,0.24572802848823633],[77,0.33585266687904974],[78,0.3184904598551546],[79,0.08140163360916378],[80,0.00016504176353034195]]},
  {"id":"jwst.nircam_v2022.f162m","svoFilterId":"JWST/NIRCam.F162M","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":1.624333,"pivotWavelengthUm":1.627247,"zeroPoint":null,"psfFwhmArcsec":0.055,"qe":0.8626458823529414,"psfWavelengthsUm":[1.5434,1.5554,1.5654,1.5754,1.5854,1.5954,1.6054,1.6154,1.6264,1.6364,1.6464,1.6564,1.6674,1.6774,1.6884,1.6984,1.7114],"weights":[[74,0.000006713957644150372],[75,0.01844679331771398],[76,0.2453653150912034],[77,0.33576662466091467],[78,0.3189660059391525],[79,0.08127160717134993],[80,0.00017693986202134136]]},
  {"id":"ukidss.h","svoFilterId":"UKIRT/UKIDSS.H","instrument":"ukirt_wfcam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":1.6313,"pivotWavelengthUm":1.635434,"zeroPoint":null,"skyMagArcsec2":15.6,"psfWavelengthsUm":[1.4945,1.514,1.531,1.548,1.564,1.581,1.597,1.614,1.63,1.6465,1.664,1.682,1.7,1.7185,1.7375,1.758,1.7835],"weights":[[74,0.011021298139820621],[75,0.12896044414301835],[76,0.19943007619121803],[77,0.20697931564409208],[78,0.20092673760773413],[79,0.18120497668016006],[80,0.07014296904765072],[81,0.0013341825463062066]]},
  {"id":"vista.h","svoFilterId":"Paranal/VISTA.H","instrument":"vista_vircam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":1.634774,"pivotWavelengthUm":1.643275,"zeroPoint":26.83,"skyMagArcsec2":15.8,"psfWavelengthsUm":[1.504,1.521,1.539,1.556,1.572,1.589,1.605,1.623,1.64,1.657,1.675,1.692,1.709,1.726,1.744,1.762,1.784],"weights":[[73,0.00002097692438292204],[74,0.0037325426099091515],[75,0.10959739432861093],[76,0.19767304523337276],[77,0.20070426829725915],[78,0.20685011372688908],[79,0.2003849822757112],[80,0.07975107402419529],[81,0.001285520771412399],[82,8.18082571414779e-8]]},
  {"id":"jwst.nircam.f164n","svoFilterId":"JWST/NIRCam2025.F164N","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":1.644589,"pivotWavelengthUm":1.644508,"zeroPoint":24.60428861322438,"psfFwhmArcsec":0.056,"qe":0.8644458847529414,"psfWavelengthsUm":[1.629400024,1.6344000239999998,1.6364000239999998,1.638400024,1.6394000240000002,1.640400024,1.642400024,1.6434000240000002,1.644400024,1.6454000240000002,1.646400024,1.648400024,1.6494000240000002,1.650400024,1.652400024,1.654400024,1.660400024],"weights":[[76,0.0000022684339975940498],[77,0.4825548914930821],[78,0.5174330109642984],[79,0.00000982910862181212]]},
  {"id":"jwst.nircam_v2022.f164n","svoFilterId":"JWST/NIRCam.F164N","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":1.644618,"pivotWavelengthUm":1.644536,"zeroPoint":null,"psfFwhmArcsec":0.056,"qe":0.8644458823529414,"psfWavelengthsUm":[1.6294,1.6344,1.6364,1.6384,1.6394,1.6404,1.6424,1.6434,1.6444,1.6454,1.6464,1.6484,1.6494,1.6504,1.6524,1.6544,1.6604],"weights":[[76,0.00000485207490080767],[77,0.4820798644141395],[78,0.5178996288595193],[79,0.00001565465144036642]]},
  {"id":"2mass.h","svoFilterId":"2MASS/2MASS.H","instrument":"twomass_camera","throughputKind":"relative_normalised_peak1","response":"photon","effectiveWavelengthUm":1.662,"pivotWavelengthUm":1.649495,"zeroPoint":null,"skyMagArcsec2":15.8,"psfWavelengthsUm":[1.515,1.539,1.556,1.572,1.583,1.602,1.619,1.633,1.648,1.659,1.684,1.701,1.715,1.727,1.739,1.756,1.775],"weights":[[73,0.00000786275064412552],[74,0.0012190313179034512],[75,0.06496952756208023],[76,0.19945943421256496],[77,0.21925867277555292],[78,0.2283549326522905],[79,0.21584412810549083],[80,0.07028790863701982],[81,0.0005985019864532262]]},
  {"id":"jwst.nircam_v2022.f150w2","svoFilterId":"JWST/NIRCam.F150W2","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":1.479371,"pivotWavelengthUm":1.659211,"zeroPoint":null,"psfFwhmArcsec":0.045,"qe":0.8551470588235294,"psfWavelengthsUm":[1.032,1.099,1.163,1.237,1.304,1.371,1.445,1.525,1.596,1.67,1.747,1.826,1.908,1.993,2.081,2.173,2.287],"weights":[[61,0.000014517232374887578],[62,0.0001620514387916141],[63,0.0028985544769959517],[64,0.022543553074828186],[65,0.0330025980620903],[66,0.035145703249505646],[67,0.03685162206428132],[68,0.036414942461353864],[69,0.033301799701467696],[70,0.04041294204004057],[71,0.04116566225198165],[72,0.04208245442858857],[73,0.041493416504980854],[74,0.035137484522701004],[75,0.04394751768025836],[76,0.04635187050513224],[77,0.04668209679897816],[78,0.04712528231283138],[79,0.04755987648849439],[80,0.04817580547853196],[81,0.04841992140142758],[82,0.04864682967814554],[83,0.04895600454547088],[84,0.049078380365073754],[85,0.04751995752621083],[86,0.04131983871722831],[87,0.03208047430703618],[88,0.003507498790776458],[89,0.0000013438944219589763]]},
  {"id":"jwst.nircam.f150w2","svoFilterId":"JWST/NIRCam2025.F150W2","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":1.484094,"pivotWavelengthUm":1.672016,"zeroPoint":29.282807112130094,"psfFwhmArcsec":0.045,"qe":0.8549882352941178,"psfWavelengthsUm":[1.0319999,1.0980001,1.164,1.239,1.306,1.375,1.452,1.531,1.603,1.679,1.757,1.838,1.922,2.011,2.104,2.206,2.327],"weights":[[58,0.00000858430560858103],[59,0.00008038318399012635],[60,0.00009485964385647937],[61,0.00008969701795647332],[62,0.00016992221951599536],[63,0.002901814782467243],[64,0.022573842666044296],[65,0.03298947806693718],[66,0.03493344666563103],[67,0.03646511802594336],[68,0.036018707067661256],[69,0.03283243428194809],[70,0.03991901826184502],[71,0.04054067587972047],[72,0.04144573827992669],[73,0.04082084036975002],[74,0.03457079387068421],[75,0.043272443777913935],[76,0.045814637582121634],[77,0.04611316404402164],[78,0.04637513010124461],[79,0.04671029199317357],[80,0.04724841660373705],[81,0.04741799868769693],[82,0.0471898384834644],[83,0.04696982307838692],[84,0.04675611967780269],[85,0.04470069847812767],[86,0.038826029304345255],[87,0.04261996205386165],[88,0.013530091544615427]]},
  {"id":"euclid.nisp.h","svoFilterId":"Euclid/NISP.H","instrument":"euclid_nisp_p","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":1.741063,"pivotWavelengthUm":1.76488,"zeroPoint":25.11,"skyMagArcsec2":22.3,"psfFwhmArcsec":0.35,"psfWavelengthsUm":[1.534,1.56,1.586,1.613,1.64,1.668,1.696,1.724,1.753,1.783,1.813,1.843,1.874,1.905,1.937,1.97,2.004],"weights":[[74,0.0000045347861151392945],[75,0.026565357251722075],[76,0.11813361248311521],[77,0.12711051473404913],[78,0.12707997780389516],[79,0.1275675948439068],[80,0.1278737249033823],[81,0.12834032885778923],[82,0.1261269664461399],[83,0.08718526721997791],[84,0.004012120669907114]]},
  {"id":"roman.wfi.f184","svoFilterId":"Roman/WFI.F184","instrument":"roman_wfi","throughputKind":"effective_area_m2","response":"photon","effectiveWavelengthUm":1.829096,"pivotWavelengthUm":1.83941,"zeroPoint":26.0591301610933,"psfFwhmArcsec":0.146,"psfWavelengthsUm":[1.685,1.71,1.725,1.745,1.76,1.78,1.8,1.815,1.835,1.855,1.87,1.89,1.91,1.93,1.95,1.97,2],"weights":[[76,6.34782885493657e-8],[77,0.0023859378663274294],[78,0.08003706464706714],[79,0.19854700087986454],[80,0.20873404275230203],[81,0.20957515553263376],[82,0.2020252324930821],[83,0.09478383369089784],[84,0.003911461445342755],[85,2.0721419382847864e-7]]},
  {"id":"jwst.nircam_v2022.f182m","svoFilterId":"JWST/NIRCam.F182M","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":1.838883,"pivotWavelengthUm":1.845167,"zeroPoint":null,"psfFwhmArcsec":0.062,"qe":0.8843676470588235,"psfWavelengthsUm":[1.7265,1.7425,1.7565,1.7705,1.7845,1.7995,1.8145,1.8285,1.8425,1.8575,1.8725,1.8865,1.9015,1.9165,1.9325,1.9465,1.9635],"weights":[[77,0.0000012957546581682633],[78,0.009297235899877247],[79,0.17939297796445908],[80,0.2653214240466602],[81,0.2690846318209104],[82,0.23774322473078024],[83,0.03912731311563465],[84,0.00003189666702000285]]},
  {"id":"jwst.nircam.f182m","svoFilterId":"JWST/NIRCam2025.F182M","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":1.838934,"pivotWavelengthUm":1.845213,"zeroPoint":27.405868943421968,"psfFwhmArcsec":0.062,"qe":0.8843676470588235,"psfWavelengthsUm":[1.7265,1.7425,1.7565,1.7705,1.7845,1.7995,1.8145,1.8285,1.8425,1.8575,1.8725,1.8865,1.9015,1.9165,1.9325,1.9465,1.9635],"weights":[[77,3.116494703688672e-7],[78,0.00926017645141439],[79,0.17927526573881186],[80,0.2650203010268078],[81,0.2694850559504996],[82,0.23778576122501677],[83,0.03914934866004499],[84,0.000023779297934125474]]},
  {"id":"jwst.nircam_v2022.f187n","svoFilterId":"JWST/NIRCam.F187N","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":1.873722,"pivotWavelengthUm":1.873899,"zeroPoint":null,"psfFwhmArcsec":0.064,"qe":0.8873847058823532,"psfWavelengthsUm":[1.8562,1.8622,1.8652,1.8662,1.8682,1.8692,1.8712,1.8722,1.8742,1.8752,1.8762,1.8782,1.8792,1.8812,1.8832,1.8852,1.8922],"weights":[[80,0.010543806653389946],[81,0.8441779690319507],[82,0.14527822431465934]]},
  {"id":"jwst.nircam.f187n","svoFilterId":"JWST/NIRCam2025.F187N","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":1.873883,"pivotWavelengthUm":1.874053,"zeroPoint":24.715944899390017,"psfFwhmArcsec":0.064,"qe":0.8874082303941179,"psfWavelengthsUm":[1.8561999510000002,1.8621999510000002,1.8651999510000001,1.8671999510000001,1.8681999510000002,1.8701999510000002,1.8711999510000001,1.8721999510000003,1.8741999510000003,1.8751999510000001,1.8771999510000001,1.8781999510000003,1.8791999510000001,1.8811999510000001,1.8831999510000001,1.886199951,1.892199951],"weights":[[80,0.01023379519697837],[81,0.8425394765700064],[82,0.14722672823301525]]},
  {"id":"jwst.nircam.f200w","svoFilterId":"JWST/NIRCam2025.F200W","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":1.967077,"pivotWavelengthUm":1.987601,"zeroPoint":28.07521198757595,"psfFwhmArcsec":0.066,"qe":0.8881082397411766,"psfWavelengthsUm":[1.7664000240000002,1.7924000240000002,1.8184000240000002,1.844400024,1.870400024,1.8974000240000002,1.924400024,1.951400024,1.9784000240000001,2.006400024,2.034400024,2.063399902,2.092399902,2.121399902,2.151399902,2.182399902,2.213399902],"weights":[[78,0.00009058069315361239],[79,0.03740371984724041],[80,0.13921809421920625],[81,0.15012053020858604],[82,0.15186715835642994],[83,0.15202615942000822],[84,0.1529992321883213],[85,0.14895915207828753],[86,0.06683765535497044],[87,0.0004777176337961885]]},
  {"id":"jwst.nircam_v2022.f200w","svoFilterId":"JWST/NIRCam.F200W","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":1.968041,"pivotWavelengthUm":1.988648,"zeroPoint":null,"psfFwhmArcsec":0.066,"qe":0.8881082352941176,"psfWavelengthsUm":[1.7654,1.7914,1.8184,1.8454,1.8724,1.8994,1.9254,1.9534,1.9814,2.0084,2.0364,2.0654,2.0934,2.1224,2.1524,2.1824,2.2134],"weights":[[78,0.00011036309813765023],[79,0.03860761535913173],[80,0.13731170121854094],[81,0.14744355218766678],[82,0.1505354356409593],[83,0.1524020619882624],[84,0.1544522823227835],[85,0.1521330340576913],[86,0.06658592198296641],[87,0.00041803214386004956]]},
  {"id":"jwst.nircam_v2022.f210m","svoFilterId":"JWST/NIRCam.F210M","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":2.090835,"pivotWavelengthUm":2.095451,"zeroPoint":null,"psfFwhmArcsec":0.071,"qe":0.8904941176470593,"psfWavelengthsUm":[1.9946,2.0076,2.0196,2.0316,2.0446,2.0566,2.0686,2.0806,2.0936,2.1056,2.1186,2.1316,2.1436,2.1566,2.1696,2.1836,2.1986],"weights":[[81,2.5303992574031403e-8],[82,0.010014794159579518],[83,0.2391336081320325],[84,0.35730048886627547],[85,0.3239083034486369],[86,0.06961269124758133],[87,0.000030088841901791233]]},
  {"id":"jwst.nircam.f210m","svoFilterId":"JWST/NIRCam2025.F210M","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":2.09099,"pivotWavelengthUm":2.095594,"zeroPoint":27.15164413753149,"psfFwhmArcsec":0.071,"qe":0.8904646993882355,"psfWavelengthsUm":[1.994599976,2.0085999759999997,2.0205999759999997,2.0325999759999998,2.0445999759999998,2.056600098,2.069600098,2.081600098,2.093600098,2.105600098,2.118600098,2.1316000980000003,2.1436000980000003,2.156600098,2.169600098,2.183600098,2.198600098],"weights":[[82,0.009935269712350588],[83,0.2380091907716815],[84,0.3578077587550181],[85,0.3246297230422518],[86,0.06959152360187283],[87,0.000026534116825205922]]},
  {"id":"jwst.nircam.f212n","svoFilterId":"JWST/NIRCam2025.F212N","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":2.121117,"pivotWavelengthUm":2.121242,"zeroPoint":24.76930112173326,"psfFwhmArcsec":0.072,"qe":0.8878817598058825,"psfWavelengthsUm":[2.100300049,2.1063000489999997,2.1103000489999997,2.112300049,2.1143000489999997,2.116300049,2.1183000489999997,2.119300049,2.121300049,2.123300049,2.124300049,2.1263000489999997,2.128300049,2.1303000489999997,2.132300049,2.135300049,2.141300049],"weights":[[84,0.4346497934149469],[85,0.5653433494945608],[86,0.000006857090492150929]]},
  {"id":"jwst.nircam_v2022.f212n","svoFilterId":"JWST/NIRCam.F212N","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":2.121193,"pivotWavelengthUm":2.121318,"zeroPoint":null,"psfFwhmArcsec":0.072,"qe":0.8878758823529413,"psfWavelengthsUm":[2.1003,2.1063,2.1103,2.1123,2.1143,2.1163,2.1183,2.1203,2.1213,2.1233,2.1243,2.1263,2.1283,2.1303,2.1323,2.1353,2.1413],"weights":[[84,0.43366377397783007],[85,0.5663246082389682],[86,0.000011617783201695171]]},
  {"id":"roman.wfi.f213","svoFilterId":"Roman/WFI.F213","instrument":"roman_wfi","throughputKind":"effective_area_m2","response":"photon","effectiveWavelengthUm":2.111687,"pivotWavelengthUm":2.122996,"zeroPoint":26.016416755688283,"psfFwhmArcsec":0.169,"psfWavelengthsUm":[1.95,1.975,2,2.02,2.035,2.055,2.08,2.1,2.12,2.14,2.16,2.18,2.2,2.225,2.245,2.27,2.3],"weights":[[81,0.0015876046332041255],[82,0.07202284381820175],[83,0.20176543119636595],[84,0.2182597729141733],[85,0.22050012916115924],[86,0.20580821178640465],[87,0.07816578805996256],[88,0.0018902184305283275]]},
  {"id":"vista.ks","svoFilterId":"Paranal/VISTA.Ks","instrument":"vista_vircam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":2.143542,"pivotWavelengthUm":2.152167,"zeroPoint":26.46,"skyMagArcsec2":14.8,"psfWavelengthsUm":[1.994,2.024,2.042,2.063,2.082,2.099,2.116,2.133,2.151,2.168,2.185,2.203,2.221,2.239,2.257,2.276,2.299],"weights":[[81,0.00003159406483226108],[82,0.011311532446037716],[83,0.13113518019029305],[84,0.23900158023739726],[85,0.26468831235574086],[86,0.2551131407581124],[87,0.09675210308633796],[88,0.001961852921768361],[89,0.0000047039394800908215]]},
  {"id":"2mass.ks","svoFilterId":"2MASS/2MASS.Ks","instrument":"twomass_camera","throughputKind":"relative_normalised_peak1","response":"photon","effectiveWavelengthUm":2.159,"pivotWavelengthUm":2.163861,"zeroPoint":null,"skyMagArcsec2":15.2,"psfWavelengthsUm":[2.008,2.037,2.061,2.075,2.099,2.113,2.138,2.145,2.169,2.185,2.197,2.213,2.232,2.248,2.265,2.281,2.299],"weights":[[82,0.0060331737606767865],[83,0.10048824764495722],[84,0.2250315401039884],[85,0.2704936161351892],[86,0.28102192011976995],[87,0.11530615128604518],[88,0.0016253509493732703]]},
  {"id":"ukidss.k","svoFilterId":"UKIRT/UKIDSS.K","instrument":"ukirt_wfcam","throughputKind":"system_incl_atmosphere","response":"photon","effectiveWavelengthUm":2.201,"pivotWavelengthUm":2.205835,"zeroPoint":null,"skyMagArcsec2":14.9,"psfWavelengthsUm":[2.0315,2.059,2.0825,2.1025,2.122,2.1415,2.1615,2.181,2.2015,2.2215,2.2415,2.262,2.2825,2.3055,2.3295,2.3525,2.381],"weights":[[82,0.001699525649483717],[83,0.05419272377971541],[84,0.1916308820759067],[85,0.23103986736910737],[86,0.23222546345057307],[87,0.20814936198613476],[88,0.07968252540373992],[89,0.0013796502853390294]]},
  {"id":"jwst.nircam.f250m","svoFilterId":"JWST/NIRCam2025.F250M","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":2.500461,"pivotWavelengthUm":2.503123,"zeroPoint":26.540874624863765,"psfFwhmArcsec":0.085,"qe":0.8497398931588238,"psfWavelengthsUm":[2.4163434560000003,2.42715215,2.437960843,2.448769537,2.45957823,2.470386923,2.481195617,2.49200431,2.501612038,2.512420731,2.5232294239999997,2.5340381180000002,2.546047777,2.5568564709999997,2.567665164,2.578473857,2.590483517],"weights":[[87,0.00007719437054283525],[88,0.19114889945216482],[89,0.487187358830254],[90,0.3142583333225363],[91,0.007328214024502263]]},
  {"id":"jwst.nircam_v2022.f250m","svoFilterId":"JWST/NIRCam.F250M","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":2.50058,"pivotWavelengthUm":2.503233,"zeroPoint":null,"psfFwhmArcsec":0.085,"qe":0.8497398823529414,"psfWavelengthsUm":[2.41634,2.42715,2.43796,2.44877,2.45958,2.47039,2.4812,2.492,2.5028099999999998,2.51242,2.52323,2.53404,2.54485,2.55686,2.56767,2.5784700000000003,2.59048],"weights":[[87,0.00007898144806680052],[88,0.1899640284772515],[89,0.4883104273988015],[90,0.3143023167240417],[91,0.007344245951838646]]},
  {"id":"jwst.nircam_v2022.f277w","svoFilterId":"JWST/NIRCam.F277W","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":2.727858,"pivotWavelengthUm":2.76174,"zeroPoint":null,"psfFwhmArcsec":0.092,"qe":0.8265688235294121,"psfWavelengthsUm":[2.43076,2.47399,2.5112200000000002,2.55085,2.58928,2.62771,2.66614,2.70578,2.7454099999999997,2.7862400000000003,2.82707,2.86911,2.91114,2.9567799999999997,3.00482,3.0552599999999996,3.1081],"weights":[[87,0.0005232225996741873],[88,0.05005942290627604],[89,0.13228332475208468],[90,0.14221500188582367],[91,0.14482481278565013],[92,0.14475224488590313],[93,0.14293570080315865],[94,0.1326120095953986],[95,0.09824455820519762],[96,0.011453510467903077],[97,0.0000961911129303617]]},
  {"id":"jwst.nircam.f277w","svoFilterId":"JWST/NIRCam2025.F277W","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":2.741001,"pivotWavelengthUm":2.77621,"zeroPoint":27.998625470623143,"psfFwhmArcsec":0.092,"qe":0.8255938686823532,"psfWavelengthsUm":[2.434357945,2.477592719,2.517224595,2.558057437,2.598890278,2.638522154,2.679354996,2.721388803,2.7634226109999998,2.8066573850000003,2.849892158,2.893126932,2.936361705,2.979596479,3.024032218,3.068467958,3.112903697],"weights":[[87,0.0004502497186494788],[88,0.04594794876948085],[89,0.1258717273289547],[90,0.13602126387879857],[91,0.13757942783082483],[92,0.13846977655193038],[93,0.14156038978881635],[94,0.14408339948917326],[95,0.11631964636180357],[96,0.013596956324810408],[97,0.00009921395675763463]]},
  {"id":"jwst.nircam_v2022.f300m","svoFilterId":"JWST/NIRCam.F300M","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":2.981832,"pivotWavelengthUm":2.989121,"zeroPoint":null,"psfFwhmArcsec":0.1,"qe":0.8084983529411768,"psfWavelengthsUm":[2.83218,2.8538,2.87137,2.8889299999999998,2.90785,2.92542,2.94433,2.96325,2.98352,3.00244,3.0227,3.04432,3.0659400000000003,3.08756,3.10783,3.12945,3.1551299999999998],"weights":[[91,0.00011300737658366192],[92,0.04409057373981042],[93,0.2888842615490658],[94,0.3219140557455206],[95,0.28074045161406325],[96,0.06357825291809797],[97,0.0006793970568581902]]},
  {"id":"jwst.nircam.f300m","svoFilterId":"JWST/NIRCam2025.F300M","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":2.988874,"pivotWavelengthUm":2.996089,"zeroPoint":27.126485008540516,"psfFwhmArcsec":0.1,"qe":0.808387149258824,"psfWavelengthsUm":[2.833532327,2.856503261,2.876771733,2.895688973,2.915957445,2.934874685,2.955143156,2.975411628,2.994328868,3.01459734,3.03351458,3.053783051,3.072700292,3.091617532,3.111886003,3.130803243,3.155125409],"weights":[[91,0.00008314227608745595],[92,0.03944415617422275],[93,0.2652569376364355],[94,0.3223488860871952],[95,0.30453521929328464],[96,0.06767999990068582],[97,0.0006516586320886525]]},
  {"id":"jwst.nircam_v2022.f322w2","svoFilterId":"JWST/NIRCam.F322W2","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":3.073138,"pivotWavelengthUm":3.231976,"zeroPoint":null,"psfFwhmArcsec":0.096,"qe":0.8431708823529415,"psfWavelengthsUm":[2.46199,2.5430200000000003,2.62544,2.71057,2.79705,2.88623,2.98217,3.0916200000000003,3.19972,3.297,3.3942900000000003,3.4915800000000004,3.5848199999999997,3.67805,3.77264,3.86858,3.9672199999999997],"weights":[[87,0.00008492664391814299],[88,0.020001192116634342],[89,0.06263875897760264],[90,0.06579993713445241],[91,0.06730710968164753],[92,0.06748294400678113],[93,0.06680322853585655],[94,0.061953559087733666],[95,0.05962744695487507],[96,0.06700950432109375],[97,0.07304384969090885],[98,0.07578592607926841],[99,0.08095563493972618],[100,0.08377763345328962],[101,0.08463059019296519],[102,0.05810611674041656],[103,0.004975210320733894],[104,0.000016431122095977228]]},
  {"id":"jwst.nircam.f323n","svoFilterId":"JWST/NIRCam2025.F323N","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":3.236626,"pivotWavelengthUm":3.236749,"zeroPoint":24.366896984032675,"psfFwhmArcsec":0.108,"qe":0.8236596716647061,"psfWavelengthsUm":[3.215930824,3.219984518,3.2213357499999997,3.224038213,3.2267406760000004,3.229443138,3.232145601,3.2348480640000004,3.236199296,3.238901759,3.241604221,3.242955453,3.2456579160000003,3.248360379,3.251062841,3.2537653040000003,3.25917023],"weights":[[95,0.00005495997871044844],[96,0.7342008434706648],[97,0.26574419655062465]]},
  {"id":"jwst.nircam_v2022.f323n","svoFilterId":"JWST/NIRCam.F323N","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":3.23673,"pivotWavelengthUm":3.236853,"zeroPoint":null,"psfFwhmArcsec":0.108,"qe":0.8236755882352943,"psfWavelengthsUm":[3.2159299999999997,3.21998,3.22269,3.22404,3.22674,3.2294400000000003,3.23215,3.23485,3.2362,3.2389,3.2416,3.24431,3.24566,3.24836,3.25106,3.2537700000000003,3.25917],"weights":[[95,0.000058273678627291524],[96,0.7333073153680095],[97,0.26663441095336315]]},
  {"id":"jwst.nircam.f322w2","svoFilterId":"JWST/NIRCam2025.F322W2","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":3.091198,"pivotWavelengthUm":3.246782,"zeroPoint":28.84485805946046,"psfFwhmArcsec":0.096,"qe":0.8431026255000003,"psfWavelengthsUm":[2.463596868,2.552476188,2.641657463,2.7348924319999997,2.829478633,2.924064833,3.022704728,3.119993392,3.215930824,3.311868256,3.4064544569999997,3.499689426,3.592924395,3.684808133,3.778043103,3.872629303,3.9685667350000005],"weights":[[87,0.00007914553680826199],[88,0.018940033456721496],[89,0.05804520496291177],[90,0.06088971214127341],[91,0.06183978163077102],[92,0.062408885663177524],[93,0.06395669828289702],[94,0.06507129375671855],[95,0.06756702544594152],[96,0.07067420981906614],[97,0.07402335024357534],[98,0.07844918899748769],[99,0.08212213020402205],[100,0.0848153199647284],[101,0.08621554839521275],[102,0.05972243450803914],[103,0.0051647562388536915],[104,0.000015280751794312184]]},
  {"id":"jwst.nircam_v2022.f335m","svoFilterId":"JWST/NIRCam.F335M","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":3.353723,"pivotWavelengthUm":3.362067,"zeroPoint":null,"psfFwhmArcsec":0.111,"qe":0.8360034117647062,"psfWavelengthsUm":[3.17675,3.20647,3.2294400000000003,3.25106,3.27268,3.2943,3.3159199999999998,3.33754,3.3591599999999997,3.38213,3.40375,3.4253699999999996,3.44699,3.46861,3.4902300000000004,3.5132,3.5469800000000005],"weights":[[94,0.00003135239362071745],[95,0.017854471475244254],[96,0.22393834775618882],[97,0.32579744096028385],[98,0.31931555196619743],[99,0.11062204608945667],[100,0.0024062867828381325],[101,0.000034502576170207576]]},
  {"id":"jwst.nircam.f335m","svoFilterId":"JWST/NIRCam2025.F335M","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":3.353881,"pivotWavelengthUm":3.362248,"zeroPoint":27.24279113865622,"psfFwhmArcsec":0.111,"qe":0.8360035682705884,"psfWavelengthsUm":[3.1767451120000003,3.2051209729999997,3.228091907,3.251062841,3.2726825440000002,3.2943022470000005,3.317273182,3.3388928849999995,3.3605125879999997,3.3821322910000005,3.403751994,3.425371697,3.4469913999999995,3.468611103,3.4902308060000005,3.511850509,3.546982527],"weights":[[94,0.00002244641228629406],[95,0.018095909855675548],[96,0.22437155110169132],[97,0.3222127590747046],[98,0.3227368845735638],[99,0.11018899221300327],[100,0.002347945536642664],[101,0.000023511232432408436]]},
  {"id":"wise.w1","svoFilterId":"WISE/WISE.W1","instrument":"wise","throughputKind":"relative_normalised_peak1","response":"energy","effectiveWavelengthUm":3.3526,"pivotWavelengthUm":3.368221,"zeroPoint":null,"psfFwhmArcsec":6.1,"psfWavelengthsUm":[2.84,2.94,3.01,3.09,3.17,3.23,3.29,3.34,3.39,3.44,3.48,3.52,3.57,3.62,3.66,3.71,3.76],"weights":[[90,0.000052118767238061466],[91,0.0005411982412168307],[92,0.02103843877308351],[93,0.0607360602420395],[94,0.0826118796194999],[95,0.08477722368788211],[96,0.10891121631534334],[97,0.13514765662708483],[98,0.16097945806446193],[99,0.16577365309699735],[100,0.14612943602545553],[101,0.03306472372615137],[102,0.00023683935662917714],[103,9.745691659691599e-8]]},
  {"id":"spitzer.irac.i1","svoFilterId":"Spitzer/IRAC.I1","instrument":"spitzer_irac","throughputKind":"irac_spectral_response","response":"energy","effectiveWavelengthUm":3.507483,"pivotWavelengthUm":3.537841,"zeroPoint":null,"psfFwhmArcsec":1.66,"psfWavelengthsUm":[3.18907,3.2328099999999997,3.27569,3.31549,3.35626,3.4002800000000004,3.44089,3.48483,3.5251,3.5687699999999998,3.61102,3.6542800000000004,3.7012300000000002,3.74669,3.7932900000000003,3.8439,3.89589],"weights":[[94,0.0000010528730711553911],[95,0.00982636116026113],[96,0.12280419152585766],[97,0.16990415879638526],[98,0.17374390615175578],[99,0.1767932748552133],[100,0.17220751536415524],[101,0.1476354450966579],[102,0.02707709497696976],[103,0.000006999199672833353]]},
  {"id":"jwst.nircam.f356w","svoFilterId":"JWST/NIRCam2025.F356W","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":3.525251,"pivotWavelengthUm":3.565477,"zeroPoint":28.141343996347672,"psfFwhmArcsec":0.116,"qe":0.8556918051823533,"psfWavelengthsUm":[3.1524229459999997,3.2051209729999997,3.257818999,3.309165793,3.359161357,3.4091569199999996,3.459152483,3.509148046,3.557792378,3.607787941,3.656432273,3.705076605,3.7550721680000003,3.8037165,3.8537120629999997,3.9050588580000003,3.9618105779999997],"weights":[[94,0.00016815744796140405],[95,0.032772281388173265],[96,0.12236812568980518],[97,0.1386850002604382],[98,0.1475481326619896],[99,0.1541023065095616],[100,0.16006503173236297],[101,0.1601843502134776],[102,0.08145937932401084],[103,0.002641232805002733],[104,0.000006001967216831622]]},
  {"id":"jwst.nircam_v2022.f356w","svoFilterId":"JWST/NIRCam.F356W","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":3.528704,"pivotWavelengthUm":3.568362,"zeroPoint":null,"psfFwhmArcsec":0.116,"qe":0.8559780000000003,"psfWavelengthsUm":[3.1551299999999998,3.21053,3.26322,3.31322,3.3632199999999997,3.41321,3.4632099999999997,3.5132,3.56185,3.61049,3.65913,3.70778,3.75642,3.8050699999999997,3.85371,3.9050599999999998,3.96181],"weights":[[94,0.00015092459072119408],[95,0.029678070893124724],[96,0.11936096848315426],[97,0.1404483786036336],[98,0.1463481528973725],[99,0.15598714842143335],[100,0.16234603252421764],[101,0.16145517695229272],[102,0.08156689352804743],[103,0.0026438980050445164],[104,0.000014355100958067223]]},
  {"id":"jwst.nircam.f360m","svoFilterId":"JWST/NIRCam2025.F360M","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":3.614025,"pivotWavelengthUm":3.623357,"zeroPoint":27.23621054143708,"psfFwhmArcsec":0.12,"qe":0.8621459223941178,"psfWavelengthsUm":[3.426722928,3.45645002,3.4821234170000004,3.506445583,3.5294165180000006,3.5523874519999996,3.576709618,3.599680553,3.621300256,3.64427119,3.6685933559999997,3.69156429,3.7145352250000006,3.736154928,3.759125862,3.7834480280000005,3.815877583],"weights":[[96,0.0000649273260562058],[97,0.012248332048080793],[98,0.2019285990178934],[99,0.326282428295631],[100,0.332483676965173],[101,0.12546137750230416],[102,0.0015306588448615434]]},
  {"id":"jwst.nircam_v2022.f360m","svoFilterId":"JWST/NIRCam.F360M","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":3.614893,"pivotWavelengthUm":3.624176,"zeroPoint":null,"psfFwhmArcsec":0.12,"qe":0.8622174705882355,"psfWavelengthsUm":[3.4267199999999995,3.45645,3.4834699999999996,3.5078,3.5307699999999995,3.5550900000000003,3.57806,3.59968,3.62265,3.6456199999999996,3.66859,3.69156,3.71454,3.73751,3.7591300000000003,3.78345,3.8158800000000004],"weights":[[96,0.00008125886287548145],[97,0.012125493559195923],[98,0.1985523809013118],[99,0.32740916577910495],[100,0.3343524553111234],[101,0.12593504733912347],[102,0.0015440781419027768],[103,1.2010536239413551e-7]]},
  {"id":"jwst.nircam_v2022.f405n","svoFilterId":"JWST/NIRCam.F405N","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":4.051576,"pivotWavelengthUm":4.051653,"zeroPoint":null,"psfFwhmArcsec":0.136,"qe":0.8845355294117647,"psfWavelengthsUm":[4.026669999999999,4.03072,4.0347800000000005,4.03748,4.04018,4.04288,4.04559,4.04829,4.0509900000000005,4.0536900000000005,4.0564,4.06045,4.06315,4.06586,4.06856,4.07261,4.0780199999999995],"weights":[[101,0.0000033342393651625835],[102,0.5181503811274604],[103,0.48184454100495605],[104,0.0000017436282185321982]]},
  {"id":"jwst.nircam.f405n","svoFilterId":"JWST/NIRCam2025.F405N","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":4.053061,"pivotWavelengthUm":4.053118,"zeroPoint":24.578515390939533,"psfFwhmArcsec":0.136,"qe":0.8841063125294121,"psfWavelengthsUm":[4.026669687,4.032074613,4.036128306999999,4.03883077,4.041533233,4.044235695999999,4.046938159,4.049640622,4.0523430849999995,4.055045547,4.059099242,4.061801705000001,4.064504168,4.06720663,4.069909093,4.073962788,4.080718945],"weights":[[101,1.8830099075049954e-8],[102,0.5081478937557342],[103,0.4918520615434906],[104,2.5870676121820765e-8]]},
  {"id":"jwst.nircam_v2022.f410m","svoFilterId":"JWST/NIRCam.F410M","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":4.072318,"pivotWavelengthUm":4.082238,"zeroPoint":null,"psfFwhmArcsec":0.137,"qe":0.8667767647058828,"psfWavelengthsUm":[3.86182,3.8983,3.9239800000000002,3.94965,3.9753199999999995,4.001,4.026669999999999,4.05234,4.0780199999999995,4.10504,4.13071,4.15774,4.18341,4.21044,4.23746,4.26584,4.303669999999999],"weights":[[99,0.000002414473264909611],[100,0.001785347819737472],[101,0.12276581079016764],[102,0.3203158881397988],[103,0.33310397632485234],[104,0.2101495077597891],[105,0.011849788990344688],[106,0.000027265702044979368]]},
  {"id":"jwst.nircam.f410m","svoFilterId":"JWST/NIRCam2025.F410M","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":4.073067,"pivotWavelengthUm":4.082973,"zeroPoint":27.271063920409308,"psfFwhmArcsec":0.137,"qe":0.8666654628294121,"psfWavelengthsUm":[3.8631706830000003,3.898302701,3.925327329,3.9510007270000003,3.976674124,4.002347521,4.028020919,4.0536943160000005,4.079367713,4.105041111,4.132065739,4.157739137,4.184763766,4.210437163,4.2374617919999995,4.265837652,4.303672132],"weights":[[99,8.163798517715935e-9],[100,0.0017251599750715259],[101,0.12160673761557851],[102,0.31943852260671585],[103,0.3335895447528519],[104,0.2117292652996536],[105,0.01189251660345662],[106,0.000018244982873285124]]},
  {"id":"jwst.nircam_v2022.f430m","svoFilterId":"JWST/NIRCam.F430M","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":4.278479,"pivotWavelengthUm":4.281258,"zeroPoint":null,"psfFwhmArcsec":0.144,"qe":0.8157894705882354,"psfWavelengthsUm":[4.16855,4.18476,4.1982800000000005,4.211790000000001,4.2253,4.23881,4.252330000000001,4.26584,4.27935,4.29286,4.30773,4.32124,4.33475,4.34961,4.36448,4.37934,4.39691],"weights":[[102,0.00007964390542660107],[103,0.1913342183967153],[104,0.6150947052162511],[105,0.1933989158177173],[106,0.00009251666388975508]]},
  {"id":"jwst.nircam.f430m","svoFilterId":"JWST/NIRCam2025.F430M","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":4.278523,"pivotWavelengthUm":4.281295,"zeroPoint":26.498867478572027,"psfFwhmArcsec":0.144,"qe":0.8157896406882353,"psfWavelengthsUm":[4.168548988,4.184763766,4.198276079999999,4.211788394,4.225300709,4.2388130230000005,4.252325338,4.265837652,4.279349966,4.292862281,4.307725826,4.321238141,4.334750455,4.349614001,4.364477547,4.379341093,4.396907101],"weights":[[102,0.00007026994514040489],[103,0.19080483635705373],[104,0.615901653526925],[105,0.19314083582353767],[106,0.00008240434734300481]]},
  {"id":"jwst.nircam.f444w","svoFilterId":"JWST/NIRCam2025.F444W","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":4.348295,"pivotWavelengthUm":4.401752,"zeroPoint":28.167667452738915,"psfFwhmArcsec":0.145,"qe":0.7798381296823531,"psfWavelengthsUm":[3.903707626,3.9618105779999997,4.018562299,4.0753140189999995,4.1307145080000005,4.18881746,4.246920412000001,4.306374594999999,4.365828778,4.429336656,4.492844534,4.559054874,4.629318909,4.703636638,4.783359293,4.868486874,4.965775537],"weights":[[100,0.00022888270588765784],[101,0.04151073223486888],[102,0.1427185007235224],[103,0.15400750043468386],[104,0.15310179616961456],[105,0.1482189315588036],[106,0.13881015893733015],[107,0.12467993631152513],[108,0.08571530239273864],[109,0.010991704777015361],[110,0.000016553754009552416]]},
  {"id":"jwst.nircam_v2022.f444w","svoFilterId":"JWST/NIRCam.F444W","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":4.350426,"pivotWavelengthUm":4.404315,"zeroPoint":null,"psfFwhmArcsec":0.145,"qe":0.7791228235294119,"psfWavelengthsUm":[3.90371,3.96181,4.01856,4.07531,4.13207,4.190169999999999,4.24827,4.30773,4.36988,4.43204,4.4969,4.5644599999999995,4.63472,4.70904,4.7874099999999995,4.87119,4.96713],"weights":[[100,0.00023636808644018296],[101,0.041483288170980605],[102,0.14238766290152505],[103,0.15311701728492433],[104,0.15141480998590967],[105,0.14716911914493763],[106,0.13870135981154647],[107,0.12625646885530475],[108,0.08824911303556102],[109,0.010984792722870389]]},
  {"id":"spitzer.irac.i2","svoFilterId":"Spitzer/IRAC.I2","instrument":"spitzer_irac","throughputKind":"irac_spectral_response","response":"energy","effectiveWavelengthUm":4.436556,"pivotWavelengthUm":4.478049,"zeroPoint":null,"psfFwhmArcsec":1.72,"darkCurrentEPerSec":0.28,"psfWavelengthsUm":[4.0103800000000005,4.07339,4.14171,4.19533,4.2468699999999995,4.29969,4.35384,4.40189,4.45483,4.50515,4.56062,4.62159,4.68421,4.7485599999999994,4.814690000000001,4.89191,4.97164],"weights":[[100,0.00013275997762823846],[101,0.0012645192788421531],[102,0.06785936943437117],[103,0.1458699671635511],[104,0.17381549389836679],[105,0.18204815462972768],[106,0.16475809492794813],[107,0.14918437646028937],[108,0.10547808491524485],[109,0.00957322638330148],[110,0.000015952930729038743]]},
  {"id":"wise.w2","svoFilterId":"WISE/WISE.W2","instrument":"wise","throughputKind":"relative_normalised_peak1","response":"energy","effectiveWavelengthUm":4.6028,"pivotWavelengthUm":4.617906,"zeroPoint":null,"psfFwhmArcsec":6.4,"psfWavelengthsUm":[4.1,4.16,4.22,4.28,4.34,4.4,4.47,4.53,4.59,4.66,4.72,4.79,4.86,4.93,5,5.08,5.17],"weights":[[101,0.00004491144726101974],[102,0.012941531078847792],[103,0.11492439186703633],[104,0.15357740542232418],[105,0.1488202482957223],[106,0.15254130037953348],[107,0.15014097231242737],[108,0.14604766775502076],[109,0.10447341112167675],[110,0.016405092517700566],[111,0.00008259269498715059],[112,4.751074623368199e-7]]},
  {"id":"jwst.nircam.f460m","svoFilterId":"JWST/NIRCam2025.F460M","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":4.626664,"pivotWavelengthUm":4.629602,"zeroPoint":26.302053225121863,"psfFwhmArcsec":0.157,"qe":0.7112997083999999,"psfWavelengthsUm":[4.5158154679999996,4.533381477,4.5468937910000005,4.559054874,4.572567188,4.586079503000001,4.599591816999999,4.613104131999999,4.626616446,4.6401287600000005,4.6549923060000005,4.668504621,4.683368166,4.698231712,4.713095258,4.729310035,4.75228097],"weights":[[104,0.000009152089964326754],[105,0.10501854335365998],[106,0.622136424797056],[107,0.2718258821808651],[108,0.0010099975784546252]]},
  {"id":"jwst.nircam_v2022.f460m","svoFilterId":"JWST/NIRCam.F460M","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":4.626986,"pivotWavelengthUm":4.629928,"zeroPoint":null,"psfFwhmArcsec":0.157,"qe":0.7112281764705882,"psfWavelengthsUm":[4.51582,4.53338,4.54689,4.56041,4.573919999999999,4.58608,4.59959,4.6131,4.62662,4.6414800000000005,4.65499,4.6685,4.68337,4.698230000000001,4.7131,4.72931,4.752280000000001],"weights":[[104,0.000014921998886260442],[105,0.10452919027625973],[106,0.6212071015673947],[107,0.2731958394169419],[108,0.0010529467405172676]]},
  {"id":"jwst.nircam.f466n","svoFilterId":"JWST/NIRCam2025.F466N","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":4.654016,"pivotWavelengthUm":4.654399,"zeroPoint":24.40169854835142,"psfFwhmArcsec":0.158,"qe":0.7036692249705885,"psfWavelengthsUm":[4.6239139830000004,4.630670139999999,4.634723835,4.6387775289999995,4.641479992,4.645533686,4.648236149000001,4.650938612,4.6549923060000005,4.657694769,4.660397232,4.664450926,4.667153389,4.6698558519999995,4.673909546,4.677963241,4.6847193979999995],"weights":[[105,0.00012540319965443115],[106,0.6776066483764517],[107,0.32226794842389395]]},
  {"id":"jwst.nircam_v2022.f466n","svoFilterId":"JWST/NIRCam.F466N","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":4.654048,"pivotWavelengthUm":4.65443,"zeroPoint":null,"psfFwhmArcsec":0.158,"qe":0.7036694117647061,"psfWavelengthsUm":[4.6239099999999995,4.630669999999999,4.63472,4.638780000000001,4.6414800000000005,4.64553,4.64824,4.65094,4.65499,4.6576900000000006,4.6604,4.66445,4.66715,4.66986,4.67391,4.67796,4.6847199999999996],"weights":[[105,0.0001316307267132447],[106,0.6774084460808816],[107,0.32245992319240513]]},
  {"id":"jwst.nircam_v2022.f470n","svoFilterId":"JWST/NIRCam.F470N","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":4.707784,"pivotWavelengthUm":4.707791,"zeroPoint":null,"psfFwhmArcsec":0.16,"qe":0.6876451764705882,"psfWavelengthsUm":[4.67796,4.68607,4.68877,4.692830000000001,4.695530000000001,4.698230000000001,4.7022900000000005,4.7049900000000004,4.70769,4.71039,4.71445,4.71715,4.71985,4.72255,4.72661,4.730659999999999,4.737419999999999],"weights":[[106,0.36226595864953903],[107,0.6377068052109358],[108,0.000027236139525190705]]},
  {"id":"jwst.nircam.f470n","svoFilterId":"JWST/NIRCam2025.F470N","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":4.707786,"pivotWavelengthUm":4.707793,"zeroPoint":24.280734150176478,"psfFwhmArcsec":0.16,"qe":0.6876452098058824,"psfWavelengthsUm":[4.677963241,4.6860706290000005,4.688773092,4.692826787,4.695529249,4.698231712,4.702285407,4.704987869,4.707690331999999,4.710392795,4.71444649,4.7171489520000005,4.719851415,4.722553878,4.726607572,4.730661267,4.737417424],"weights":[[106,0.36224733981086166],[107,0.6377314928620109],[108,0.000021167327127398665]]},
  {"id":"jwst.nircam.f480m","svoFilterId":"JWST/NIRCam2025.F480M","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":4.812298,"pivotWavelengthUm":4.816549,"zeroPoint":26.56438734801172,"psfFwhmArcsec":0.164,"qe":0.6553825720588238,"psfWavelengthsUm":[4.656343538000001,4.683368166,4.7009341749999995,4.718500184,4.736066193,4.754983433,4.772549441,4.791466682,4.810383922,4.829301162,4.848218402,4.868486874,4.888755345,4.910375048000001,4.9319947509999995,4.960370611,4.999556323],"weights":[[105,0.00021681957849031613],[106,0.12794024705341273],[107,0.509009990209308],[108,0.33785287644228024],[109,0.024980066716508646]]},
  {"id":"jwst.nircam_v2022.f480m","svoFilterId":"JWST/NIRCam.F480M","instrument":"jwst_nircam","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":4.813911,"pivotWavelengthUm":4.818195,"zeroPoint":null,"psfFwhmArcsec":0.164,"psfWavelengthsUm":[4.6576900000000006,4.6847199999999996,4.7022900000000005,4.71985,4.73877,4.75633,4.77525,4.79282,4.81174,4.83065,4.8509199999999995,4.86984,4.8914599999999995,4.91173,4.9347,4.96172,5.00091],"weights":[[105,0.00023109703041137078],[106,0.12528758140398638],[107,0.5058005396400513],[108,0.34275933385229057],[109,0.02592144807326022]]},
  {"id":"jwst.miri.f560w","svoFilterId":"JWST/MIRI.F560W","instrument":"jwst_miri_imager","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":5.587025,"pivotWavelengthUm":5.635256,"zeroPoint":27.316966464454428,"psfFwhmArcsec":0.269,"cruciform":0.0019144842,"psfWavelengthsUm":[5.066,5.141,5.211,5.28,5.362,5.431,5.501,5.57,5.634,5.698,5.768,5.826,5.889,5.953,6.023,6.087,6.168],"weights":[[106,2.6835868786911605e-7],[107,0.0003283417435170299],[108,0.02200160186478718],[109,0.1313234583732416],[110,0.15598793722565998],[111,0.16865586760674084],[112,0.18946420413363965],[113,0.1946047236275549],[114,0.12473089153890711],[115,0.01242790560955671],[116,0.0004636003936048992],[117,0.000011199524102191607]]},
  {"id":"spitzer.irac.i3","svoFilterId":"Spitzer/IRAC.I3","instrument":"spitzer_irac","throughputKind":"irac_spectral_response","response":"energy","effectiveWavelengthUm":5.628062,"pivotWavelengthUm":5.696178,"zeroPoint":null,"psfFwhmArcsec":1.88,"darkCurrentEPerSec":1,"psfWavelengthsUm":[5.02463,5.11888,5.20103,5.280469999999999,5.36238,5.44116,5.51641,5.59981,5.67333,5.75519,5.83287,5.91268,5.9947099999999995,6.07904,6.165780000000001,6.26259,6.3703],"weights":[[106,0.0000012120654819700052],[107,0.0003140331262554639],[108,0.038933056620511074],[109,0.12162912440652524],[110,0.14200048249523445],[111,0.14864779853338797],[112,0.15434754405658546],[113,0.15536574779260712],[114,0.1449175173979441],[115,0.08852421361400103],[116,0.005319050949255543],[117,2.1894221047151944e-7]]},
  {"id":"jwst.miri.f770w","svoFilterId":"JWST/MIRI.F770W","instrument":"jwst_miri_imager","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":7.522494,"pivotWavelengthUm":7.639334,"zeroPoint":27.889621181453926,"psfFwhmArcsec":0.301,"cruciform":0.0012676713,"psfWavelengthsUm":[6.626,6.765,6.887,7.009,7.125,7.247,7.363,7.484,7.606,7.728,7.85,7.977,8.099,8.227,8.354,8.488,8.627],"weights":[[114,0.00003053118987859433],[115,0.003109920894143476],[116,0.06726714741204838],[117,0.11671018672140712],[118,0.12688087991976826],[119,0.13074348861780807],[120,0.13248957838294936],[121,0.13619542929079992],[122,0.13683674797189704],[123,0.12293155717242078],[124,0.02667765673676907],[125,0.00011904853231427894],[126,0.000007827157795565747]]},
  {"id":"spitzer.irac.i4","svoFilterId":"Spitzer/IRAC.I4","instrument":"spitzer_irac","throughputKind":"irac_spectral_response","response":"energy","effectiveWavelengthUm":7.589054,"pivotWavelengthUm":7.79784,"zeroPoint":null,"psfFwhmArcsec":1.98,"darkCurrentEPerSec":3.8,"psfWavelengthsUm":[6.4817800000000005,6.63098,6.77833,6.9231300000000005,7.07425,7.242210000000001,7.40775,7.569960000000001,7.7279,7.88058,8.0519,8.217789999999999,8.3771,8.5568,8.74439,8.95583,9.19401],"weights":[[114,0.0002977598761041497],[115,0.033560696424310796],[116,0.09148729297168305],[117,0.09817563713058301],[118,0.09481071635016068],[119,0.09535532227921396],[120,0.10201332947661748],[121,0.10405033973903008],[122,0.10424866251563757],[123,0.1007147019290297],[124,0.09144156058281383],[125,0.06737973495109027],[126,0.016165944616595096],[127,0.000222077546247221],[128,0.00005522745323696832],[129,0.000020996157646281897]]},
  {"id":"jwst.miri.f1000w","svoFilterId":"JWST/MIRI.F1000W","instrument":"jwst_miri_imager","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":9.879345,"pivotWavelengthUm":9.953116,"zeroPoint":27.544722806457443,"skyMagArcsec2":18.724768317075686,"psfFwhmArcsec":0.356,"cruciform":0.000558457,"psfWavelengthsUm":[9.056,9.172,9.282,9.387,9.497,9.601,9.712,9.816,9.932,10.042,10.152,10.263,10.379,10.489,10.599,10.721,10.848],"weights":[[123,0.00007147814307900872],[124,0.01702499042048352],[125,0.1430163282489153],[126,0.18779853924271764],[127,0.1899107165839454],[128,0.19369726352047462],[129,0.1915846972249776],[130,0.07615081426414697],[131,0.0007392919462950455],[132,0.000005880404964995556]]},
  {"id":"jwst.miri.f1130w","svoFilterId":"JWST/MIRI.F1130W","instrument":"jwst_miri_imager","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":11.296071,"pivotWavelengthUm":11.308501,"zeroPoint":26.23926265670064,"psfFwhmArcsec":0.39,"cruciform":0.0003580043,"psfWavelengthsUm":[10.889,10.988,11.04,11.086,11.133,11.173,11.22,11.26,11.307,11.347,11.394,11.44,11.481,11.527,11.573,11.626,11.718],"weights":[[128,0.00012118437651094587],[129,0.011728856605007741],[130,0.27732757479840453],[131,0.5231737897380335],[132,0.18485026388484968],[133,0.0027979273877824606],[134,4.0320941117559793e-7]]},
  {"id":"wise.w3","svoFilterId":"WISE/WISE.W3","instrument":"wise","throughputKind":"relative_normalised_peak1","response":"energy","effectiveWavelengthUm":11.5608,"pivotWavelengthUm":12.071812,"zeroPoint":null,"psfFwhmArcsec":6.5,"psfWavelengthsUm":[7.82,8.3,8.8,9.32,9.85,10.32,10.79,11.29,11.8,12.35,12.86,13.32,13.77,14.23,14.7,15.25,16.07],"weights":[[118,0.00004657119433031868],[119,0.0022252250443461855],[120,0.02240220430194921],[121,0.03233582110672827],[122,0.03665875254559199],[123,0.036979140701799064],[124,0.03508329317231952],[125,0.03800794394948191],[126,0.038127107663805504],[127,0.040379625742914205],[128,0.04772213462211448],[129,0.04764860989641759],[130,0.047699284934370194],[131,0.04644744657519971],[132,0.048228878906769274],[133,0.04704040353447491],[134,0.05319398416984485],[135,0.06049968965729317],[136,0.0639825368736972],[137,0.06503051683158997],[138,0.06329717349969646],[139,0.052683949481947726],[140,0.04008064243030815],[141,0.028164149558394726],[142,0.005691470126806726],[143,0.0003347634356609681],[144,0.000008200044770577205],[145,4.799973768913983e-7]]},
  {"id":"jwst.miri.f1280w","svoFilterId":"JWST/MIRI.F1280W","instrument":"jwst_miri_imager","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":12.705968,"pivotWavelengthUm":12.810138,"zeroPoint":27.434974419461202,"psfFwhmArcsec":0.43,"cruciform":0.0002520723,"psfWavelengthsUm":[11.637,11.776,11.91,12.049,12.182,12.327,12.472,12.617,12.762,12.907,13.058,13.209,13.371,13.534,13.696,13.864,14.05],"weights":[[130,0.00016596715109486992],[131,0.022434316909462404],[132,0.15501295297644413],[133,0.1846373625426998],[134,0.18424774638377536],[135,0.1819343882257316],[136,0.17421723451060792],[137,0.09542374423122679],[138,0.0019262864327307411],[139,6.362265478893089e-10]]},
  {"id":"jwst.miri.f1500w","svoFilterId":"JWST/MIRI.F1500W","instrument":"jwst_miri_imager","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":14.925707,"pivotWavelengthUm":15.063506,"zeroPoint":27.500574111618544,"psfFwhmArcsec":0.506,"psfWavelengthsUm":[13.557,13.766,13.951,14.137,14.311,14.485,14.659,14.827,15.001,15.175,15.355,15.552,15.755,15.958,16.161,16.364,16.59],"weights":[[134,0.00007355133270149086],[135,0.00883803212636361],[136,0.10396113713539931],[137,0.16585890281714247],[138,0.18060623761275404],[139,0.17907246899491444],[140,0.167025517041081],[141,0.15398664623357292],[142,0.04002726242479435],[143,0.0005502431696596613],[144,1.1116165345540102e-9]]},
  {"id":"jwst.miri.f1800w","svoFilterId":"JWST/MIRI.F1800W","instrument":"jwst_miri_imager","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":17.873417,"pivotWavelengthUm":17.983722,"zeroPoint":27.256575723611327,"psfFwhmArcsec":0.595,"psfWavelengthsUm":[16.544,16.741,16.909,17.078,17.24,17.408,17.576,17.75,17.924,18.104,18.284,18.464,18.649,18.841,19.044,19.247,19.514],"weights":[[138,0.0000018953398280915276],[139,0.00005970917633267783],[140,0.000851474510256854],[141,0.04982135997424993],[142,0.19683933756108596],[143,0.21844727581480874],[144,0.21534176687699008],[145,0.2034755155908184],[146,0.10710576931455588],[147,0.007851278078375885],[148,0.00020443408574491947],[149,1.8367695262067985e-7]]},
  {"id":"jwst.miri.f2100w","svoFilterId":"JWST/MIRI.F2100W","instrument":"jwst_miri_imager","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":20.560106,"pivotWavelengthUm":20.795005,"zeroPoint":27.46847863815756,"skyMagArcsec2":14.996364082490004,"psfFwhmArcsec":0.685,"psfWavelengthsUm":[18.545,18.818,19.073,19.334,19.606,19.885,20.157,20.424,20.691,20.975,21.271,21.555,21.845,22.135,22.437,22.75,23.15],"weights":[[142,0.000020436705681713757],[143,0.0005999199229996229],[144,0.028842943594466913],[145,0.13699645918622355],[146,0.15352204177304693],[147,0.15896518271479607],[148,0.15603644474423037],[149,0.1591697800749301],[150,0.14564936850143145],[151,0.05576909616243496],[152,0.0040685111368977366],[153,0.0003410100705106368],[154,0.000018805412349899496]]},
  {"id":"wise.w4","svoFilterId":"WISE/WISE.W4","instrument":"wise","throughputKind":"relative_normalised_peak1","response":"energy","effectiveWavelengthUm":22.0883,"pivotWavelengthUm":22.194404,"zeroPoint":null,"psfFwhmArcsec":12,"psfWavelengthsUm":[19.93,20.18,20.42,20.65,20.89,21.13,21.36,21.6,21.85,22.1,22.37,22.72,23.09,23.53,24.13,24.66,25.51],"weights":[[145,0.00007210183439631538],[146,0.030219876176473287],[147,0.16112537613968778],[148,0.18831083112202546],[149,0.1862881853424373],[150,0.147797501104369],[151,0.10580831841175477],[152,0.09136029033010189],[153,0.05992729181980193],[154,0.021797420520706247],[155,0.006830880832373193],[156,0.0004619137780489303],[157,1.2587824084289364e-8]]},
  {"id":"spitzer.mips.24","svoFilterId":"Spitzer/MIPS.24mu","instrument":"spitzer_mips24","throughputKind":"relative_normalised_peak1","response":"energy","effectiveWavelengthUm":23.208981,"pivotWavelengthUm":23.593478,"zeroPoint":null,"psfFwhmArcsec":6,"psfWavelengthsUm":[20.825,21.165,21.427,21.696,21.972,22.255,22.545,22.843,23.253,23.57,24.006,24.345,24.81,25.172,25.67,26.322,27.582],"weights":[[143,0.0000012082720963264956],[144,0.00003304254668466714],[145,0.00007338330293176215],[146,0.0007068378356615388],[147,0.01517731463305315],[148,0.11766676530250665],[149,0.16899290137645115],[150,0.15156217401781708],[151,0.13094270513718753],[152,0.13638926257342635],[153,0.12078681312875696],[154,0.07888697934366463],[155,0.04547732606532839],[156,0.020075437062719654],[157,0.00895042736442044],[158,0.0032109966004336145],[159,0.0009631947104149166],[160,0.00010323072644515446]]},
  {"id":"jwst.miri.f2550w","svoFilterId":"JWST/MIRI.F2550W","instrument":"jwst_miri_imager","throughputKind":"system_no_atmosphere","response":"photon","effectiveWavelengthUm":25.151599,"pivotWavelengthUm":25.364002,"zeroPoint":26.672798418614313,"skyMagArcsec2":13.2,"psfFwhmArcsec":0.83,"psfWavelengthsUm":[23.214,23.545,23.771,23.98,24.183,24.397,24.612,24.838,25.076,25.325,25.586,25.865,26.178,26.555,27.025,27.616,28.654],"weights":[[148,0.000029326000391253077],[149,0.000729217695149697],[150,0.014884014055298385],[151,0.14197087054180849],[152,0.2390194867154523],[153,0.21828248751380702],[154,0.171933738891918],[155,0.11234116528945912],[156,0.06470541946027407],[157,0.030227666153652907],[158,0.00587660768278875]]},
  {"id":"herschel.pacs.blue","svoFilterId":"Herschel/Pacs.blue","instrument":"herschel_pacs_phot","throughputKind":"relative_spectral_response","response":"energy","effectiveWavelengthUm":68.919665,"pivotWavelengthUm":70.769638,"zeroPoint":null,"psfFwhmArcsec":5.6,"psfWavelengthsUm":[59.08420563000001,61.06869888000001,62.5,63.69430542,64.82980347,65.89790344000001,67.00170135,68.25939941,69.56520081,71.04799652,72.46379852,73.93720245,75.32959747,76.92310333,78.74019623,80.80809784,84.56659698],"weights":[[174,0.000054337531313437926],[175,0.0028875058346281364],[176,0.0212737214490646],[177,0.058714244636054985],[178,0.09384654429506534],[179,0.12029134481024469],[180,0.12429801017799971],[181,0.10931519121886281],[182,0.10534263937892056],[183,0.10738543133283572],[184,0.09933996173745449],[185,0.07708845168502973],[186,0.046983626792692336],[187,0.02010114287188948],[188,0.007460117957677548],[189,0.0029872227783078564],[190,0.0014508231627755161],[191,0.0006837145047196605],[192,0.00028203218570669285],[193,0.00012102326652386291],[194,0.00005554269750669952],[195,0.0000287390659246331],[196,0.000008630628801689657]]},
  {"id":"spitzer.mips.70","svoFilterId":"Spitzer/MIPS.70mu","instrument":"spitzer_mips24","throughputKind":"relative_normalised_peak1","response":"energy","effectiveWavelengthUm":68.440065,"pivotWavelengthUm":70.890831,"zeroPoint":null,"psfWavelengthsUm":[56.77271,59.832319999999996,61.67899,63.24049,64.4645,65.73682,67.06038000000001,68.43834,69.38887,70.86523000000001,71.88486999999999,73.47057,74.56714000000001,76.27479,78.67714000000001,81.90162,89.21426],"weights":[[172,0.0001084734958522291],[173,0.0015975818939207127],[174,0.006939274640788115],[175,0.019378835136309072],[176,0.03401666861372114],[177,0.05389400356864032],[178,0.08182365588854787],[179,0.10520557323807407],[180,0.11470376241069546],[181,0.11996940590183637],[182,0.11816459416145993],[183,0.10782925202897604],[184,0.08532823770883649],[185,0.05596110893640716],[186,0.03501683470420139],[187,0.021382137335174613],[188,0.013229113764081629],[189,0.00869876238852071],[190,0.005876567289048927],[191,0.004011390313318687],[192,0.002859088920301174],[193,0.0025096955704408826],[194,0.0014471307979447862],[195,0.00004885129290200718]]},
  {"id":"herschel.pacs.green","svoFilterId":"Herschel/Pacs.green","instrument":"herschel_pacs_phot","throughputKind":"relative_spectral_response","response":"energy","effectiveWavelengthUm":97.898566,"pivotWavelengthUm":100.802257,"zeroPoint":null,"psfFwhmArcsec":6.8,"psfWavelengthsUm":[83.85739899000001,86.20690155,87.91210174999999,89.88760376,91.95400237999999,93.67680359,95.4654007,97.08740234,98.76540375,100.7559967,102.8280029,104.98699950000001,107.52700039999999,110.4970016,113.314003,116.9589996,121.5810013],"weights":[[180,0.000018853408017069056],[181,0.00008253872450509539],[182,0.00017089667875953268],[183,0.00006054318271264871],[184,0.00039143935110456577],[185,0.004343046577038328],[186,0.03468357718325191],[187,0.08748532292660688],[188,0.09622917974296104],[189,0.10716835892302061],[190,0.12031448219573984],[191,0.11473507170734544],[192,0.10091930169651038],[193,0.08784510085007649],[194,0.08094268244479999],[195,0.0713380872847171],[196,0.05527755161954557],[197,0.029340422417564786],[198,0.006804394664131994],[199,0.0010981535506544512],[200,0.0006001313084249286],[201,0.00014012614289970787],[202,0.000010737419611559624]]},
  {"id":"spitzer.mips.160","svoFilterId":"Spitzer/MIPS.160mu","instrument":"spitzer_mips24","throughputKind":"relative_normalised_peak1","response":"energy","effectiveWavelengthUm":152.586596,"pivotWavelengthUm":155.353067,"zeroPoint":null,"psfWavelengthsUm":[131.5263,137.4021,141.0371,143.5691,145.927,148.3637,150.3158,152.32,154.3784,156.8,158.9821,161.2258,163.5338,166.2537,168.7089,172.3449,178.5],"weights":[[191,0.00003443431964925474],[192,0.00016479363182237878],[193,0.00020615663226883216],[194,0.0002800477208812124],[195,0.0005940534494186941],[196,0.0016032872023171091],[197,0.00438174280831764],[198,0.014548004949814541],[199,0.03559829681750802],[200,0.06679478428420432],[201,0.11165208122068593],[202,0.14004086587919973],[203,0.1556381517107212],[204,0.14782260597224134],[205,0.13959584183743676],[206,0.10655317698860473],[207,0.050241777115928456],[208,0.01694547900869097],[209,0.005540172556537107],[210,0.0016540328720460794],[211,0.00011021302170564889]]},
  {"id":"herschel.pacs.red","svoFilterId":"Herschel/Pacs.red","instrument":"herschel_pacs_phot","throughputKind":"relative_spectral_response","response":"energy","effectiveWavelengthUm":153.931728,"pivotWavelengthUm":161.890534,"zeroPoint":null,"psfFwhmArcsec":11.4,"psfWavelengthsUm":[127.7959976,132.01300049999998,135.1349945,138.88900759999999,141.8439941,145.4550018,148.6990051,152.6719971,156.25,160,164.6089935,169.4920044,175.43899539999998,181.8179932,188.67900079999998,196.0780029,207.25399779999998],"weights":[[194,0.000027252852584686318],[195,0.0003942159739575292],[196,0.0022496547611327283],[197,0.012172117612165849],[198,0.0438087803676371],[199,0.07807338268629732],[200,0.0869756646457732],[201,0.09031188108257207],[202,0.08990266870072387],[203,0.08816967968568441],[204,0.0828972214450035],[205,0.07495549293130416],[206,0.06724246553557235],[207,0.061888293927968914],[208,0.05886391667666159],[209,0.05546721276509483],[210,0.046256387477377175],[211,0.03177513145127944],[212,0.016440197802236215],[213,0.006982622066833723],[214,0.0028436191710832543],[215,0.0011826084949334837],[216,0.0005534443793605297],[217,0.00027945324588808386],[218,0.0001454380211888799],[219,0.00006802870503110222],[220,0.000034395157711837376],[221,0.000016719037745836672],[222,0.000012582886414405141],[223,0.000008590161321365499],[224,8.802914604220888e-7]]},
  {"id":"herschel.spire.psw","svoFilterId":"Herschel/SPIRE.PSW","instrument":"herschel_spire_phot","throughputKind":"relative_spectral_response","response":"energy","effectiveWavelengthUm":242.826953,"pivotWavelengthUm":248.286651,"zeroPoint":null,"psfFwhmArcsec":17.9,"psfWavelengthsUm":[209.77553999999998,215.517241,220.167327,224.51728799999998,229.042602,233.20895499999997,237.586125,242.072137,246.123554,251.004016,255.36261499999998,259.942813,264.62027,269.541779,274.57441,280.583614,287.686997],"weights":[[207,0.00004610143771561994],[208,0.0002807688757037093],[209,0.0006504573689806025],[210,0.0021686875329366725],[211,0.016091037559820213],[212,0.06916149804628444],[213,0.10050968924118944],[214,0.1090294945703982],[215,0.1182704703659419],[216,0.11833957798765721],[217,0.11731917243649065],[218,0.11707640890601047],[219,0.11060339361530672],[220,0.08739081287962444],[221,0.03200629186907511],[222,0.0009404493994974129],[223,0.00011401525627725179],[224,0.0000016726510898168782]]},
  {"id":"herschel.spire.pmw","svoFilterId":"Herschel/SPIRE.PMW","instrument":"herschel_spire_phot","throughputKind":"relative_spectral_response","response":"energy","effectiveWavelengthUm":341.050183,"pivotWavelengthUm":348.435072,"zeroPoint":null,"psfFwhmArcsec":24.2,"psfWavelengthsUm":[296.033156,303.122158,309.501702,315.258512,322.164948,327.332242,333.778371,339.32813,345.065562,352.11267599999996,358.29451800000004,364.697301,371.333086,378.21482599999996,385.356455,392.772977,403.71417],"weights":[[218,0.00005893482292256295],[219,0.0008560132128017268],[220,0.004951887626374823],[221,0.0408937822508297],[222,0.09818509672060292],[223,0.10887839307669996],[224,0.11707812723744122],[225,0.11896645359829941],[226,0.11850368071044734],[227,0.11853896775110845],[228,0.11629658535798862],[229,0.09999170932443448],[230,0.04895648686697614],[231,0.007552141370741875],[232,0.0002641362603273056],[233,0.000027603812003449146]]},
  {"id":"herschel.spire.plw","svoFilterId":"Herschel/SPIRE.PLW","instrument":"herschel_spire_phot","throughputKind":"relative_spectral_response","response":"energy","effectiveWavelengthUm":482.624653,"pivotWavelengthUm":500.376107,"zeroPoint":null,"psfFwhmArcsec":35.4,"psfWavelengthsUm":[411.692054,421.94092800000004,429.000429,438.21209500000003,445.83147599999995,455.78851399999996,466.200466,477.099237,488.51978499999996,500.500501,513.083633,526.315789,540.248514,557.724484,573.394495,589.970501,607.533414],"weights":[[226,0.000003084839684975965],[227,0.00011095103528975386],[228,0.00045225247369369884],[229,0.004119774785366633],[230,0.03525193187480568],[231,0.09599482089241312],[232,0.10916939023208495],[233,0.10207347086699627],[234,0.0968120550192776],[235,0.08780473890137425],[236,0.0833824381262506],[237,0.07872937280479606],[238,0.07775618968050045],[239,0.07581685152262466],[240,0.07515024604648479],[241,0.06166422619475083],[242,0.011640533232075192],[243,0.002194478447161662],[244,0.0009076132548538591],[245,0.0004439250340105891],[246,0.00024282042715149352],[247,0.00014821936712738177],[248,0.00008866758253251186],[249,0.000040990707072142514],[250,9.566516209161887e-7]]},
];
export const SURVEY_PRESETS: Record<Exclude<SurveyPresetId, 'custom_lambda' | 'custom_bands'>, SurveyPresetConfig> = {
  "alexa65_rgb": {
    "displayWeightsRgb": [
      1,
      1,
      1
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0,
    "luptonQ": 8,
    "description": "Visible RGB passband proxies for A3X. No measured CFA response.",
    "label": "IMAX digital (Alexa 65)",
    "camera": "alexa65",
    "bandIds": [
      "hst.acs.f625w",
      "hst.acs.f555w",
      "hst.acs.f435w"
    ],
    "id": "alexa65_rgb",
    "wavelengthsUm": [
      0.62662,
      0.533175,
      0.434162
    ],
    "defaultSpikeMode": "clean",
    "bandLabels": [
      "hst.acs.f625w",
      "hst.acs.f555w",
      "hst.acs.f435w"
    ]
  },
  "hst_true_halpha": {
    "displayWeightsRgb": [
      0.68,
      1.02,
      1.62
    ],
    "displayGain": 0.48,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 9.2,
    "description": "ACS/WFC BVI with continuum-subtracted F658N",
    "id": "hst_true_halpha",
    "label": "Hubble ACS + Hα",
    "bandIds": [
      "hst.acs.f814w",
      "hst.acs.f606w",
      "hst.acs.f435w"
    ],
    "halphaNarrowbandWeight": 1.95,
    "camera": "hst_acs",
    "halphaBandId": "hst.acs.f658n",
    "wavelengthsUm": [
      0.797339,
      0.580926,
      0.434162
    ],
    "defaultSpikeMode": "hst_4vane",
    "bandLabels": [
      "hst.acs.f814w",
      "hst.acs.f606w",
      "hst.acs.f435w"
    ]
  },
  "jwst_feast_rgb": {
    "displayWeightsRgb": [
      1,
      1,
      1
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "Three-band approximation to FEAST M51",
    "bandCameras": {
      "jwst.miri.f770w": "jwst_miri",
      "jwst.nircam.f335m": "jwst_nircam_lw"
    },
    "label": "JWST stars + PAHs",
    "camera": "jwst_nircam",
    "bandIds": [
      "jwst.miri.f770w",
      "jwst.nircam.f335m",
      "jwst.nircam.f200w"
    ],
    "id": "jwst_feast_rgb",
    "wavelengthsUm": [
      7.522494,
      3.353881,
      1.967077
    ],
    "defaultSpikeMode": "jwst_6plus2",
    "bandLabels": [
      "jwst.miri.f770w",
      "jwst.nircam.f335m",
      "jwst.nircam.f200w"
    ]
  },
  "roman_fornax_rgb": {
    "displayWeightsRgb": [
      1,
      1,
      1
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "WFI release colour layers without the separate F146 luminance",
    "label": "Roman Fornax A RGB",
    "camera": "roman_wfi",
    "bandIds": [
      "roman.wfi.f213",
      "roman.wfi.f158",
      "roman.wfi.f062"
    ],
    "id": "roman_fornax_rgb",
    "wavelengthsUm": [
      2.111687,
      1.557783,
      0.614154
    ],
    "defaultSpikeMode": "roman_6vane",
    "bandLabels": [
      "roman.wfi.f213",
      "roman.wfi.f158",
      "roman.wfi.f062"
    ]
  },
  "phangs_jwst": {
    "displayWeightsRgb": [
      0.86,
      0.84,
      1.34
    ],
    "displayGain": 0.36,
    "displayPsfSigmaPx": 0.58,
    "luptonQ": 8.6,
    "description": "Five-band mix inspired by PHANGS-JWST",
    "bandCameras": {
      "jwst.miri.f1130w": "jwst_miri",
      "jwst.miri.f770w": "jwst_miri",
      "jwst.miri.f2100w": "jwst_miri",
      "jwst.nircam.f335m": "jwst_nircam_lw"
    },
    "id": "phangs_jwst",
    "label": "PHANGS-inspired JWST",
    "bandIds": [
      "jwst.miri.f1130w",
      "jwst.miri.f770w",
      "jwst.nircam.f200w"
    ],
    "channelMix": [
      [
        {
          "bandId": "jwst.miri.f1130w",
          "weight": 0.52
        },
        {
          "bandId": "jwst.miri.f770w",
          "weight": 0.3
        },
        {
          "bandId": "jwst.miri.f2100w",
          "weight": 0.18
        }
      ],
      [
        {
          "bandId": "jwst.miri.f770w",
          "weight": 0.56
        },
        {
          "bandId": "jwst.nircam.f335m",
          "weight": 0.26
        },
        {
          "bandId": "jwst.nircam.f200w",
          "weight": 0.22
        }
      ],
      [
        {
          "bandId": "jwst.nircam.f200w",
          "weight": 0.86
        },
        {
          "bandId": "jwst.nircam.f335m",
          "weight": 0.14
        }
      ]
    ],
    "camera": "jwst_nircam",
    "wavelengthsUm": [
      11.296071,
      7.522494,
      1.967077
    ],
    "defaultSpikeMode": "jwst_6plus2",
    "bandLabels": [
      "jwst.miri.f1130w + jwst.miri.f770w + jwst.miri.f2100w",
      "jwst.miri.f770w + jwst.nircam.f335m + jwst.nircam.f200w",
      "jwst.nircam.f200w + jwst.nircam.f335m"
    ]
  },
  "sdss_opt": {
    "displayWeightsRgb": [
      0.74,
      1,
      1.44
    ],
    "displayGain": 0.42,
    "displayPsfSigmaPx": 1.02,
    "luptonQ": 8,
    "description": "SDSS-style asinh",
    "id": "sdss_opt",
    "label": "SDSS optical",
    "bandIds": [
      "sdss.i",
      "sdss.r",
      "sdss.g"
    ],
    "camera": "sdss_2p5m",
    "wavelengthsUm": [
      0.745789,
      0.614112,
      0.467178
    ],
    "defaultSpikeMode": "ground_moffat",
    "bandLabels": [
      "sdss.i",
      "sdss.r",
      "sdss.g"
    ]
  },
  "jwst_nircam": {
    "displayWeightsRgb": [
      1.32,
      0.78,
      1.04
    ],
    "displayGain": 0.36,
    "displayPsfSigmaPx": 0.54,
    "luptonQ": 9.5,
    "description": "NIRCam chromatic mix",
    "bandCameras": {
      "jwst.nircam.f335m": "jwst_nircam_lw"
    },
    "id": "jwst_nircam",
    "label": "JWST stars and dust",
    "bandIds": [
      "jwst.nircam.f335m",
      "jwst.nircam.f200w",
      "jwst.nircam.f115w"
    ],
    "camera": "jwst_nircam",
    "wavelengthsUm": [
      3.353881,
      1.967077,
      1.143159
    ],
    "defaultSpikeMode": "jwst_6plus2",
    "bandLabels": [
      "jwst.nircam.f335m",
      "jwst.nircam.f200w",
      "jwst.nircam.f115w"
    ]
  },
  "jwst_miri": {
    "displayWeightsRgb": [
      1.24,
      0.88,
      0.54
    ],
    "displayGain": 0.34,
    "displayPsfSigmaPx": 0.78,
    "luptonQ": 7.8,
    "description": "MIRI dust composite",
    "id": "jwst_miri",
    "label": "JWST mid infrared",
    "bandIds": [
      "jwst.miri.f2100w",
      "jwst.miri.f1130w",
      "jwst.miri.f770w"
    ],
    "channelMix": [
      [
        {
          "bandId": "jwst.miri.f2100w",
          "weight": 0.58
        },
        {
          "bandId": "jwst.miri.f1130w",
          "weight": 0.42
        }
      ],
      [
        {
          "bandId": "jwst.miri.f1130w",
          "weight": 0.46
        },
        {
          "bandId": "jwst.miri.f770w",
          "weight": 0.54
        }
      ],
      [
        {
          "bandId": "jwst.miri.f770w",
          "weight": 1
        }
      ]
    ],
    "camera": "jwst_miri",
    "wavelengthsUm": [
      20.560106,
      11.296071,
      7.522494
    ],
    "defaultSpikeMode": "jwst_6plus2",
    "bandLabels": [
      "jwst.miri.f2100w + jwst.miri.f1130w",
      "jwst.miri.f1130w + jwst.miri.f770w",
      "jwst.miri.f770w"
    ]
  },
  "galex_uv": {
    "displayWeightsRgb": [
      0.86,
      1,
      1.38
    ],
    "displayGain": 0.5,
    "displayPsfSigmaPx": 1.35,
    "luptonQ": 4.5,
    "description": "Gil de Paz et al. UV mix",
    "id": "galex_uv",
    "label": "GALEX ultraviolet",
    "bandIds": [
      "galex.nuv",
      "galex.nuv",
      "galex.fuv"
    ],
    "camera": "galex_uv",
    "recipe": "galex",
    "wavelengthsUm": [
      0.230337,
      0.230337,
      0.154885
    ],
    "channelMix": [
      [
        {
          "bandId": "galex.nuv",
          "weight": 1
        }
      ],
      [
        {
          "bandId": "galex.nuv",
          "weight": 0.8
        },
        {
          "bandId": "galex.fuv",
          "weight": 0.2
        }
      ],
      [
        {
          "bandId": "galex.fuv",
          "weight": 1
        }
      ]
    ],
    "defaultSpikeMode": "ground_moffat",
    "bandLabels": [
      "galex.nuv",
      "galex.nuv + galex.fuv",
      "galex.fuv"
    ]
  },
  "euclid_ero": {
    "displayWeightsRgb": [
      0.54,
      0.8,
      1.62
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.56,
    "luptonQ": 9.6,
    "description": "Cuillandre et al. H, Y, VIS",
    "bandCameras": {
      "euclid.nisp.h": "euclid_nisp_p",
      "euclid.nisp.y": "euclid_nisp_p"
    },
    "id": "euclid_ero",
    "label": "Euclid early release",
    "bandIds": [
      "euclid.nisp.h",
      "euclid.nisp.y",
      "euclid.vis"
    ],
    "camera": "euclid_vis",
    "wavelengthsUm": [
      1.741063,
      1.06886,
      0.686974
    ],
    "defaultSpikeMode": "euclid_6vane",
    "bandLabels": [
      "euclid.nisp.h",
      "euclid.nisp.y",
      "euclid.vis"
    ]
  },
  "roman_wfi": {
    "displayWeightsRgb": [
      1.06,
      0.88,
      0.94
    ],
    "displayGain": 0.46,
    "displayPsfSigmaPx": 0.42,
    "luptonQ": 10.2,
    "description": "Illustrative Roman six-filter mix",
    "id": "roman_wfi",
    "label": "Roman wide field",
    "bandIds": [
      "roman.wfi.f184",
      "roman.wfi.f129",
      "roman.wfi.f087"
    ],
    "channelMix": [
      [
        {
          "bandId": "roman.wfi.f184",
          "weight": 0.58
        },
        {
          "bandId": "roman.wfi.f158",
          "weight": 0.42
        }
      ],
      [
        {
          "bandId": "roman.wfi.f129",
          "weight": 0.56
        },
        {
          "bandId": "roman.wfi.f106",
          "weight": 0.44
        }
      ],
      [
        {
          "bandId": "roman.wfi.f087",
          "weight": 0.68
        },
        {
          "bandId": "roman.wfi.f062",
          "weight": 0.32
        }
      ]
    ],
    "camera": "roman_wfi",
    "wavelengthsUm": [
      1.829096,
      1.275999,
      0.865097
    ],
    "defaultSpikeMode": "roman_6vane",
    "bandLabels": [
      "roman.wfi.f184 + roman.wfi.f158",
      "roman.wfi.f129 + roman.wfi.f106",
      "roman.wfi.f087 + roman.wfi.f062"
    ]
  },
  "nir_roman_jwst": {
    "displayWeightsRgb": [
      1.12,
      0.86,
      0.96
    ],
    "displayGain": 0.35,
    "displayPsfSigmaPx": 0.64,
    "luptonQ": 9,
    "description": "Illustrative near-infrared mix",
    "bandCameras": {
      "roman.wfi.f158": "roman_wfi"
    },
    "id": "nir_roman_jwst",
    "label": "Roman + JWST",
    "bandIds": [
      "jwst.nircam.f200w",
      "roman.wfi.f158",
      "jwst.nircam.f115w"
    ],
    "camera": "jwst_nircam",
    "wavelengthsUm": [
      1.967077,
      1.557783,
      1.143159
    ],
    "defaultSpikeMode": "jwst_6plus2",
    "bandLabels": [
      "jwst.nircam.f200w",
      "roman.wfi.f158",
      "jwst.nircam.f115w"
    ]
  },
  "legacy_grz": {
    "displayWeightsRgb": [
      2.2,
      3.4,
      6
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "VERIFIED legacypipe sdss_rgb: nanomaggies; scales g 6.0->B, r 3.4->G, z 2.2->R; img'=max(0,img*scale+0.03); I=mean(img'); f=asinh(20 I)/sqrt(20); plane=clip(img'*f/I,0,1). North: bass.g/bass.r/mzls.z.",
    "label": "DESI Legacy grz",
    "noiseFootprint": 0.8,
    "stretch": "sdss_rgb",
    "id": "legacy_grz",
    "camera": "decals_decam",
    "bandIds": [
      "decam.z",
      "decam.r",
      "decam.g"
    ],
    "wavelengthsUm": [
      0.915488,
      0.637044,
      0.47699
    ],
    "defaultSpikeMode": "ground_moffat",
    "bandLabels": [
      "decam.z",
      "decam.r",
      "decam.g"
    ]
  },
  "des_gri": {
    "displayWeightsRgb": [
      1,
      1,
      1
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "Lupton-style asinh; DES cutout parameters not verified",
    "label": "DES gri",
    "stackCount": 8,
    "id": "des_gri",
    "camera": "decals_decam",
    "bandIds": [
      "decam.i",
      "decam.r",
      "decam.g"
    ],
    "wavelengthsUm": [
      0.77743,
      0.637044,
      0.47699
    ],
    "defaultSpikeMode": "ground_moffat",
    "bandLabels": [
      "decam.i",
      "decam.r",
      "decam.g"
    ]
  },
  "ps1_gri": {
    "displayWeightsRgb": [
      1,
      1,
      1
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "VERIFIED PS1 cutout colour image maps y->R, i->G, g->B; stretch undocumented",
    "label": "Pan-STARRS gri",
    "noiseFootprint": 1.6,
    "id": "ps1_gri",
    "camera": "ps1_gpc1",
    "bandIds": [
      "ps1.i",
      "ps1.r",
      "ps1.g"
    ],
    "wavelengthsUm": [
      0.750303,
      0.615547,
      0.481016
    ],
    "defaultSpikeMode": "ground_moffat",
    "bandLabels": [
      "ps1.i",
      "ps1.r",
      "ps1.g"
    ]
  },
  "hsc_gri": {
    "displayWeightsRgb": [
      1,
      1,
      1
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "VERIFIED hscMap offers Lupton+04 asinh; PDR3 Fig 8 gri composite; Q/stretch undocumented",
    "label": "Subaru HSC gri",
    "id": "hsc_gri",
    "camera": "subaru_hsc",
    "bandIds": [
      "hsc.i",
      "hsc.r",
      "hsc.g"
    ],
    "wavelengthsUm": [
      0.768236,
      0.616633,
      0.475871
    ],
    "defaultSpikeMode": "ground_moffat",
    "bandLabels": [
      "hsc.i",
      "hsc.r",
      "hsc.g"
    ]
  },
  "kids_gri": {
    "displayWeightsRgb": [
      1,
      1,
      1
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "chromatic asinh (no documented KiDS convention found)",
    "label": "KiDS gri",
    "id": "kids_gri",
    "camera": "vst_omegacam",
    "bandIds": [
      "omegacam.i_sdss",
      "omegacam.r_sdss",
      "omegacam.g_sdss"
    ],
    "wavelengthsUm": [
      0.750773,
      0.624129,
      0.467869
    ],
    "defaultSpikeMode": "ground_moffat",
    "bandLabels": [
      "omegacam.i_sdss",
      "omegacam.r_sdss",
      "omegacam.g_sdss"
    ]
  },
  "cfht_gri": {
    "displayWeightsRgb": [
      1,
      1,
      1
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "chromatic asinh (no documented convention found)",
    "label": "CFHT gri",
    "id": "cfht_gri",
    "camera": "cfht_megacam",
    "bandIds": [
      "megacam.i",
      "megacam.r",
      "megacam.g"
    ],
    "wavelengthsUm": [
      0.76412,
      0.633565,
      0.472106
    ],
    "defaultSpikeMode": "ground_moffat",
    "bandLabels": [
      "megacam.i",
      "megacam.r",
      "megacam.g"
    ]
  },
  "lsst_gri": {
    "displayWeightsRgb": [
      1,
      1,
      1
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "VERIFIED DP1 colour HiPS use improved Lupton+04 asinh (Lust et al. in prep); filter choice varies",
    "label": "Rubin LSST gri",
    "id": "lsst_gri",
    "camera": "rubin_lsstcam",
    "bandIds": [
      "lsst.i",
      "lsst.r",
      "lsst.g"
    ],
    "wavelengthsUm": [
      0.751617,
      0.61604,
      0.474431
    ],
    "defaultSpikeMode": "ground_moffat",
    "bandLabels": [
      "lsst.i",
      "lsst.r",
      "lsst.g"
    ]
  },
  "sdss_gri": {
    "displayWeightsRgb": [
      1,
      1,
      1
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "VERIFIED Lupton+04 asinh, SDSS example Q=8, alpha=0.02, f_nu inputs; SkyServer i->R, r->G, g->B",
    "label": "SDSS gri",
    "id": "sdss_gri",
    "camera": "sdss_2p5m",
    "bandIds": [
      "sdss.i",
      "sdss.r",
      "sdss.g"
    ],
    "wavelengthsUm": [
      0.745789,
      0.614112,
      0.467178
    ],
    "defaultSpikeMode": "ground_moffat",
    "bandLabels": [
      "sdss.i",
      "sdss.r",
      "sdss.g"
    ]
  },
  "euclid_vis_y_h": {
    "displayWeightsRgb": [
      1,
      1,
      1
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "VERIFIED Cuillandre+24: H->R, Y->G, VIS->B, J unused; optional LAB with VIS as luminance",
    "bandCameras": {
      "euclid.nisp.h": "euclid_nisp_p",
      "euclid.nisp.y": "euclid_nisp_p"
    },
    "label": "Euclid H Y VIS",
    "id": "euclid_vis_y_h",
    "camera": "euclid_vis",
    "bandIds": [
      "euclid.nisp.h",
      "euclid.nisp.y",
      "euclid.vis"
    ],
    "wavelengthsUm": [
      1.741063,
      1.06886,
      0.686974
    ],
    "defaultSpikeMode": "euclid_6vane",
    "bandLabels": [
      "euclid.nisp.h",
      "euclid.nisp.y",
      "euclid.vis"
    ]
  },
  "hst_acs_bvi": {
    "displayWeightsRgb": [
      1,
      1,
      1
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "chromatic ordering (Rector+07)",
    "label": "Hubble ACS BVI",
    "id": "hst_acs_bvi",
    "camera": "hst_acs",
    "bandIds": [
      "hst.acs.f814w",
      "hst.acs.f606w",
      "hst.acs.f435w"
    ],
    "wavelengthsUm": [
      0.797339,
      0.580926,
      0.434162
    ],
    "defaultSpikeMode": "hst_4vane",
    "bandLabels": [
      "hst.acs.f814w",
      "hst.acs.f606w",
      "hst.acs.f435w"
    ]
  },
  "phangs_hst": {
    "displayWeightsRgb": [
      1,
      1,
      1
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "chromatic ordering; Lee+23 Fig 6 HST layer is R F814W/F555W/F438W, G F336W, B F275W (different mapping)",
    "label": "PHANGS-inspired Hubble",
    "id": "phangs_hst",
    "camera": "hst_wfc3_uvis",
    "bandIds": [
      "hst.wfc3.f814w",
      "hst.wfc3.f555w",
      "hst.wfc3.f438w"
    ],
    "wavelengthsUm": [
      0.795484,
      0.523533,
      0.432226
    ],
    "channelMix": [
      [
        {
          "bandId": "hst.wfc3.f814w",
          "weight": 1
        }
      ],
      [
        {
          "bandId": "hst.wfc3.f555w",
          "weight": 1
        }
      ],
      [
        {
          "bandId": "hst.wfc3.f438w",
          "weight": 0.5
        },
        {
          "bandId": "hst.wfc3.f336w",
          "weight": 0.5
        }
      ]
    ],
    "defaultSpikeMode": "hst_4vane",
    "bandLabels": [
      "hst.wfc3.f814w",
      "hst.wfc3.f555w",
      "hst.wfc3.f438w + hst.wfc3.f336w"
    ]
  },
  "hst_wfc3ir": {
    "displayWeightsRgb": [
      1,
      1,
      1
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "chromatic asinh",
    "label": "Hubble WFC3 infrared",
    "id": "hst_wfc3ir",
    "camera": "hst_wfc3_ir",
    "bandIds": [
      "hst.wfc3.f160w",
      "hst.wfc3.f125w",
      "hst.wfc3.f105w"
    ],
    "wavelengthsUm": [
      1.527847,
      1.236355,
      1.043083
    ],
    "defaultSpikeMode": "hst_4vane",
    "bandLabels": [
      "hst.wfc3.f160w",
      "hst.wfc3.f125w",
      "hst.wfc3.f105w"
    ]
  },
  "jwst_nircam_short": {
    "displayWeightsRgb": [
      1,
      1,
      1
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "chromatic ordering (STScI press)",
    "label": "JWST NIRCam short",
    "id": "jwst_nircam_short",
    "camera": "jwst_nircam",
    "bandIds": [
      "jwst.nircam.f200w",
      "jwst.nircam.f150w",
      "jwst.nircam.f090w"
    ],
    "wavelengthsUm": [
      1.967077,
      1.487409,
      0.89875
    ],
    "defaultSpikeMode": "jwst_6plus2",
    "bandLabels": [
      "jwst.nircam.f200w",
      "jwst.nircam.f150w",
      "jwst.nircam.f090w"
    ]
  },
  "jwst_nircam_long": {
    "displayWeightsRgb": [
      1.55,
      0.8,
      1.06
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "chromatic ordering (STScI press); LW camera 0.063\"/px",
    "label": "JWST NIRCam long",
    "camera": "jwst_nircam_lw",
    "id": "jwst_nircam_long",
    "bandIds": [
      "jwst.nircam.f444w",
      "jwst.nircam.f356w",
      "jwst.nircam.f277w"
    ],
    "wavelengthsUm": [
      4.348295,
      3.525251,
      2.741001
    ],
    "defaultSpikeMode": "jwst_6plus2",
    "bandLabels": [
      "jwst.nircam.f444w",
      "jwst.nircam.f356w",
      "jwst.nircam.f277w"
    ]
  },
  "jwst_nircam_sw_lw": {
    "displayWeightsRgb": [
      1,
      1,
      1
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "chromatic ordering (CEERS/JADES-like)",
    "bandCameras": {
      "jwst.nircam.f444w": "jwst_nircam_lw",
      "jwst.nircam.f277w": "jwst_nircam_lw",
      "jwst.nircam.f356w": "jwst_nircam_lw"
    },
    "label": "JWST NIRCam combined",
    "id": "jwst_nircam_sw_lw",
    "camera": "jwst_nircam",
    "bandIds": [
      "jwst.nircam.f444w",
      "jwst.nircam.f277w",
      "jwst.nircam.f150w"
    ],
    "wavelengthsUm": [
      4.348295,
      2.741001,
      1.487409
    ],
    "channelMix": [
      [
        {
          "bandId": "jwst.nircam.f444w",
          "weight": 0.5
        },
        {
          "bandId": "jwst.nircam.f356w",
          "weight": 0.5
        }
      ],
      [
        {
          "bandId": "jwst.nircam.f277w",
          "weight": 0.5
        },
        {
          "bandId": "jwst.nircam.f200w",
          "weight": 0.5
        }
      ],
      [
        {
          "bandId": "jwst.nircam.f150w",
          "weight": 0.5
        },
        {
          "bandId": "jwst.nircam.f115w",
          "weight": 0.5
        }
      ]
    ],
    "defaultSpikeMode": "jwst_6plus2",
    "bandLabels": [
      "jwst.nircam.f444w + jwst.nircam.f356w",
      "jwst.nircam.f277w + jwst.nircam.f200w",
      "jwst.nircam.f150w + jwst.nircam.f115w"
    ]
  },
  "phangs_miri": {
    "displayWeightsRgb": [
      1,
      1,
      1
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "Lee et al. colour assignments with illustrative weights and grey F1000W",
    "label": "PHANGS MIRI",
    "channelMix": [
      [
        {
          "bandId": "jwst.miri.f2100w",
          "weight": 1
        },
        {
          "bandId": "jwst.miri.f1130w",
          "weight": 0.7
        },
        {
          "bandId": "jwst.miri.f1000w",
          "weight": 0.25
        }
      ],
      [
        {
          "bandId": "jwst.miri.f1130w",
          "weight": 0.4
        },
        {
          "bandId": "jwst.miri.f770w",
          "weight": 0.65
        },
        {
          "bandId": "jwst.miri.f1000w",
          "weight": 0.25
        }
      ],
      [
        {
          "bandId": "jwst.miri.f770w",
          "weight": 1
        },
        {
          "bandId": "jwst.miri.f1000w",
          "weight": 0.25
        }
      ]
    ],
    "id": "phangs_miri",
    "camera": "jwst_miri",
    "bandIds": [
      "jwst.miri.f2100w",
      "jwst.miri.f1130w",
      "jwst.miri.f770w"
    ],
    "wavelengthsUm": [
      20.560106,
      11.296071,
      7.522494
    ],
    "defaultSpikeMode": "jwst_6plus2",
    "bandLabels": [
      "jwst.miri.f2100w + jwst.miri.f1130w + jwst.miri.f1000w",
      "jwst.miri.f1130w + jwst.miri.f770w + jwst.miri.f1000w",
      "jwst.miri.f770w + jwst.miri.f1000w"
    ]
  },
  "roman_wfi_3band": {
    "displayWeightsRgb": [
      1,
      1,
      1
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "chromatic ordering; no recipe found for NASA release 26-101 (7 Dec 2026)",
    "label": "Roman three bands",
    "id": "roman_wfi_3band",
    "camera": "roman_wfi",
    "bandIds": [
      "roman.wfi.f158",
      "roman.wfi.f106",
      "roman.wfi.f062"
    ],
    "wavelengthsUm": [
      1.557783,
      1.046504,
      0.614154
    ],
    "defaultSpikeMode": "roman_6vane",
    "bandLabels": [
      "roman.wfi.f158",
      "roman.wfi.f106",
      "roman.wfi.f062"
    ]
  },
  "spitzer_irac": {
    "displayWeightsRgb": [
      1,
      1,
      1
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "SINGS/S4G-style chromatic",
    "label": "Spitzer IRAC",
    "id": "spitzer_irac",
    "camera": "spitzer_irac",
    "bandIds": [
      "spitzer.irac.i4",
      "spitzer.irac.i2",
      "spitzer.irac.i1"
    ],
    "wavelengthsUm": [
      7.589054,
      4.436556,
      3.507483
    ],
    "defaultSpikeMode": "clean",
    "bandLabels": [
      "spitzer.irac.i4",
      "spitzer.irac.i2",
      "spitzer.irac.i1"
    ]
  },
  "wise": {
    "displayWeightsRgb": [
      0.23,
      2.1,
      1.1
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "press W1 blue, W2 cyan, W3 green, W4 red; unWISE W1/W2 two-colour",
    "label": "WISE",
    "id": "wise",
    "camera": "wise",
    "bandIds": [
      "wise.w3",
      "wise.w2",
      "wise.w1"
    ],
    "wavelengthsUm": [
      11.5608,
      4.6028,
      3.3526
    ],
    "defaultSpikeMode": "clean",
    "bandLabels": [
      "wise.w3",
      "wise.w2",
      "wise.w1"
    ]
  },
  "galex": {
    "displayWeightsRgb": [
      1,
      1,
      1
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "VERIFIED Gil de Paz+07: asinh; FUV(2-px smoothed)->B, NUV->R, G=0.2 FUV+0.8 NUV",
    "label": "GALEX atlas",
    "id": "galex",
    "camera": "galex_uv",
    "bandIds": [
      "galex.nuv",
      "galex.nuv",
      "galex.fuv"
    ],
    "wavelengthsUm": [
      0.230337,
      0.230337,
      0.154885
    ],
    "channelMix": [
      [
        {
          "bandId": "galex.nuv",
          "weight": 1
        }
      ],
      [
        {
          "bandId": "galex.nuv",
          "weight": 0.8
        },
        {
          "bandId": "galex.fuv",
          "weight": 0.2
        }
      ],
      [
        {
          "bandId": "galex.fuv",
          "weight": 1
        }
      ]
    ],
    "defaultSpikeMode": "ground_moffat",
    "bandLabels": [
      "galex.nuv",
      "galex.nuv + galex.fuv",
      "galex.fuv"
    ]
  },
  "twomass": {
    "displayWeightsRgb": [
      1,
      1,
      1
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "Ks->R, H->G, J->B (Jarrett+03 LGA style)",
    "label": "2MASS",
    "id": "twomass",
    "camera": "twomass_camera",
    "bandIds": [
      "2mass.ks",
      "2mass.h",
      "2mass.j"
    ],
    "wavelengthsUm": [
      2.159,
      1.662,
      1.235
    ],
    "defaultSpikeMode": "ground_moffat",
    "bandLabels": [
      "2mass.ks",
      "2mass.h",
      "2mass.j"
    ]
  },
  "vista_yjks": {
    "displayWeightsRgb": [
      1,
      1,
      1
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "chromatic",
    "label": "VISTA",
    "id": "vista_yjks",
    "camera": "vista_vircam",
    "bandIds": [
      "vista.ks",
      "vista.j",
      "vista.y"
    ],
    "wavelengthsUm": [
      2.143542,
      1.248104,
      1.019644
    ],
    "defaultSpikeMode": "ground_moffat",
    "bandLabels": [
      "vista.ks",
      "vista.j",
      "vista.y"
    ]
  },
  "gaia": {
    "displayWeightsRgb": [
      1,
      1,
      1
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "no 2D images; HEALPix-binned flux/star-count maps coloured from BP/RP",
    "label": "Gaia",
    "id": "gaia",
    "camera": "gaia_astro_photometer",
    "bandIds": [
      "gaia.rp",
      "gaia.g",
      "gaia.bp"
    ],
    "wavelengthsUm": [
      0.761996,
      0.582239,
      0.503575
    ],
    "defaultSpikeMode": "clean",
    "bandLabels": [
      "gaia.rp",
      "gaia.g",
      "gaia.bp"
    ]
  },
  "herschel_pacs_spire": {
    "displayWeightsRgb": [
      1,
      1,
      1
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "chromatic",
    "bandCameras": {
      "herschel.spire.psw": "herschel_spire_phot"
    },
    "label": "Herschel",
    "id": "herschel_pacs_spire",
    "camera": "herschel_pacs_phot",
    "bandIds": [
      "herschel.spire.psw",
      "herschel.pacs.red",
      "herschel.pacs.blue"
    ],
    "wavelengthsUm": [
      242.826953,
      153.931728,
      68.919665
    ],
    "defaultSpikeMode": "clean",
    "bandLabels": [
      "herschel.spire.psw",
      "herschel.pacs.red",
      "herschel.pacs.blue"
    ]
  },
  "ps1_yig": {
    "displayWeightsRgb": [
      1,
      1,
      1
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "PS1 cutout ordering",
    "label": "Pan-STARRS cutout",
    "camera": "ps1_gpc1",
    "bandIds": [
      "ps1.y",
      "ps1.i",
      "ps1.g"
    ],
    "id": "ps1_yig",
    "wavelengthsUm": [
      0.96136,
      0.750303,
      0.481016
    ],
    "defaultSpikeMode": "ground_moffat",
    "bandLabels": [
      "ps1.y",
      "ps1.i",
      "ps1.g"
    ]
  },
  "wise_press": {
    "displayWeightsRgb": [
      1,
      1,
      1
    ],
    "displayGain": 0.44,
    "displayPsfSigmaPx": 0.52,
    "luptonQ": 8,
    "description": "Red W4, green W3, cyan W2 and blue W1",
    "label": "WISE four bands",
    "camera": "wise",
    "bandIds": [
      "wise.w4",
      "wise.w3",
      "wise.w1"
    ],
    "channelMix": [
      [
        {
          "bandId": "wise.w4",
          "weight": 1
        }
      ],
      [
        {
          "bandId": "wise.w3",
          "weight": 1
        },
        {
          "bandId": "wise.w2",
          "weight": 0.5
        }
      ],
      [
        {
          "bandId": "wise.w1",
          "weight": 1
        },
        {
          "bandId": "wise.w2",
          "weight": 0.5
        }
      ]
    ],
    "id": "wise_press",
    "wavelengthsUm": [
      22.0883,
      11.5608,
      3.3526
    ],
    "defaultSpikeMode": "clean",
    "bandLabels": [
      "wise.w4",
      "wise.w3 + wise.w2",
      "wise.w1 + wise.w2"
    ]
  }
};
export const CAMERA = {
  "inclDeg": 45,
  "azDeg": 20,
  "paDeg": 0,
  "winding": 1,
  "zoom": 1,
  "width": 512,
  "height": 512,
  "baseScale256": 36,
  "persp": 0,
  "panGal": [
    0,
    0,
    0
  ],
  "mode": "orbit",
  "flyPos": [
    0,
    -5.2,
    4.2
  ],
  "flyQuat": [
    0,
    0,
    0,
    1
  ],
  "fovYDeg": 55,
  "flySpeed": 1.8,
  "nearClip": 0.015,
  "flyBankRad": 0,
  "freeZeroGFly": false,
  "autoPersp": true
} as const;
export const INITIAL_SCENARIO = "milky_way";
export const ELLIPTICAL_BASE: Partial<ProceduralGalaxyParams> = {
  "bulge": 0.94,
  "bulgeSize": 0.62,
  "bulgeFlat": 0.84,
  "sersicN": 4.0,
  "arms": 0,
  "armStrength": 0,
  "bar": 0,
  "ring": 0,
  "dust": 0,
  "nDustEmit": 0,
  "knots": 0,
  "halo": 0.16,
  "gcSwarm": 0.72,
};
export const MERGER_BASE: Partial<ProceduralGalaxyParams> = {
  "mergerActive": true,
  "mTime": 10.0,
  "mergerMassRatio": 0.85,
  "mPeri": 1.15,
  "mStage": 2.0,
  "mSpin1": 20,
  "mSpin2": 45,
  "mTilt": 22,
  "mEcc": 1.0,
  "mFriction": 0.35,
  "mType1": "spiral",
  "mType2": "spiral",
  "mArms1": 2,
  "mArms2": 2,
  "mBar1": 0,
  "mBar2": 0,
  "dust": 0.84,
  "knots": 0.9,
  "intrinsicLum1e6LsunR": 30000
};
export const OBS_BASE: Partial<ObsState> = {
  "enableLensing": false,
  "lensMode": "single",
  "lensLock": true,
  "artefactMode": "none",
  "ccdBleed": 0.0
};
export const OBS = {
  "surveyPreset": "hst_true_halpha",
  "exposureScale": 0.2,
  "enableDust": true,
  "presentMode": 1,
  "viewSurveyMode": "mode_a",
  "provenanceFilter": -1,
  "displayGainMult": 1,
  "shaderDebugMode": 0,
  "enableDeepField": true,
  "deepFieldDensity": 0.35,
  "enableLensing": false,
  "einsteinRadius": 1.5,
  "lensAxisRatioQ": 0.82,
  "lensCoreRadius": 0.004,
  "lensPaDeg": 18,
  "shearGamma": 0.03,
  "shearPhiDeg": 25,
  "enableLensedSource": true,
  "sourceOffsetX": 0.02,
  "sourceOffsetY": 0.015,
  "sourceScale": 0.14,
  "sourceRedshiftZ": 1.85,
  "lensMode": "single",
  "lensLock": true,
  "cirrusStrength": 0.14,
  "artefactMode": "none",
  "ccdBleed": 0,
  "volumetricScattering": 1,
  "godRayStrength": 0.85,
  "multiScatterBoost": 1,
  "tonemapMode": "lupton_asinh",
  "autoExposure": false,
  "meteringMode": "matrix",
  "adaptationTimeSec": 0.85,
  "preferHdrDisplay": false,
  "motionBlurStrength": 0,
  "enableSaturationBleed": false
} as const satisfies Partial<ObsState>;
export const DEBUG: DebugOverlayConfig = {
  "shaderDebugMode": 0,
  "showAxesAndDustBox": false,
  "showOctree": false,
  "octreeChannel": "dust",
  "showFlyReticle": true,
  "showCriticalCaustics": false
};
export const PARAMS = {
  "qualityTier": "desktop_96k",
  "enableDiffuseStellar": true,
  "enableFractalDust": true,
  "enableHiiNebulae": true,
  "enableStarClusters": true,
  "enableCameraStars": true,
  "bpPseudobulge": 0,
  "warpStrength": 0,
  "warpAngleDeg": 20,
  "lopsidedM1": 0,
  "quenchRadius": 0,
  "agnStrength": 0,
  "agnConeDeg": 30,
  "clumpVdi": 0,
  "tidalShells": 0,
  "streamStrength": 0,
  "mergerSep": 0,
  "mergerAngleDeg": 36,
  "mergerMassRatio": 0.75,
  "collisionalRing": 0,
  "polarRing": 0,
  "polarTiltDeg": 84,
  "ramPressure": 0,
  "ramAngleDeg": 32,
  "gcSwarm": 0,
  "winding": 1,
  "prolate": false,
  "boxyA4": 0,
  "isophoteTwistDeg": 0,
  "coreBreak": 0,
  "jetStrength": 0,
  "jetTiltDeg": 22,
  "shellTime": 72,
  "shellAxisDeg": 25,
  "outerTail": 0,
  "companions": 0,
  "mergerActive": false,
  "mStage": 1.2,
  "mPeri": 1,
  "mTilt": 22,
  "mTime": 10
} as const satisfies Partial<ProceduralGalaxyParams>;
export const STANDALONE = {
  "maxLevel": 4,
  "childPoolCapacity": 32768,
  "hashCapacity": 32768,
  "maxSpawnsPerFrame": 2048,
  "rSplitPx": 6,
  "rFadePx": 14,
  "etaSpread": 0.3,
  "brickSize": 64
} as const;
export const VALIDATOR = {
  "maxLevel": 2,
  "childPoolCapacity": 131072,
  "maxSpawnsPerFrame": 16384,
  "brickSize": 64
} as const;
export const TIERS = {
  "scrub": {
    "nStellarMacro": 3200,
    "nDustMacro": 1600,
    "baseResolvedStars": 6000,
    "octreeDynamicCap": 8000
  },
  "desktop_96k": {
    "nStellarMacro": 8400,
    "nDustMacro": 4600,
    "baseResolvedStars": 26000,
    "octreeDynamicCap": 76000
  },
  "laptop_32k": {
    "nStellarMacro": 4600,
    "nDustMacro": 2400,
    "baseResolvedStars": 11000,
    "octreeDynamicCap": 14000
  },
  "ultra_180k": {
    "nStellarMacro": 13500,
    "nDustMacro": 7200,
    "baseResolvedStars": 48000,
    "octreeDynamicCap": 96000
  }
} as const;
export const CONDITIONING = {
  "bulge": [
    0,
    1
  ],
  "bar": [
    0,
    1
  ],
  "arms": [
    0,
    8
  ],
  "pitchDeg": [
    5,
    52
  ],
  "thick": [
    0.04,
    0.35
  ],
  "dust": [
    0,
    1.6
  ],
  "intrinsicLum1e6LsunR": [
    0,
    100000000.0
  ]
} as const;
export const MERGER_GAS_JITTER_KEY = 1835364967;
export const MERGER_DT = 0.028;
export const MERGER_MAX_STEPS = 1200;
export const MERGER_FUTURE_TIME = 7.8;
export const MERGER_F0 = -2.18;
export const SAT_HALO_EXCESS = 4.0;
export const MINOR_RATIO = 0.34;
export const SHEET_NR = 26;
export const SHEET_NPHI = 72;
export const GAS_NR = 10;
export const GAS_NPHI = 40;
export const GAS_COLL_EVERY = 2;
export const HASH_GRID_N = 28;
export const HASH_GRID_SPAN = 9.0;
export const MERGER_DEFAULT_MTIME = 10.0;
export const MERGER_MAX_MTIME = 24.0;
export const MERGER_SFR_ENHANCEMENT_CAP = 3.5;
export const GAS_DEPLETION_TIME_MYR = 2000;
export const MAX_CACHE = 8;
export const SHOCK_RATE_SCALE = 8.0;
export const STREAM_OCTREE_BASE = 72;
export const MERGER_GRID_N = 32;
export const MERGER_GRID_BOUND = 4.6;
export const VOL_NR = 36;
export const VOL_NPHI = 72;
export const VOL_R_MAX = 4.6;
export const VOL_Z = [
  -0.7,
  -0.38,
  -0.18,
  -0.07,
  0.0,
  0.07,
  0.18,
  0.38,
  0.7
];
export const CLIPMAP_DEPTH = 15;
export const CLIPMAP_CELL = 0.8;
export const CLIPMAP_ON = 1.35;
export const CLIPMAP_RATIO = 1.94;
export const TURB_3D_RES = 128;
export const DEFAULT_MAX_TILE_PAIRS = 14680064;
export const TARGET_MAX_TILE_PAIRS = 33554432;
export const MAX_SINGLE_TILE_PRIMS = 1024;
export const MAX_BRIGHT_SPIKE_CANDIDATES = 512;
export const PSF_SPRITE_TILE_PX = 256;
export const PSF_SPRITE_ATLAS_W = 512;
export const PSF_SPRITE_ATLAS_H = 256;
export const PSF_INNER_HALF_SPAN_PX = 32.0;
export const PSF_OUTER_HALF_SPAN_PX = 192.0;
export const AUTO_EXPOSURE_HIST_BINS = 64;
export const AUTO_EXPOSURE_MIN_LOG2 = -14.0;
export const AUTO_EXPOSURE_MAX_LOG2 = 8.0;
export const BAND_LUT_HEADER_VEC4S = 11;
export const BAND_LUT_N_Z = 5;
export const BAND_LUT_N_AGE = 22;
export const BAND_LUT_N_STAR = 110;
export const BAND_LUT_N_QPAH = 5;
export const BAND_LUT_N_UMIN = 10;
export const BAND_LUT_N_DUST = 50;
export const BAND_LUT_TOTAL_VEC4S = 331;
export const LUT_AGE = 5;
export const LUT_QPAH = 27;
export const LUT_UMIN = 32;
export const LUT_FLUX = 42;
