import { luminance as blackbodyLuminanceCdM2 } from '../../../../core/physics/light/colour/luminance';
import { coneShares } from '../../../../core/physics/light/filters/cones';
import { fresnel as fresnelMirrorShare } from '../../../../core/physics/light/fresnel.twin';
import { planckWeight } from '../../../../core/physics/light/planck';
import { clamp, sat, smooth } from '../../terrain/noise';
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

type Lms = readonly [l: number, m: number, s: number];

export interface ExtinctionSpread {
  readonly leastPerM: Lms;
  readonly variancePerM2: Lms;
  readonly returnedPerM: Lms;
  readonly returnedVariancePerM2: Lms;
}

export interface DepthOpticsReading {
  readonly bandWavelengthsNm: readonly number[];
  readonly bandIrradianceWm2: Float32Array;
  readonly blueGreenRedWm2: readonly [blueWm2: number, greenWm2: number, redWm2: number];
  readonly totalVisibleWm2: number;
  readonly surfaceShare: number;
  readonly bestWavelengthNm: number;
  readonly pigmentScatteringPerM: number;
  readonly minAttenuationPerM: number;
  readonly clearnessM: number;
  readonly deepReflectanceLms: readonly [l: number, m: number, s: number];
  readonly extinctionLmsPerM: readonly [l: number, m: number, s: number];
  readonly extinctionSpreadLms: ExtinctionSpread;
  readonly turnedLmsPerM: { readonly molecular: Lms; readonly particles: Lms };
  readonly thermalLuminanceCdM2: number;
}

const BAND_WAVELENGTHS_NM: readonly number[] = Array.from({ length: VISIBLE_BAND_COUNT }, (_, i) => 400 + 10 * i);

// source: the light over the water is carried in the bands of the cones, incident.ts, so its loss is the mean over the same curves
const CONE_SHARES = coneShares(BAND_WAVELENGTHS_NM.map(nm => nm / 1000));

export function bandWavelengthNm(index: number): number {
  return 400 + 10 * index;
}

// source: ESTIMATE, a band with less of a cone than this does not carry its light however deep the water
const SEEN_SHARE = 1e-3;

function spreadOf(lossPerM: readonly number[], returned: readonly number[]): ExtinctionSpread {
  const meanAndVariance = (weights: readonly number[]) => {
    const all = weights.reduce((sum, weight) => sum + weight, 0);
    const mean = weights.reduce((sum, weight, i) => sum + weight * lossPerM[i]!, 0) / all;
    return [mean, weights.reduce((sum, weight, i) => sum + weight * (lossPerM[i]! - mean) ** 2, 0) / all] as const;
  };
  const cones = CONE_SHARES.map(shares => {
    const sent = shares.map((share, i) => share * returned[i]!);
    const [, variance] = meanAndVariance(shares);
    const [back, backVariance] = meanAndVariance(sent.some(share => share > 0) ? sent : shares);
    return [Math.min(...lossPerM.filter((_, i) => shares[i]! > SEEN_SHARE)), variance, back, backVariance] as const;
  });
  const lms = (part: 0 | 1 | 2 | 3): Lms => [cones[0]![part], cones[1]![part], cones[2]![part]];
  return { leastPerM: lms(0), variancePerM2: lms(1), returnedPerM: lms(2), returnedVariancePerM2: lms(3) };
}

export { fresnelMirrorShare };

export const liquidLightShare = (cosine: number, index: number, iceTransmission: number): number =>
  (1 - fresnelMirrorShare(cosine, index)) * iceTransmission;

export { blackbodyLuminanceCdM2 };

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

// source: Morel and Bricaud pigment scattering used in bandOpticsPerM.
const pigmentScattering = (mgM3: number) => mgM3 > 0 ? 0.30 * Math.pow(mgM3, 0.62) : 0;

export function bandOpticsPerM(
  liquid: LiquidRecord,
  matter: DissolvedMatter,
  bandIndex: number,
): { absorptionPerM: number; molecularPerM: number; scatteringPerM: number; backscatteringPerM: number; beamAttenuationPerM: number } {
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
      return { absorptionPerM: 400, molecularPerM: 0, scatteringPerM: 0, backscatteringPerM: 0, beamAttenuationPerM: 400 };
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

  const bPigment = pigmentScattering(matter.chlorophyllMgM3);
  const backRatio = matter.chlorophyllMgM3 > 0
    ? (0.002 + 0.02 * clamp(0.5 - 0.25 * Math.log10(matter.chlorophyllMgM3), 0, 1)) * (550 / nm)
    : 0;
  const bSilt = 0.5 * matter.siltGM3;
  const bTotal = bMol + bPigment + bSilt + matter.chalkPerM;
  const bBack = 0.5 * bMol + backRatio * bPigment + 0.019 * bSilt + 0.020 * matter.chalkPerM * (550 / nm);

  return {
    absorptionPerM: a,
    molecularPerM: bMol,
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
    ? liquidLightShare(cosAir, liquid.refractiveIndex, iceLightTransmissionShare)
    : 0.04 * iceLightTransmissionShare;
  const sinInWaterSq = (1 - cosAir * cosAir) / (liquid.refractiveIndex * liquid.refractiveIndex);
  const cosInWater = Math.sqrt(Math.max(0.18, 1 - sinInWaterSq));

  const starWeights = new Float64Array(VISIBLE_BAND_COUNT);
  let weightSum = 0;
  const effStarK = clamp(starWarmthK, 1800, 40000);
  for (let i = 0; i < VISIBLE_BAND_COUNT; i++) {
    const um = (400 + 10 * i) * 1e-3;
    const planck = planckWeight(um, effStarK);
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

  const deepReflectanceLms: [number, number, number] = [0, 0, 0], extinctionLmsPerM: [number, number, number] = [0, 0, 0];
  const molecular: [number, number, number] = [0, 0, 0], particles: [number, number, number] = [0, 0, 0];
  const lossPerM: number[] = [], returned: number[] = [];

  for (let i = 0; i < VISIBLE_BAND_COUNT; i++) {
    const nm = 400 + 10 * i;
    const { absorptionPerM, molecularPerM, scatteringPerM, backscatteringPerM, beamAttenuationPerM } = bandOpticsPerM(liquid, matter, i);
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
    lossPerM.push(absorptionPerM + backscatteringPerM);
    returned.push(deepR);
    for (let cone = 0; cone < 3; cone++) {
      const share = CONE_SHARES[cone]![i]!;
      deepReflectanceLms[cone]! += share * deepR;
      molecular[cone]! += share * molecularPerM;
      particles[cone]! += share * (scatteringPerM - molecularPerM);
      extinctionLmsPerM[cone]! += share * (absorptionPerM + backscatteringPerM);
    }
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
    pigmentScatteringPerM: pigmentScattering(matter.chlorophyllMgM3),
    minAttenuationPerM: Number.isFinite(minKd) ? minKd : 400,
    clearnessM,
    deepReflectanceLms,
    extinctionLmsPerM,
    extinctionSpreadLms: spreadOf(lossPerM, returned),
    turnedLmsPerM: { molecular, particles },
    thermalLuminanceCdM2,
  };
}
