import { luminosityDistanceMpc } from '../photometric/scene/cosmology';
// Shared app and headless defaults. Preserve the key order used by session serialisation.

import { USE_GALAXY_POTENTIAL } from '../photometric/physics/galaxy-model';
import { DEBUG, OBS, PARAMS } from '../photometric/generated/config';
import defaults from '../photometric/procedural_defaults.json';
import { SURVEY_PRESETS } from '../photometric/spectra';
import type { DebugOverlayConfig, ObsState, ProceduralGalaxyParams } from '../photometric/types';

export function makeDefaultObs(): ObsState {
  const s = SURVEY_PRESETS[OBS.surveyPreset];
  return {
    surveyPreset: OBS.surveyPreset,
    bandIds: [...s.bandIds] as [string, string, string],
    bandWavelengthsUm: [...s.wavelengthsUm] as [number, number, number],
    bandLabels: [...s.bandLabels] as [string, string, string],
    distanceMpc: luminosityDistanceMpc(defaults.default_redshift_z),
    redshiftZ: defaults.default_redshift_z,
    displayPsfSigmaPx: s.displayPsfSigmaPx,
    exposureScale: OBS.exposureScale,
    enableDust: OBS.enableDust,
    presentMode: OBS.presentMode,
    viewSurveyMode: OBS.viewSurveyMode,
    provenanceFilter: OBS.provenanceFilter,
    displayGainMult: OBS.displayGainMult,
    halphaNarrowbandWeight: s.halphaNarrowbandWeight,
    shaderDebugMode: OBS.shaderDebugMode,
    enableDeepField: OBS.enableDeepField,
    deepFieldDensity: OBS.deepFieldDensity,
    spikeMode: s.defaultSpikeMode ?? 'hst_4vane',
    spikeStrength: OBS.spikeStrength,
    enableLensing: OBS.enableLensing,
    einsteinRadius: OBS.einsteinRadius,
    lensAxisRatioQ: OBS.lensAxisRatioQ,
    lensCoreRadius: OBS.lensCoreRadius,
    lensPaDeg: OBS.lensPaDeg,
    shearGamma: OBS.shearGamma,
    shearPhiDeg: OBS.shearPhiDeg,
    enableLensedSource: OBS.enableLensedSource,
    sourceOffsetX: OBS.sourceOffsetX,
    sourceOffsetY: OBS.sourceOffsetY,
    sourceScale: OBS.sourceScale,
    sourceRedshiftZ: OBS.sourceRedshiftZ,
    lensMode: OBS.lensMode,
    lensLock: OBS.lensLock,
    cirrusStrength: OBS.cirrusStrength,
    artefactMode: OBS.artefactMode,
    starRings: OBS.starRings,
    ccdBleed: OBS.ccdBleed,
    luptonQ: s.luptonQ ?? 6.2,
    volumetricScattering: OBS.volumetricScattering,
    godRayStrength: OBS.godRayStrength,
    dustAlbedo: OBS.dustAlbedo,
    hgAnisotropyG: OBS.hgAnisotropyG,
    multiScatterBoost: OBS.multiScatterBoost,
    // Resolve the instrument's display part after survey and camera patches.
    displayGamut: 'srgb',
    autoExposure: OBS.autoExposure,
    meteringMode: OBS.meteringMode,
    adaptationTimeSec: OBS.adaptationTimeSec,
    preferHdrDisplay: OBS.preferHdrDisplay,
    motionBlurStrength: OBS.motionBlurStrength,
    freezeDetectorNoise: false,
    observerLocation: 'auto',
    enableDetectorNoise: OBS.enableDetectorNoise,
    enableSaturationBleed: OBS.enableSaturationBleed,
  };
}

export function makeDefaultDebugConfig(): DebugOverlayConfig {
  return { ...DEBUG };
}

export function ensureParamDefaults(p: ProceduralGalaxyParams): ProceduralGalaxyParams {
  // An absolute-angle build must not stamp its saved links with a zero offset.
  if (USE_GALAXY_POTENTIAL) p.pitchOffsetDeg ??= 0;
  p.qualityTier ??= PARAMS.qualityTier;
  p.enableDiffuseStellar ??= PARAMS.enableDiffuseStellar;
  p.enableFractalDust ??= PARAMS.enableFractalDust;
  p.enableHiiNebulae ??= PARAMS.enableHiiNebulae;
  p.enableStarClusters ??= PARAMS.enableStarClusters;
  p.enableCameraStars ??= PARAMS.enableCameraStars;
  p.bpPseudobulge ??= PARAMS.bpPseudobulge;
  p.warpStrength ??= PARAMS.warpStrength;
  p.warpAngleDeg ??= PARAMS.warpAngleDeg;
  p.lopsidedM1 ??= PARAMS.lopsidedM1;
  p.quenchRadius ??= PARAMS.quenchRadius;
  p.agnStrength ??= PARAMS.agnStrength;
  p.agnConeDeg ??= PARAMS.agnConeDeg;
  p.clumpVdi ??= PARAMS.clumpVdi;
  p.tidalShells ??= PARAMS.tidalShells;
  p.streamStrength ??= PARAMS.streamStrength;
  p.mergerSep ??= PARAMS.mergerSep;
  p.mergerAngleDeg ??= PARAMS.mergerAngleDeg;
  p.mergerMassRatio ??= PARAMS.mergerMassRatio;
  p.collisionalRing ??= PARAMS.collisionalRing;
  p.polarRing ??= PARAMS.polarRing;
  p.polarTiltDeg ??= PARAMS.polarTiltDeg;
  p.ramPressure ??= PARAMS.ramPressure;
  p.ramAngleDeg ??= PARAMS.ramAngleDeg;
  p.gcSwarm ??= PARAMS.gcSwarm;
  p.winding ??= PARAMS.winding;
  p.prolate ??= PARAMS.prolate;
  p.boxyA4 ??= PARAMS.boxyA4;
  p.isophoteTwistDeg ??= PARAMS.isophoteTwistDeg;
  p.coreBreak ??= PARAMS.coreBreak;
  p.jetStrength ??= PARAMS.jetStrength;
  p.jetTiltDeg ??= PARAMS.jetTiltDeg;
  p.shellTime ??= PARAMS.shellTime;
  p.shellAxisDeg ??= PARAMS.shellAxisDeg;
  p.outerTail ??= PARAMS.outerTail;
  p.companions ??= PARAMS.companions;
  p.mergerActive ??= PARAMS.mergerActive;
  p.mStage ??= PARAMS.mStage;
  p.mPeri ??= PARAMS.mPeri;
  p.mTilt ??= PARAMS.mTilt;
  p.mTime ??= PARAMS.mTime;
  return p;
}

export function continuousWavelengthTriplet(centerUm: number): [number, number, number] {
  return [
    Math.min(centerUm * 1.22, 600),
    centerUm,
    Math.max(centerUm / 1.22, 0.11),
  ];
}

export function regimeLabelForWavelength(um: number): string {
  if (um < 0.32) return 'Ultraviolet (Young OB)';
  if (um < 0.95) return 'Optical (Stars + Hα + Dust Lanes)';
  if (um < 4.5) return 'Near-IR (Old Stellar Mass)';
  if (um < 30.0) return 'Mid-IR (DL07 PAH + Warm Dust)';
  return 'Far-IR / Sub-mm (Cold Dust)';
}
