import { eastNorthAt } from '../compass';
import { clamp, noise, sat, smooth } from '../../terrain/noise';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { LiquidRecord } from '../liquids';
import type { InlandWaterHit } from './level';
import type { TideReading } from './tides';

export interface CurrentEnvironment {
  readonly seed: number;
  readonly radiusM: number;
  readonly gravityMS2: number;
  readonly dayS: number;
  readonly airDensityKgM3: number;
  readonly liquid: LiquidRecord;
  readonly liquidDensityKgM3: number;
  readonly totalDepthM: number;
  readonly queryDepthM: number;
  readonly windEastMS: number;
  readonly windNorthMS: number;
  readonly warmthK: number;
  readonly warmthGradEastPerM: number;
  readonly warmthGradNorthPerM: number;
  readonly saltGKg: number;
  readonly saltGradEastPerM: number;
  readonly saltGradNorthPerM: number;
  readonly climateGyreWarmingK: number;
  readonly bedGradEast: number;
  readonly bedGradNorth: number;
  readonly straitConstriction: number;
  readonly straitAxisEast: number;
  readonly straitAxisNorth: number;
  readonly iceCoverShare: number;
  readonly tide: TideReading;
  readonly inland: InlandWaterHit;
}

export interface CurrentReading {
  readonly eastMS: number;
  readonly northMS: number;
  readonly upMS: number;
  readonly speedMS: number;
  readonly vectorBodyMS: Vector3;
  readonly surfaceEastMS: number;
  readonly surfaceNorthMS: number;
  readonly ekmanDepthM: number;
  readonly straitBoost: number;
  readonly frontShare: number;
  readonly parts: CurrentParts;
}

export type CurrentPart = 'wind' | 'rounds' | 'deep' | 'tide' | 'whirls';
export type CurrentParts = Readonly<Record<CurrentPart, readonly [eastMS: number, northMS: number]>>;
export const NO_PARTS: CurrentParts = { wind: [0, 0], rounds: [0, 0], deep: [0, 0], tide: [0, 0], whirls: [0, 0] };

const EDDY_MS = 0.09, EDDY_FROM_M = 60, EDDY_FULL_M = 2500;

export function measureStrait(
  dir: Vector3,
  radiusM: number,
  stillLevelM: number,
  bedAt: (d: Vector3) => number,
): { constriction: number; axisEast: number; axisNorth: number } {
  const [east, north] = eastNorthAt(dir);
  const probeDistancesM = [18000, 48000, 110000];
  let bestConstriction = 1;
  let bestAngle = 0;

  for (let a = 0; a < 4; a++) {
    const theta = a * Math.PI / 4;
    const nx = Math.cos(theta), ny = Math.sin(theta);
    let narrowScore = 0;
    for (const distM of probeDistancesM) {
      const ang = distM / Math.max(radiusM, 1e4);
      const c = Math.cos(ang), s = Math.sin(ang);
      const plus: Vector3 = [
        dir[0] * c + (east[0] * nx + north[0] * ny) * s,
        dir[1] * c + (east[1] * nx + north[1] * ny) * s,
        dir[2] * c + (east[2] * nx + north[2] * ny) * s,
      ];
      const minus: Vector3 = [
        dir[0] * c - (east[0] * nx + north[0] * ny) * s,
        dir[1] * c - (east[1] * nx + north[1] * ny) * s,
        dir[2] * c - (east[2] * nx + north[2] * ny) * s,
      ];
      const landPlus = smooth(-15, 25, bedAt(plus) - stillLevelM);
      const landMinus = smooth(-15, 25, bedAt(minus) - stillLevelM);
      const weight = distM === 18000 ? 1.5 : distM === 48000 ? 1.0 : 0.55;
      narrowScore += weight * landPlus * landMinus;
    }
    const constriction = 1 + 2.4 * sat(narrowScore / 1.8);
    if (constriction > bestConstriction) {
      bestConstriction = constriction;
      bestAngle = theta + Math.PI / 2;
    }
  }
  return {
    constriction: bestConstriction,
    axisEast: Math.cos(bestAngle),
    axisNorth: Math.sin(bestAngle),
  };
}

// source: water rises where the wind draws the surface from a coast and from the equator, and sinks where it is cold and dense at the poles
export function upwellingAt(sinLat: number, gyreWarmingK: number, windEastMS: number, warmthK: number) {
  return {
    coastMS: clamp(-gyreWarmingK / 5, -1, 1) * 1.8e-4,
    equatorMS: Math.exp(-((sinLat / 0.12) ** 2)) * clamp(-windEastMS / 8, -0.5, 1) * 1.2e-4,
    poleMS: -smooth(0.75, 0.95, Math.abs(sinLat)) * smooth(276, 270, warmthK) * 2.2e-4,
  };
}

// source: Ekman 1905 spiral, Stommel 1948 western boundary intensification, thermal wind shear g/(rho f) (k x grad rho), and Manning open-channel profile
export function currentAt(dir: Vector3, env: CurrentEnvironment): CurrentReading {
  const [east, north] = eastNorthAt(dir);
  const poleTaper = smooth(0, 0.04, Math.hypot(dir[0], dir[1]));
  if (env.totalDepthM <= 1e-4) {
    return {
      eastMS: 0,
      northMS: 0,
      upMS: 0,
      speedMS: 0,
      vectorBodyMS: [0, 0, 0],
      surfaceEastMS: 0,
      surfaceNorthMS: 0,
      ekmanDepthM: 0,
      straitBoost: 1,
      frontShare: 0,
      parts: NO_PARTS,
    };
  }

  const z = clamp(env.queryDepthM, 0, env.totalDepthM);
  const depthFrac = z / Math.max(env.totalDepthM, 0.05);
  const shallowTaper = smooth(0, 1.4, env.totalDepthM);

  if (env.inland.kind === 'river') {
    // source: turbulent open-channel 1/7 power-law vertical velocity profile
    const bankTaper = smooth(0, 0.35, env.totalDepthM);
    const verticalProfile = Math.max(0.15, (1 - 0.85 * depthFrac) ** (1 / 7)) * (1 - 0.5 * env.iceCoverShare) * bankTaper;
    const surfE = env.inland.flowEastMS * poleTaper * bankTaper;
    const surfN = env.inland.flowNorthMS * poleTaper * bankTaper;
    const eastMS = surfE * verticalProfile;
    const northMS = surfN * verticalProfile;
    const speedMS = Math.hypot(eastMS, northMS);
    const vec: Vector3 = [
      east[0] * eastMS + north[0] * northMS,
      east[1] * eastMS + north[1] * northMS,
      east[2] * eastMS + north[2] * northMS,
    ];
    return {
      eastMS,
      northMS,
      upMS: 0,
      speedMS,
      vectorBodyMS: vec,
      surfaceEastMS: surfE,
      surfaceNorthMS: surfN,
      ekmanDepthM: env.totalDepthM,
      straitBoost: 1,
      frontShare: 0,
      parts: NO_PARTS,
    };
  }

  if (env.inland.kind === 'pool') {
    return {
      eastMS: 0,
      northMS: 0,
      upMS: 0,
      speedMS: 0,
      vectorBodyMS: [0, 0, 0],
      surfaceEastMS: 0,
      surfaceNorthMS: 0,
      ekmanDepthM: 0,
      straitBoost: 1,
      frontShare: 0,
      parts: NO_PARTS,
    };
  }

  const spinOmega = env.dayS > 0 && Number.isFinite(env.dayS) ? 2 * Math.PI / env.dayS : 0;
  const coriolisF = 2 * spinOmega * dir[2];
  const absF = Math.abs(coriolisF);
  const fEff = Math.max(absF, 1.4e-5);
  const turnSign = Math.sign(coriolisF) * smooth(0, 2.5e-5, absF);

  const viscosityScale = Math.sqrt(Math.max(1, env.liquid.kinematicViscosityM2S / 1.05e-6));
  const eddyViscosityM2S = 0.045 * viscosityScale + 1.2e-3 * Math.hypot(env.windEastMS, env.windNorthMS) ** 2;
  const ekmanDepthM = clamp(Math.sqrt(2 * eddyViscosityM2S / fEff), 6, 110);

  const windSpeed = Math.hypot(env.windEastMS, env.windNorthMS);
  const iceDragShield = 1 - 0.82 * env.iceCoverShare;
  const dragCoeff = (1.1e-3 + 4e-5 * Math.min(windSpeed, 30)) * iceDragShield;
  const tauEast = env.airDensityKgM3 * dragCoeff * windSpeed * env.windEastMS;
  const tauNorth = env.airDensityKgM3 * dragCoeff * windSpeed * env.windNorthMS;
  const ekmanDenom = Math.max(env.liquidDensityKgM3 * Math.sqrt(eddyViscosityM2S * fEff), 0.25);

  const ekmanAtDepth = (depthM: number): [number, number] => {
    const xi = depthM / ekmanDepthM;
    const decay = Math.exp(-xi);
    const angle = -(Math.PI / 4 + xi) * turnSign;
    const ca = Math.cos(angle), sa = Math.sin(angle);
    const rawE = tauEast / ekmanDenom, rawN = tauNorth / ekmanDenom;
    return [decay * (rawE * ca - rawN * sa), decay * (rawE * sa + rawN * ca)];
  };

  // source: geostrophic thermal wind from horizontal density gradient rho_0 (-alpha grad T + beta grad S) + Stommel gyre reading from globe.flows
  const densityGradEast = env.liquidDensityKgM3 * (
    -env.liquid.thermalExpansionPerK * env.warmthGradEastPerM
    + env.liquid.halineContractionPerGKg * env.saltGradEastPerM
  );
  const densityGradNorth = env.liquidDensityKgM3 * (
    -env.liquid.thermalExpansionPerK * env.warmthGradNorthPerM
    + env.liquid.halineContractionPerGKg * env.saltGradNorthPerM
  );

  const pycnoclineScaleM = Math.min(550, 0.55 * env.totalDepthM);
  const thermalShearFactor = env.gravityMS2 / (env.liquidDensityKgM3 * fEff) * turnSign;
  const baroclinicAtDepth = (depthM: number): [number, number] => {
    const heightAboveZeroRef = pycnoclineScaleM * Math.exp(-depthM / Math.max(pycnoclineScaleM, 20));
    const uGeo = clamp(-thermalShearFactor * densityGradNorth * heightAboveZeroRef, -1.6, 1.6);
    const vGeo = clamp(thermalShearFactor * densityGradEast * heightAboveZeroRef, -1.6, 1.6);
    const gyrePoleward = clamp(0.11 * env.climateGyreWarmingK, -1.2, 1.2) * Math.sign(dir[2] || 1) * smooth(0.03, 0.18, Math.abs(dir[2]));
    const gyreDecay = Math.exp(-depthM / 480);
    return [uGeo, vGeo + gyrePoleward * gyreDecay];
  };

  // source: deep abyssal thermohaline return flow below 700 m (cold salty polar water sinking and creeping equatorward along deep basins)
  const thermohalineAtDepth = (depthM: number): [number, number] => {
    if (env.totalDepthM < 800 || depthM < 450 || spinOmega <= 0) return [0, 0];
    const deepWeight = smooth(450, 1200, depthM) * smooth(800, 2200, env.totalDepthM);
    const equatorward = -0.065 * Math.sign(dir[2]) * smooth(0.08, 0.45, Math.abs(dir[2])) * smooth(0.96, 0.75, Math.abs(dir[2]));
    const contourSteerE = -0.04 * env.bedGradNorth * turnSign;
    const contourSteerN = 0.04 * env.bedGradEast * turnSign;
    return [deepWeight * clamp(contourSteerE, -0.15, 0.15), deepWeight * (equatorward + clamp(contourSteerN, -0.15, 0.15))];
  };

  // source: barotropic tidal velocity from tractive acceleration balanced by friction & inertia over shelf depth
  const tidalResponseS = clamp(Math.min(env.dayS * 0.08 || 3600, 5400) * Math.sqrt(120 / Math.max(env.totalDepthM, 12)), 400, 12000);
  const tideE = clamp(env.tide.horizontalEastMS2 * tidalResponseS, -1.8, 1.8);
  const tideN = clamp(env.tide.horizontalNorthMS2 * tidalResponseS, -1.8, 1.8);

  // source: mesoscale eddy swirl (src/makers/sea/core/src/flow.rs at 0736bba73) at the 60 km Rossby deformation scale, as the curl of one stream function, so that what runs into a piece of sea runs out of it.
  const eddyFreq = clamp(env.radiusM / 75000, 8, 240);
  const stepRad = 0.02 / eddyFreq;
  const stream = (d: Vector3, way: Vector3, by: number) => noise((d[0] + way[0] * by) * eddyFreq, (d[1] + way[1] * by) * eddyFreq, (d[2] + way[2] * by) * eddyFreq, env.seed + 760);
  const slopeAlong = (way: Vector3) => (stream(dir, way, stepRad) - stream(dir, way, -stepRad)) / (2 * stepRad * eddyFreq);
  const deepShare = clamp((env.totalDepthM - EDDY_FROM_M) / (EDDY_FULL_M - EDDY_FROM_M), 0, 1);
  const strengthMS = EDDY_MS * smooth(EDDY_FROM_M, EDDY_FULL_M, env.totalDepthM);
  const strengthPerDepth = EDDY_MS * 6 * deepShare * (1 - deepShare) / (EDDY_FULL_M - EDDY_FROM_M);
  const here = stream(dir, east, 0);
  const strengthAlong = (bedSlope: number) => -strengthPerDepth * bedSlope * env.radiusM / eddyFreq;
  const whirlsAt = (depthM: number): [number, number] => {
    const decay = Math.exp(-depthM / 650) / (1 + 8 * Math.max(0, env.liquid.kinematicViscosityM2S - 1e-4));
    return [
      -decay * (strengthMS * slopeAlong(north) + here * strengthAlong(env.bedGradNorth)),
      decay * (strengthMS * slopeAlong(east) + here * strengthAlong(env.bedGradEast)),
    ];
  };

  const composeAt = (depthM: number): [number, number] => {
    const [ekE, ekN] = ekmanAtDepth(depthM);
    const [bcE, bcN] = baroclinicAtDepth(depthM);
    const [thE, thN] = thermohalineAtDepth(depthM);
    const dFrac = depthM / Math.max(env.totalDepthM, 0.05);
    const benthicDrag = 1 - 0.65 * smooth(0.82, 1.0, dFrac);
    let u = (ekE + bcE + thE + tideE) * benthicDrag;
    let v = (ekN + bcN + thN + tideN) * benthicDrag;

    const gradMag = Math.hypot(env.bedGradEast, env.bedGradNorth);
    if (gradMag > 1e-4 && env.totalDepthM < 350) {
      const nx = env.bedGradEast / gradMag, ny = env.bedGradNorth / gradMag;
      const intoWall = u * nx + v * ny;
      if (intoWall > 0) {
        const block = smooth(350, 15, env.totalDepthM) * sat(gradMag / 0.015);
        u -= block * intoWall * nx;
        v -= block * intoWall * ny;
      }
    }

    if (env.straitConstriction > 1.02) {
      const along = u * env.straitAxisEast + v * env.straitAxisNorth;
      const across = -u * env.straitAxisNorth + v * env.straitAxisEast;
      const exchange = env.totalDepthM > 35
        ? 0.14 * (env.straitConstriction - 1) * (0.5 - dFrac) * Math.sign(env.saltGradEastPerM * env.straitAxisEast + env.saltGradNorthPerM * env.straitAxisNorth || 1)
        : 0;
      const boostedAlong = along * env.straitConstriction + exchange;
      const dampedAcross = across / env.straitConstriction;
      u = boostedAlong * env.straitAxisEast - dampedAcross * env.straitAxisNorth;
      v = boostedAlong * env.straitAxisNorth + dampedAcross * env.straitAxisEast;
    }

    const viscDamp = 1 / (1 + 8 * Math.max(0, env.liquid.kinematicViscosityM2S - 1e-4));
    const [whirlE, whirlN] = whirlsAt(depthM);
    return [u * shallowTaper * poleTaper * viscDamp + whirlE, v * shallowTaper * poleTaper * viscDamp + whirlN];
  };

  const [eastMS, northMS] = composeAt(z);
  const [surfaceEastMS, surfaceNorthMS] = z === 0 ? [eastMS, northMS] : composeAt(0);

  const verticalProfile = Math.sin(Math.PI * clamp(depthFrac, 0, 1));
  const { coastMS, equatorMS, poleMS } = upwellingAt(dir[2], env.climateGyreWarmingK, env.windEastMS, env.warmthK);
  const topoLift = -(eastMS * env.bedGradEast + northMS * env.bedGradNorth) * (1 - depthFrac) * 0.25;
  const upMS = (coastMS + equatorMS + poleMS) * verticalProfile + topoLift * smooth(0.4, 0.95, depthFrac);

  const tempFront = Math.hypot(env.warmthGradEastPerM, env.warmthGradNorthPerM) * 1.2e5;
  const saltFront = Math.hypot(env.saltGradEastPerM, env.saltGradNorthPerM) * 2.5e5;
  const straitMix = 0.35 * sat((env.straitConstriction - 1) / 1.8);
  const frontShare = sat(0.45 * tempFront + 0.45 * saltFront + straitMix);

  const speedMS = Math.hypot(eastMS, northMS, upMS);
  const vectorBodyMS: Vector3 = [
    east[0] * eastMS + north[0] * northMS + dir[0] * upMS,
    east[1] * eastMS + north[1] * northMS + dir[1] * upMS,
    east[2] * eastMS + north[2] * northMS + dir[2] * upMS,
  ];

  return {
    eastMS,
    northMS,
    upMS,
    speedMS,
    vectorBodyMS,
    surfaceEastMS,
    surfaceNorthMS,
    ekmanDepthM,
    straitBoost: env.straitConstriction,
    frontShare,
    parts: { wind: ekmanAtDepth(z), rounds: baroclinicAtDepth(z), deep: thermohalineAtDepth(z), tide: [tideE, tideN], whirls: whirlsAt(z) },
  };
}
