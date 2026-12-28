import { clamp, sat, smooth } from '../../terrain-processes/noise';
import type { LiquidRecord } from '../liquids';

export const VISIBLE_BAND_COUNT = 31;

// source: Pope and Fry 1997 pure water absorption (1/m), 400 to 700 nm every 10 nm, src/makers/land/sea/rust/water/src/lib.rs AW
const PURE_WATER_TAKES_PER_M: readonly number[] = [
  0.0066, 0.0047, 0.0045, 0.0050, 0.0064, 0.0092, 0.0098, 0.0106, 0.0127, 0.0150,
  0.0204, 0.0325, 0.0409, 0.0434, 0.0474, 0.0565, 0.0619, 0.0695, 0.0896, 0.1351,
  0.2224, 0.2644, 0.2755, 0.2916, 0.3108, 0.3400, 0.4100, 0.4390, 0.4650, 0.5160,
  0.6240,
];

// source: Morel / Bricaud normalized phytoplankton pigment absorption shape (1 at 440 nm), src/makers/land/sea/rust/water/src/lib.rs AP
const PIGMENT_SHAPE: readonly number[] = [
  0.687, 0.828, 0.913, 0.973, 1.000, 0.944, 0.917, 0.870, 0.798, 0.750,
  0.668, 0.618, 0.528, 0.474, 0.416, 0.357, 0.294, 0.276, 0.291, 0.282,
  0.236, 0.252, 0.276, 0.317, 0.334, 0.356, 0.441, 0.595, 0.502, 0.329,
  0.215,
];

export interface DissolvedMatter {
  readonly chlorophyllMgM3: number;
  readonly cdomPerM: number;
  readonly siltGM3: number;
  readonly chalkPerM: number;
  readonly anoxicPurpleShare?: number;
}

export interface DepthOpticsReading {
  readonly bandWavelengthsNm: readonly number[];
  readonly bandIrradianceWm2: Float32Array;
  readonly blueGreenRedWm2: readonly [blueWm2: number, greenWm2: number, redWm2: number];
  readonly totalVisibleWm2: number;
  readonly surfaceShare: number;
  readonly bestWavelengthNm: number;
  readonly minAttenuationPerM: number;
  readonly clearnessM: number;
  readonly deepReflectanceRgb: readonly [r: number, g: number, b: number];
  readonly thermalLuminanceCdM2: number;
}

const BAND_WAVELENGTHS_NM: readonly number[] = Array.from({ length: VISIBLE_BAND_COUNT }, (_, i) => 400 + 10 * i);

export function bandWavelengthNm(index: number): number {
  return 400 + 10 * index;
}

// source: Fresnel unpolarized reflectance at dielectric interface, src/makers/land/sea/rust/water/src/lib.rs mirror
export function fresnelMirrorShare(cosIncident: number, relativeIndex: number): number {
  const c = clamp(cosIncident, 0, 1);
  const g2 = relativeIndex * relativeIndex - 1 + c * c;
  if (g2 <= 0) return 1;
  const g = Math.sqrt(g2);
  const a = (g - c) / (g + c);
  const b = (c * (g + c) - 1) / (c * (g - c) + 1);
  return 0.5 * a * a * (1 + b * b);
}

// source: Planck blackbody luminance fit over photopic response, src/makers/land/sea/rust/water/src/lib.rs body_light
export function blackbodyLuminanceCdM2(warmthK: number): number {
  if (warmthK < 650) return 0;
  let sum = 0;
  for (let i = 0; i < VISIBLE_BAND_COUNT; i++) {
    const nm = 400 + 10 * i;
    const m = nm * 1e-9;
    const photopic = Math.exp(-0.5 * Math.pow((nm - 556) / 42, 2));
    const denom = Math.exp(0.01438777 / (m * warmthK)) - 1;
    if (denom > 0 && Number.isFinite(denom)) {
      sum += (1.191043e-16 / Math.pow(m, 5) / denom) * photopic * 1e-8;
    }
  }
  return 683 * sum;
}

// source: open-sea and coastal bio-optical constituents, src/makers/land/planet-sites/living/water.ts waterOf & byShore
export function openWaterMatter(
  liquid: LiquidRecord,
  warmthK: number,
  oxygenGasShare: number,
  hazeDepth: number,
  hazeKind: string | undefined,
  totalDepthM: number,
  riverInfluenceShare: number,
): DissolvedMatter {
  if (liquid.kind === 'lava') {
    return { chlorophyllMgM3: 0, cdomPerM: 0, siltGM3: 0, chalkPerM: 0 };
  }
  if (liquid.kind === 'methane') {
    return {
      chlorophyllMgM3: 0,
      cdomPerM: 0.04 + 0.05 * sat(hazeDepth / 3),
      siltGM3: 0.2 * riverInfluenceShare,
      chalkPerM: 0,
    };
  }
  const celsius = warmthK - 273.15;
  const thermalWindow = smooth(-4, 6, celsius) * smooth(45, 30, celsius);
  const aerobicAlive = thermalWindow * smooth(0.002, 0.1, oxygenGasShare);
  const anoxicPurple = oxygenGasShare <= 0.002 ? 0.35 * thermalWindow : 0;
  const coolUpwelling = 1 + 1.5 * smooth(18, 6, celsius);
  const dustSilt = hazeKind === 'dust' ? 0.02 * hazeDepth : 0;

  const baseChl = 0.12 * aerobicAlive * coolUpwelling + 0.01;
  const baseCdom = 0.003 * aerobicAlive * coolUpwelling;
  const nearShore = Math.exp(-Math.max(totalDepthM, 0) / 25);
  const hasBiology = baseChl > 0.02 || anoxicPurple > 0.05 ? 1 : 0;

  return {
    chlorophyllMgM3: baseChl * (1 + 5 * nearShore * hasBiology) + 1.2 * riverInfluenceShare * hasBiology,
    cdomPerM: baseCdom + (0.03 * nearShore + 0.4 * riverInfluenceShare) * hasBiology,
    siltGM3: dustSilt + 0.15 * nearShore * nearShore + 5 * riverInfluenceShare,
    chalkPerM: liquid.kind === 'brine' ? 0.04 : 0,
    anoxicPurpleShare: anoxicPurple,
  };
}

export function bandOpticsPerM(
  liquid: LiquidRecord,
  matter: DissolvedMatter,
  bandIndex: number,
): { absorptionPerM: number; scatteringPerM: number; backscatteringPerM: number; beamAttenuationPerM: number } {
  const nm = 400 + 10 * bandIndex;
  let a = 0;
  let bMol = 0;

  switch (liquid.opticalBase) {
    case 'water':
      a = PURE_WATER_TAKES_PER_M[bandIndex]!;
      bMol = 1.93e-3 * Math.pow(550 / nm, 4.32);
      break;
    case 'hydrocarbon':
      a = 0.004 + 0.35 * liquid.hydrocarbonHazePerM * Math.exp(-0.012 * (nm - 440));
      bMol = 2.5e-3 * Math.pow(550 / nm, 4.0);
      break;
    case 'opaque':
      return { absorptionPerM: 400, scatteringPerM: 0, backscatteringPerM: 0, beamAttenuationPerM: 400 };
  }

  if (matter.chlorophyllMgM3 > 0) {
    a += 0.06 * PIGMENT_SHAPE[bandIndex]! * Math.pow(matter.chlorophyllMgM3, 0.65)
      * (1 + 0.2 * Math.exp(-0.014 * (nm - 440)));
  }
  a += matter.cdomPerM * Math.exp(-0.014 * (nm - 440)) + matter.siltGM3 * 0.036 * Math.exp(-0.0115 * (nm - 440));

  const purple = matter.anoxicPurpleShare ?? 0;
  if (purple > 0) {
    // source: purple sulphur bacteriochlorophyll/carotenoid bands (522 nm, 592 nm, 395 nm), src/makers/life/alien-seas/rust/planet-ocean/src/alien/seas.rs
    a += purple * (
      0.25 * Math.exp(-Math.pow((nm - 522) / 48, 2))
      + 0.05 * Math.exp(-Math.pow((nm - 592) / 16, 2))
      + 0.10 * Math.exp(-Math.pow((nm - 395) / 34, 2))
    );
  }

  const bPigment = matter.chlorophyllMgM3 > 0 ? 0.30 * Math.pow(matter.chlorophyllMgM3, 0.62) : 0;
  const backRatio = matter.chlorophyllMgM3 > 0
    ? (0.002 + 0.02 * clamp(0.5 - 0.25 * Math.log10(matter.chlorophyllMgM3), 0, 1)) * (550 / nm)
    : 0;
  const bSilt = 0.5 * matter.siltGM3;
  const bTotal = bMol + bPigment + bSilt + matter.chalkPerM;
  const bBack = 0.5 * bMol + backRatio * bPigment + 0.019 * bSilt + 0.020 * matter.chalkPerM * (550 / nm);

  return {
    absorptionPerM: a,
    scatteringPerM: bTotal,
    backscatteringPerM: bBack,
    beamAttenuationPerM: a + bTotal,
  };
}

// source: two-flow underwater irradiance attenuation + Zaneveld and Pegau 2003 black-target visibility 4.8 / c_min, src/makers/life/alien-seas/rust/planet-ocean/src/alien/plan.rs
export function opticsAtDepth(
  liquid: LiquidRecord,
  matter: DissolvedMatter,
  depthM: number,
  starWarmthK: number,
  incidentSurfaceFluxWm2: number,
  starCosineZenith: number,
  iceLightTransmissionShare: number,
  liquidWarmthK: number,
): DepthOpticsReading {
  const z = Math.max(0, depthM);
  const cosAir = clamp(starCosineZenith, 0, 1);
  const surfaceTransmit = cosAir > 0
    ? (1 - fresnelMirrorShare(cosAir, liquid.refractiveIndex)) * iceLightTransmissionShare
    : 0.04 * iceLightTransmissionShare;
  const sinInWaterSq = (1 - cosAir * cosAir) / (liquid.refractiveIndex * liquid.refractiveIndex);
  const cosInWater = Math.sqrt(Math.max(0.18, 1 - sinInWaterSq));

  const starWeights = new Float64Array(VISIBLE_BAND_COUNT);
  let weightSum = 0;
  const effStarK = clamp(starWarmthK, 1800, 40000);
  for (let i = 0; i < VISIBLE_BAND_COUNT; i++) {
    const um = (400 + 10 * i) * 1e-3;
    const planck = Math.pow(um, -5) / Math.max(Math.exp(14.38777 / (um * (effStarK / 1000))) - 1, 1e-9);
    starWeights[i] = planck;
    weightSum += planck;
  }

  const visibleShareOfBolometric = clamp(0.44 * smooth(2200, 5800, effStarK) + 0.06, 0.05, 0.48);
  const surfaceVisibleWm2 = Math.max(0, incidentSurfaceFluxWm2) * visibleShareOfBolometric * surfaceTransmit;

  const bandIrradianceWm2 = new Float32Array(VISIBLE_BAND_COUNT);
  let totalVisibleWm2 = 0;
  let bestPhotons = -1;
  let bestWavelengthNm = 490;
  let minBeamC = Infinity;
  let minKd = Infinity;

  const reflAcc = [0, 0, 0];
  const reflNorm = [0, 0, 0];

  for (let i = 0; i < VISIBLE_BAND_COUNT; i++) {
    const nm = 400 + 10 * i;
    const { absorptionPerM, backscatteringPerM, beamAttenuationPerM } = bandOpticsPerM(liquid, matter, i);
    minBeamC = Math.min(minBeamC, beamAttenuationPerM);
    const kd = (absorptionPerM + backscatteringPerM) / cosInWater;
    minKd = Math.min(minKd, kd);

    const bandFrac = weightSum > 0 ? starWeights[i]! / weightSum : 1 / VISIBLE_BAND_COUNT;
    const bandTopWm2 = surfaceVisibleWm2 * bandFrac;
    const atten = kd * z > 80 ? 0 : Math.exp(-kd * z);
    const bandHereWm2 = bandTopWm2 * atten;
    bandIrradianceWm2[i] = bandHereWm2;
    totalVisibleWm2 += bandHereWm2;

    const photonScore = bandFrac * nm * atten;
    if (photonScore > bestPhotons) {
      bestPhotons = photonScore;
      bestWavelengthNm = nm;
    }

    const r0 = 0.33 * backscatteringPerM / Math.max(absorptionPerM + backscatteringPerM, 1e-6);
    const deepR = 0.52 * r0 / Math.max(1 - 0.48 * r0, 0.1);
    const wBlue = Math.exp(-0.5 * Math.pow((nm - 450) / 35, 2));
    const wGreen = Math.exp(-0.5 * Math.pow((nm - 550) / 40, 2));
    const wRed = Math.exp(-0.5 * Math.pow((nm - 640) / 40, 2));
    reflAcc[2]! += deepR * wBlue; reflNorm[2]! += wBlue;
    reflAcc[1]! += deepR * wGreen; reflNorm[1]! += wGreen;
    reflAcc[0]! += deepR * wRed; reflNorm[0]! += wRed;
  }

  const blueWm2 = bandIrradianceWm2[5]!;
  const greenWm2 = bandIrradianceWm2[15]!;
  const redWm2 = bandIrradianceWm2[25]!;
  const surfaceShare = surfaceVisibleWm2 > 1e-12 ? clamp(totalVisibleWm2 / surfaceVisibleWm2, 0, 1) : 0;
  const clearnessM = liquid.opticalBase === 'opaque' ? 0 : clamp(4.8 / Math.max(minBeamC, 0.015), 0.05, 180);
  const thermalLuminanceCdM2 = liquid.glowsAboveK > 0 ? blackbodyLuminanceCdM2(liquidWarmthK) : 0;

  return {
    bandWavelengthsNm: BAND_WAVELENGTHS_NM,
    bandIrradianceWm2,
    blueGreenRedWm2: [blueWm2, greenWm2, redWm2],
    totalVisibleWm2,
    surfaceShare,
    bestWavelengthNm,
    minAttenuationPerM: Number.isFinite(minKd) ? minKd : 400,
    clearnessM,
    deepReflectanceRgb: [
      reflNorm[0]! > 0 ? reflAcc[0]! / reflNorm[0]! : 0,
      reflNorm[1]! > 0 ? reflAcc[1]! / reflNorm[1]! : 0,
      reflNorm[2]! > 0 ? reflAcc[2]! / reflNorm[2]! : 0,
    ],
    thermalLuminanceCdM2,
  };
}
