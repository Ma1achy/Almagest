import type { GalaxyScenarioSpec } from './index';
import type { ProceduralGalaxyParams } from '../types';
import type { ObsState } from '../obs';
import type { CorePresetId } from './galaxies';

type ScenarioRecipe = Omit<GalaxyScenarioSpec, 'params'> & {
  base: 'galaxy' | 'elliptical' | 'merger'; preset?: CorePresetId;
  params: Partial<ProceduralGalaxyParams>;
};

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
      "sourceRedshiftZ": 2.25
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
      "ccdBleed": 0.72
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
      "ccdBleed": 0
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
      "artefactMode": "trail"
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
      "artefactMode": "ghost"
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
      "artefactMode": "cosmic"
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
    "obsPatch": {},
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
    "obsPatch": {},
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
    "obsPatch": {},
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
