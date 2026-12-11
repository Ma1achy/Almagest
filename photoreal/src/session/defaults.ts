// Default scene, instrument and debug state, shared by the app and the headless entry. Moved
// verbatim from main.ts in J1.

import { MERGER_DEFAULT_MTIME } from '../photometric/sim/merger-sim';
import { SURVEY_PRESETS } from '../photometric/spectra';
import type { DebugOverlayConfig, ObsState, ProceduralGalaxyParams } from '../photometric/types';

export function makeDefaultObs(): ObsState {
  const s = SURVEY_PRESETS.hst_true_halpha;
  return {
    surveyPreset: 'hst_true_halpha',
    bandIds: [...s.bandIds] as [string, string, string],
    bandWavelengthsUm: [...s.wavelengthsUm] as [number, number, number],
    bandLabels: [...s.bandLabels] as [string, string, string],
    distanceMpc: 100.0,
    redshiftZ: 0.023,
    displayPsfSigmaPx: s.displayPsfSigmaPx,
    exposureScale: 0.2,
    enableDust: true,
    presentMode: 1,
    viewSurveyMode: 'mode_a',
    provenanceFilter: -1,
    displayGainMult: 1.0,
    halphaNarrowbandWeight: s.halphaNarrowbandWeight,
    shaderDebugMode: 0,
    enableDeepField: true,
    deepFieldDensity: 0.35,
    enableMilkyWayStars: true,
    spikeMode: s.defaultSpikeMode ?? 'hst_4vane',
    spikeStrength: 0.9,
    enableLensing: false,
    einsteinRadius: 1.5,
    lensAxisRatioQ: 0.82,
    lensCoreRadius: 0.004,
    lensPaDeg: 18,
    shearGamma: 0.03,
    shearPhiDeg: 25,
    enableLensedSource: true,
    sourceOffsetX: 0.02,
    sourceOffsetY: 0.015,
    sourceScale: 0.14,
    sourceRedshiftZ: 1.85,
    lensMode: 'single',
    lensLock: true,
    cirrusStrength: 0.14,
    artefactMode: 'none',
    starRings: 0.0,
    ccdBleed: 0.0,
    luptonQ: s.luptonQ ?? 6.2,
    volumetricScattering: 1.0,
    godRayStrength: 0.85,
    dustAlbedo: 0.65,
    hgAnisotropyG: 0.65,
    multiScatterBoost: 1.0,
    tonemapMode: 'lupton_asinh',
    autoExposure: false,
    meteringMode: 'centre_weighted',
    adaptationTimeSec: 0.85,
    preferHdrDisplay: false,
    motionBlurStrength: 0.0,
    enableDetectorNoise: false,
    enableSaturationBleed: false,
  };
}

export function makeDefaultDebugConfig(): DebugOverlayConfig {
  return {
    shaderDebugMode: 0,
    showAxesAndDustBox: false,
    showDepthSlabPlanes: false,
    showMortonBricks: false,
    showHierarchyTree: false,
    showSplatEllipses: false,
    ellipseColorBy: 'component',
    maxEllipses: 450,
    ellipseSigma: 1.5,
    showFlyReticle: true,
    showCriticalCaustics: false,
  };
}

export function ensureParamDefaults(p: ProceduralGalaxyParams): ProceduralGalaxyParams {
  p.qualityTier ??= 'desktop_96k';
  p.enableDiffuseStellar ??= true;
  p.enableFractalDust ??= true;
  p.enableHiiNebulae ??= true;
  p.enableStarClusters ??= true;
  p.enableCameraStars ??= true;
  p.bpPseudobulge ??= 0;
  p.warpStrength ??= 0;
  p.warpAngleDeg ??= 20;
  p.lopsidedM1 ??= 0;
  p.quenchRadius ??= 0;
  p.agnStrength ??= 0;
  p.agnConeDeg ??= 30;
  p.clumpVdi ??= 0;
  p.tidalShells ??= 0;
  p.streamStrength ??= 0;
  p.mergerSep ??= 0;
  p.mergerAngleDeg ??= 36;
  p.mergerMassRatio ??= 0.75;
  p.collisionalRing ??= 0;
  p.polarRing ??= 0;
  p.polarTiltDeg ??= 84;
  p.ramPressure ??= 0;
  p.ramAngleDeg ??= 32;
  p.gcSwarm ??= 0;
  p.winding ??= 1;
  p.prolate ??= false;
  p.boxyA4 ??= 0;
  p.isophoteTwistDeg ??= 0;
  p.coreBreak ??= 0;
  p.jetStrength ??= 0;
  p.jetTiltDeg ??= 22;
  p.shellTime ??= 72;
  p.shellAxisDeg ??= 25;
  p.outerTail ??= 0;
  p.companions ??= 0;
  p.ovStar ??= 0;
  p.mergerActive ??= false;
  p.mStage ??= 1.2;
  p.mPeri ??= 1.0;
  p.mTilt ??= 22;
  p.mTime ??= MERGER_DEFAULT_MTIME;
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
