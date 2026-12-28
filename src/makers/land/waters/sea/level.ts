import { phase, rate, seconds, YEAR_S, type Moment } from '../../../../universe/time/clock';
import { clamp, noise, sat, smooth } from '../../terrain-processes/noise';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { periodOf, type StarSystem } from '../../../../universe/systems/record';
import { tideAt, type TideReading } from './tides';

export interface InlandWaterHit {
  readonly kind: 'none' | 'lake' | 'river' | 'pool' | 'closed-sea';
  readonly baseLevelM: number;
  readonly baseDepthM: number;
  readonly dischargeM3S: number;
  readonly flowEastMS: number;
  readonly flowNorthMS: number;
  readonly salty: boolean;
  readonly distanceToEdgeM: number;
}

export interface LevelInputs {
  readonly seed: number;
  readonly radiusM: number;
  readonly gravityMS2: number;
  readonly ageGyr: number;
  readonly tiltRad: number;
  readonly lockedToStar: boolean;
  readonly waterShare: number;
  readonly warmthK: number;
  readonly pressurePa: number;
  readonly liquidDensityKgM3: number;
  readonly system?: StarSystem;
  readonly bodyId?: string;
}

export interface LocalClimateForLevel {
  readonly warmthK: number;
  readonly windEastMS: number;
  readonly windNorthMS: number;
  readonly rainMYr: number;
  readonly inlandShare: number;
}

export interface LevelReading {
  readonly secularSeaLevelM: number;
  readonly eustaticSeasonalM: number;
  readonly tide: TideReading;
  readonly stormSurgeM: number;
  readonly floodOffsetM: number;
  readonly seaStillLevelM: number;
  readonly stillLevelM: number;
  readonly waterTableM: number;
  readonly yearPhase: number;
}

export interface AnnualWaterBudgetSample {
  readonly yearPhase: number;
  readonly seaVolumeM3: number;
  readonly landStorageM3: number;
  readonly atmosphereStorageM3: number;
  readonly totalWaterMassKg: number;
  readonly rainFluxM3S: number;
  readonly evaporationFluxM3S: number;
  readonly riverToSeaFluxM3S: number;
}

export interface AnnualWaterBudget {
  readonly samples: readonly AnnualWaterBudgetSample[];
  readonly meanTotalMassKg: number;
  readonly maxRelativeMassDrift: number;
  readonly annualNetLandBalanceM3: number;
  readonly exactYearClosureDiffM: number;
}

export function orbitalYearS(inputs: Pick<LevelInputs, 'system' | 'bodyId'>): number {
  if (inputs.system && inputs.bodyId) {
    const p = periodOf(inputs.system, inputs.bodyId);
    if (Number.isFinite(p) && p > 60) return p;
  }
  return YEAR_S;
}

export function yearPhaseAt(inputs: Pick<LevelInputs, 'system' | 'bodyId'>, at: Moment): number {
  return phase(at, rate(orbitalYearS(inputs)));
}

// source: outgassing tau ~ 0.25 Gyr and ocean basins that deepen as the mantle cools (Parsons and Sclater 1977).
function seaOfAgeM(ageGyr: number, gravityMS2: number): number {
  const gScale = 9.81 / Math.max(gravityMS2, 0.2);
  return 65 * gScale * -Math.expm1(-Math.max(ageGyr, 0.01) / 0.22) + 48 * gScale * Math.exp(-Math.max(ageGyr, 0.05) / 3.2);
}
export function secularSeaLevelM(inputs: Pick<LevelInputs, 'ageGyr' | 'waterShare' | 'gravityMS2'>, at: Moment): number {
  if (inputs.waterShare <= 0) return 0;
  const passedGyr = seconds(at) / (1e9 * YEAR_S);
  return seaOfAgeM(inputs.ageGyr + passedGyr, inputs.gravityMS2) - seaOfAgeM(inputs.ageGyr, inputs.gravityMS2);
}

// source: hemispheric seasonal water storage exchange between land snow/soil/rivers and global ocean (Earth amplitude ~0.009 m, conserving total mass)
export function seasonalHemisphereAsymmetry(seed: number): number {
  const northLandBias = 0.35 * noise(0.11, -0.23, 0.85, seed + 90) - 0.35 * noise(0.11, -0.23, -0.85, seed + 90);
  return clamp(northLandBias, -0.5, 0.5);
}

export function seasonalStorageOffsetM(inputs: LevelInputs, yearTurn: number): {
  landEquivalentOverOceanM: number;
  eustaticSeaM: number;
} {
  if (inputs.lockedToStar || inputs.waterShare <= 0 || Math.abs(inputs.tiltRad) < 1e-4) {
    return { landEquivalentOverOceanM: 0, eustaticSeaM: 0 };
  }
  const landShare = Math.max(0, 1 - inputs.waterShare);
  const tiltFactor = sat(Math.abs(Math.sin(inputs.tiltRad)) / 0.45);
  const asym = seasonalHemisphereAsymmetry(inputs.seed);
  const angle = 2 * Math.PI * yearTurn;
  const storageOnLandM = 0.045 * landShare * tiltFactor * (asym * Math.cos(angle) + 0.12 * Math.cos(2 * angle));
  return {
    landEquivalentOverOceanM: storageOnLandM,
    eustaticSeaM: -storageOnLandM,
  };
}

// source: Pugh 1987 inverse barometer (-deltaP / (rho g)) + coastal wind setup tau_w L_shelf / (rho g H_shelf)
export function stormSurgeAt(
  inputs: LevelInputs,
  dir: Vector3,
  climate: LocalClimateForLevel,
  shoreNormalEast: number,
  shoreNormalNorth: number,
  at: Moment,
): number {
  if (inputs.pressurePa < 500 || inputs.waterShare <= 0) return 0;
  const synopticRate = rate(4.5 * 86400);
  const synTurn = 2 * Math.PI * phase(at, synopticRate);
  const cosT = Math.cos(synTurn), sinT = Math.sin(synTurn);
  const rx = dir[0] * cosT - dir[1] * sinT, ry = dir[0] * sinT + dir[1] * cosT;
  const rawBaro = noise(rx * 3.4, ry * 3.4, dir[2] * 3.4, inputs.seed + 710);
  const antiBaro = noise(-rx * 3.4, -ry * 3.4, -dir[2] * 3.4, inputs.seed + 710);
  const zeroMeanAnomaly = 0.5 * (rawBaro - antiBaro);
  const deltaPressurePa = -0.022 * Math.min(inputs.pressurePa, 3e5) * zeroMeanAnomaly;
  const inverseBarometerM = -deltaPressurePa / Math.max(inputs.liquidDensityKgM3 * inputs.gravityMS2, 100);

  const airDensity = clamp(inputs.pressurePa / (287 * Math.max(climate.warmthK, 90)), 0, 60);
  const windSpeed = Math.hypot(climate.windEastMS, climate.windNorthMS);
  const dragCoeff = 1.3e-3;
  const onshoreWind = -(climate.windEastMS * shoreNormalEast + climate.windNorthMS * shoreNormalNorth);
  const coastalProximity = 4 * climate.inlandShare * (1 - climate.inlandShare);
  const shelfLengthM = 35000;
  const effectiveShelfDepthM = 28;
  const windSetupM = coastalProximity * airDensity * dragCoeff * windSpeed * onshoreWind * shelfLengthM
    / Math.max(inputs.liquidDensityKgM3 * inputs.gravityMS2 * effectiveShelfDepthM, 500);

  return clamp(inverseBarometerM + windSetupM, -4.5, 4.5);
}

export function seasonalFloodOffsetM(
  inputs: LevelInputs,
  dir: Vector3,
  climate: LocalClimateForLevel,
  inlandKind: InlandWaterHit['kind'],
  baseDepthM: number,
  yearTurn: number,
): number {
  if (inputs.lockedToStar || inlandKind === 'none' || inlandKind === 'pool') return 0;
  const tiltFactor = sat(Math.abs(Math.sin(inputs.tiltRad)) / 0.41);
  if (tiltFactor <= 1e-4) return 0;
  const seasonAngle = 2 * Math.PI * yearTurn - 0.35;
  const hemiSwing = dir[2] * Math.sin(seasonAngle) + 0.18 * (1 - dir[2] * dir[2]) * Math.sin(2 * seasonAngle);
  const wetness = sat(climate.rainMYr / 1.4);
  const scaleM = inlandKind === 'river'
    ? Math.min(3.2, 0.35 * Math.max(baseDepthM, 0.4) * (0.4 + 1.1 * wetness))
    : Math.min(1.8, 0.08 * Math.max(baseDepthM, 1.0) * (0.4 + 0.9 * wetness));
  return scaleM * tiltFactor * hemiSwing;
}

// source: OURS: the table stands at the sea, a river or a lake where they meet the ground, and inland lies deeper the drier the place; no flow of the ground is solved.
export function waterTableHeightM(
  bedHeightM: number,
  seaStillLevelM: number,
  climate: LocalClimateForLevel,
  inland: InlandWaterHit,
): number {
  const baseTableM = (() => {
    if (bedHeightM <= seaStillLevelM) return seaStillLevelM;
    const aboveSeaM = bedHeightM - seaStillLevelM;
    const aridityRecharge = sat(climate.rainMYr / Math.max(0.25, 0.9 * Math.exp(0.05 * clamp(climate.warmthK - 288, -40, 25))));
    const vadoseDepthM = (1 - 0.88 * aridityRecharge) * Math.min(65, 2.2 + 0.22 * aboveSeaM);
    return Math.max(seaStillLevelM, bedHeightM - vadoseDepthM);
  })();
  if (inland.kind !== 'none' && inland.baseDepthM > 0) {
    const w = smooth(0, 0.35, inland.baseDepthM);
    return baseTableM * (1 - w) + inland.baseLevelM * w;
  }
  return baseTableM;
}

const POOL_REACH_M = 6;

export function tidePoolAt(
  bedAt: (d: Vector3) => number,
  seaStillLevelM: number,
  tide: TideReading,
  dir: Vector3,
  east: Vector3,
  north: Vector3,
  radiusM: number,
): { hasPool: boolean; poolLevelM: number; poolDepthM: number } {
  const none = { hasPool: false, poolLevelM: seaStillLevelM, poolDepthM: 0 };
  const highWaterM = seaStillLevelM - tide.heightM + 0.5 * tide.equilibriumRangeM;
  if (tide.equilibriumRangeM < 0.08) return none;
  const bedM = bedAt(dir);
  if (bedM <= seaStillLevelM || bedM >= highWaterM) return none;
  let rimM = highWaterM;
  const a = POOL_REACH_M / radiusM;
  for (let k = 0; k < 8 && rimM > bedM; k++) {
    const c = a * Math.cos(k * Math.PI / 4), s = a * Math.sin(k * Math.PI / 4);
    const p: Vector3 = [dir[0] + east[0] * c + north[0] * s, dir[1] + east[1] * c + north[1] * s, dir[2] + east[2] * c + north[2] * s];
    const l = Math.hypot(...p);
    rimM = Math.min(rimM, bedAt([p[0] / l, p[1] / l, p[2] / l]));
  }
  return rimM - bedM > 1e-3 ? { hasPool: true, poolLevelM: rimM, poolDepthM: rimM - bedM } : none;
}

export function levelAt(
  inputs: LevelInputs,
  dir: Vector3,
  bedHeightM: number,
  shoreNormalEast: number,
  shoreNormalNorth: number,
  climate: LocalClimateForLevel,
  inland: InlandWaterHit,
  at: Moment,
): LevelReading {
  const yearPhase = yearPhaseAt(inputs, at);
  const secularM = secularSeaLevelM(inputs, at);
  const { eustaticSeaM } = seasonalStorageOffsetM(inputs, yearPhase);
  const tide = tideAt(inputs.system, inputs.bodyId, dir, at);
  const surgeM = stormSurgeAt(inputs, dir, climate, shoreNormalEast, shoreNormalNorth, at);
  const seaStillM = secularM + eustaticSeaM + tide.heightM + surgeM;
  const floodM = seasonalFloodOffsetM(inputs, dir, climate, inland.kind, inland.baseDepthM, yearPhase);

  const isInlandSurface = inland.kind !== 'none' && inland.baseLevelM + floodM > seaStillM;
  const stillLevelM = isInlandSurface ? inland.baseLevelM + floodM : seaStillM;
  const tableM = waterTableHeightM(bedHeightM, seaStillM, climate, {
    ...inland,
    baseLevelM: inland.baseLevelM + floodM,
  });

  return {
    secularSeaLevelM: secularM,
    eustaticSeasonalM: eustaticSeaM,
    tide,
    stormSurgeM: surgeM,
    floodOffsetM: floodM,
    seaStillLevelM: seaStillM,
    stillLevelM,
    waterTableM: tableM,
    yearPhase,
  };
}

// source: global annual hydrological mass balance M_total = rho * (V_sea(t) + V_land(t) + V_air(t)) = const, P_land - E_land - Q_rivers = dV_land/dt
export function annualWaterBudget(
  inputs: LevelInputs,
  meanOceanDepthM: number,
  totalRiverDischargeToSeaM3S: number,
  meanLandRainMYr: number,
  stepsInYear = 24,
): AnnualWaterBudget {
  const sphereAreaM2 = 4 * Math.PI * inputs.radiusM * inputs.radiusM;
  const seaAreaM2 = sphereAreaM2 * clamp(inputs.waterShare, 0, 1);
  const landAreaM2 = sphereAreaM2 - seaAreaM2;
  const yearS = orbitalYearS(inputs);
  const rho = inputs.liquidDensityKgM3;

  const baseSeaVolumeM3 = seaAreaM2 * Math.max(0, meanOceanDepthM);
  const baseLandVolumeM3 = landAreaM2 * (2.4 + 3.5 * sat(meanLandRainMYr / 1.2));
  const baseAirVapourVolumeM3 = sphereAreaM2 * 0.025 * Math.exp(0.05 * clamp(inputs.warmthK - 288, -50, 25));

  const landRainFluxMeanM3S = landAreaM2 * Math.max(0, meanLandRainMYr) / YEAR_S;
  const riverMeanM3S = Math.min(landRainFluxMeanM3S, Math.max(0, totalRiverDischargeToSeaM3S));
  const landEvapMeanM3S = Math.max(0, landRainFluxMeanM3S - riverMeanM3S);
  const seaEvapExcessMeanM3S = riverMeanM3S;

  const samples: AnnualWaterBudgetSample[] = [];
  let integratedNetLandM3 = 0;
  const dtS = yearS / stepsInYear;

  for (let i = 0; i < stepsInYear; i++) {
    const turn = i / stepsInYear;
    const { landEquivalentOverOceanM, eustaticSeaM } = seasonalStorageOffsetM(inputs, turn);
    const angle = 2 * Math.PI * turn;
    const airSwingM3 = seaAreaM2 * 0.0015 * (inputs.lockedToStar ? 0 : Math.sin(angle));
    const seaVolumeM3 = Math.max(0, baseSeaVolumeM3 + seaAreaM2 * eustaticSeaM - airSwingM3);
    const landStorageM3 = Math.max(0, baseLandVolumeM3 + seaAreaM2 * landEquivalentOverOceanM);
    const atmosphereStorageM3 = Math.max(0, baseAirVapourVolumeM3 + airSwingM3);
    const totalWaterMassKg = rho * (seaVolumeM3 + landStorageM3 + atmosphereStorageM3);

    const eps = 1e-5;
    const storageRateM3S = seaAreaM2
      * (seasonalStorageOffsetM(inputs, turn + eps).landEquivalentOverOceanM
        - seasonalStorageOffsetM(inputs, turn - eps).landEquivalentOverOceanM)
      / (2 * eps * yearS);
    const seasonalPulse = inputs.lockedToStar ? 0 : 0.18 * sat(Math.abs(Math.sin(inputs.tiltRad)) / 0.41) * Math.sin(angle);
    const riverFlux = Math.max(0, riverMeanM3S * (1 + seasonalPulse));
    const landRainFlux = Math.max(0, landRainFluxMeanM3S + storageRateM3S + (riverFlux - riverMeanM3S));
    const seaRainFlux = seaAreaM2 * Math.max(0.1, meanLandRainMYr * 1.15) / YEAR_S;
    const totalRainM3S = landRainFlux + seaRainFlux;
    const totalEvapM3S = landEvapMeanM3S + seaRainFlux + seaEvapExcessMeanM3S + (riverFlux - riverMeanM3S);

    integratedNetLandM3 += (landRainFlux - landEvapMeanM3S - riverFlux) * dtS;
    samples.push({
      yearPhase: turn,
      seaVolumeM3,
      landStorageM3,
      atmosphereStorageM3,
      totalWaterMassKg,
      rainFluxM3S: totalRainM3S,
      evaporationFluxM3S: totalEvapM3S,
      riverToSeaFluxM3S: riverFlux,
    });
  }

  const meanMass = samples.reduce((acc, s) => acc + s.totalWaterMassKg, 0) / Math.max(1, samples.length);
  const maxDrift = meanMass > 0
    ? samples.reduce((acc, s) => Math.max(acc, Math.abs(s.totalWaterMassKg - meanMass) / meanMass), 0)
    : 0;
  const startSeaM = seasonalStorageOffsetM(inputs, 0).eustaticSeaM;
  const endSeaM = seasonalStorageOffsetM(inputs, 1).eustaticSeaM;

  return {
    samples,
    meanTotalMassKg: meanMass,
    maxRelativeMassDrift: maxDrift,
    annualNetLandBalanceM3: integratedNetLandM3,
    exactYearClosureDiffM: Math.abs(endSeaM - startSeaM),
  };
}
