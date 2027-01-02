import type { Result } from '../../../core/result';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import type { Moment } from '../../../universe/time/clock';
import {
  floatBody,
  type BuoyancyReading,
  type FloatingBodyRecord,
} from './sea/float';
import { RIVER_STRIDE } from './rivers/inland';
import { annualWaterBudget, type AnnualWaterBudget } from './sea/level';
import { LIQUID_RECORDS, chooseWorldLiquid, liquidDensityKgM3 } from './liquids';
import type { WaterPlaceQuery, WaterReading, WatersFault, WatersWorld } from './face';

export function floatOnWaters(
  world: WatersWorld,
  at: (query: WaterPlaceQuery, momentNow: Moment) => Result<WaterReading, WatersFault>,
  body: FloatingBodyRecord,
  query: WaterPlaceQuery,
  momentNow: Moment,
): Result<BuoyancyReading, WatersFault> {
  let maxSpanM = 0.25;
  for (const part of body.parts) {
    maxSpanM = Math.max(
      maxSpanM,
      Math.abs(part.offsetEastM) + Math.max(part.halfEastM, 0),
      Math.abs(part.offsetNorthM) + Math.max(part.halfNorthM, 0),
    );
  }
  const readingRes = at({ ...query, footprintM: query.footprintM ?? Math.max(0.5, 2 * maxSpanM), subSurfaceDepthM: 0 }, momentNow);
  if (!readingRes.ok) return readingRes;
  const r = readingRes.value;
  return floatBody(body, {
    present: r.surfacePresent,
    surfaceLevelM: r.surfaceLevelM,
    depthM: r.depthM,
    densityKgM3: r.column.densityKgM3,
    warmthK: r.warmthK,
    surfacePressurePa: world.pressurePa,
    gravityMS2: world.gravityMS2,
    waveSlopeEast: r.wave.slopeEast,
    waveSlopeNorth: r.wave.slopeNorth,
    dominantWavelengthM: r.wave.peakWavelengthM,
    significantWaveHeightM: r.wave.significantHeightM,
    currentEastMS: r.current.surfaceEastMS,
    currentNorthMS: r.current.surfaceNorthMS,
  });
}

export function worldAnnualBudget(
  world: WatersWorld,
  earthHeatWm2: number,
  stepsInYear = 24,
): AnnualWaterBudget {
  const bedFn = world.bedHeightM;
  const climateFn = world.climateAt;
  const baseOpenSeaSaltGKg = world.saltGKg ?? 34.8;
  const lockedToStar = !!world.lockedToStar;

  const sampleCount = 120;
  let seaDepthSum = 0;
  let seaNodes = 0;
  let landRainSum = 0;
  let landNodes = 0;
  for (let i = 0; i < sampleCount; i++) {
    const z = 1 - (2 * i + 1) / sampleCount;
    const lon = i * 2.399963229728653;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    const d: Vector3 = [r * Math.cos(lon), r * Math.sin(lon), z];
    const h = bedFn(d);
    const c = climateFn(d);
    if (h < 0) {
      seaDepthSum += -h;
      seaNodes++;
    } else {
      landRainSum += c.rainMYr;
      landNodes++;
    }
  }
  const meanOceanDepthM = seaNodes > 0 ? seaDepthSum / seaNodes : 2500;
  const meanLandRainMYr = landNodes > 0 ? landRainSum / landNodes : 0.75;

  const annual = world.riverRouting?.()?.annual;
  let riverToSeaM3S = annual?.toSeaM3S ?? 0;
  if (!annual && world.rivers && world.rivers.length >= RIVER_STRIDE) {
    const n = Math.floor(world.rivers.length / RIVER_STRIDE);
    const starts = new Set<string>();
    const outlets = new Set<string>();
    for (let i = 0; i < n; i++) {
      const o = i * RIVER_STRIDE;
      starts.add(`${world.rivers[o]},${world.rivers[o + 1]},${world.rivers[o + 2]}`);
    }
    for (let i = 0; i < n; i++) {
      const o = i * RIVER_STRIDE;
      const endKey = `${world.rivers[o + 3]},${world.rivers[o + 4]},${world.rivers[o + 5]}`;
      if (!starts.has(endKey) && !outlets.has(endKey) && world.rivers[o + 7]! <= 0.5) {
        outlets.add(endKey);
        riverToSeaM3S += world.rivers[o + 9]!;
      }
    }
  }

  const chosen = chooseWorldLiquid({
    warmthK: world.warmthK,
    localWarmthK: world.warmthK,
    pressurePa: world.pressurePa,
    waterShare: world.waterShare,
    saltGKg: baseOpenSeaSaltGKg,
    gases: world.gases,
    hazeKind: world.hazeKind,
    geothermalHeatWm2: world.crustHeatWm2 ?? earthHeatWm2,
    override: world.liquidOverride,
  }) ?? LIQUID_RECORDS.water;
  const rho = liquidDensityKgM3(chosen, world.warmthK, baseOpenSeaSaltGKg, world.pressurePa);

  return annualWaterBudget({
    seed: world.seed,
    radiusM: world.radiusM,
    gravityMS2: world.gravityMS2,
    ageGyr: world.ageGyr,
    tiltRad: world.tiltRad,
    lockedToStar,
    waterShare: world.waterShare,
    warmthK: world.warmthK,
    pressurePa: world.pressurePa,
    liquidDensityKgM3: rho,
    system: world.system,
    bodyId: world.bodyId,
  }, meanOceanDepthM, riverToSeaM3S, meanLandRainMYr, stepsInYear, annual?.landRainM3S);
}
