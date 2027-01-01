import { eastNorthAt } from './compass';
import { airDensityKgM3 } from './air';
import { failed, succeeded, type Result } from '../../../core/result';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import type { Answer } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import { add, clamp, sat, scale, smooth, unit } from '../terrain/noise';
import { currentAt, measureStrait, upwellingAt } from './sea/currents';
import { depthColumnAt } from './depth';
import { dryWaterReading, groundFlowAt, STILL_CURRENT } from './dry';
import { illuminationAt } from './light/daylight';
import { fetchM as fetchOf } from './sea/fetch';
import { NO_INLAND, inlandWaterAt } from './rivers/inland';
import {
  harbourAt,
  particlesWaterAt,
  soundWaterAt,
  waterHappeningAt,
  waysWaterAt,
} from './givers';
import { iceAt } from './sea/ice';
import { levelAt, tidePoolAt, waterTableHeightM, type InlandWaterHit, type LevelInputs } from './sea/level';
import {
  LIQUID_RECORDS,
  chooseWorldLiquid,
  freezingWarmthK,
  liquidDensityKgM3,
} from './liquids';
import { openWaterMatter } from './light/optics';
import { significantWaveHeightM, waveShape, type GasOverLiquid, type SwellTrain } from './light/spectrum';
import { readSwell, type StormSwellTrack } from './sea/storm-swell';
import { stockdonSetupAndSwashM } from './sea/swash';
import { swellExposure, type WindBelt } from './sea/swell';
import { tideScheduleAt } from './sea/tides';
import { waterWavesAt } from './sea/waves';
import type {
  LocalClimateSample,
  WaterBodyKind,
  WaterReading,
  WatersFault,
  WatersWorld,
} from './face';

export interface ResolvedWaterQuery {
  readonly dir: Vector3;
  readonly bodyPosM: Vector3 | undefined;
  readonly footprintM: number;
  readonly subDepthM: number;
  readonly includeGroundWater: boolean;
}

export function sampleWaterPlace(
  world: WatersWorld,
  earthHeatWm2: number,
  windBeltsOfWorld: () => readonly WindBelt[],
  resolved: ResolvedWaterQuery,
  momentNow: Moment,
  stormTracks?: () => Answer<readonly StormSwellTrack[]>,
): Result<WaterReading, WatersFault> {
  const climateFn = world.climateAt;
  const baseOpenSeaSaltGKg = world.saltGKg ?? 34.8;
  const basePh = world.pH ?? 8.1;
  const lockedToStar = !!world.lockedToStar;
  const { dir, bodyPosM, footprintM, subDepthM } = resolved;
  const bedFn = (direction: Vector3) => world.bedHeightM(direction, footprintM);

  const [east, north] = eastNorthAt(dir);
  const bedHereM = bedFn(dir);
  const forcing = world.surfaceAt?.(dir, footprintM);
  if (forcing && !forcing.ok) return failed({ kind: 'surface-forcing', cause: forcing.error });
  const atSeaLevel = forcing?.value ?? climateFn(dir);
  const warmthK = atSeaLevel.warmthK - (world.lapseKPerM ?? 0) * Math.max(0, bedHereM);
  const airDensity = airDensityKgM3(world, Math.max(warmthK, 60));
  const climate = { ...atSeaLevel, warmthK, airDensityKgM3: airDensity };
  const crust = world.crustAt?.(dir);
  const geothermalWm2 = crust?.heatWm2 ?? world.crustHeatWm2 ?? earthHeatWm2;

  const worldLiquid = chooseWorldLiquid({
    warmthK: world.warmthK,
    localWarmthK: climate.warmthK,
    pressurePa: world.pressurePa,
    waterShare: world.waterShare,
    saltGKg: baseOpenSeaSaltGKg,
    gases: world.gases,
    hazeKind: world.hazeKind,
    geothermalHeatWm2: geothermalWm2,
    override: world.liquidOverride,
  });

  const gradStepM = clamp(Math.max(footprintM * 2, 250), 120, Math.max(8000, world.radiusM * 0.002));
  const dAng = gradStepM / world.radiusM;
  const dirPlusE = unit(add(dir, scale(east, dAng)));
  const dirMinusE = unit(add(dir, scale(east, -dAng)));
  const dirPlusN = unit(add(dir, scale(north, dAng)));
  const dirMinusN = unit(add(dir, scale(north, -dAng)));

  const bedPlusE = bedFn(dirPlusE);
  const bedMinusE = bedFn(dirMinusE);
  const bedPlusN = bedFn(dirPlusN);
  const bedMinusN = bedFn(dirMinusN);
  const bedGradEast = (bedPlusE - bedMinusE) / (2 * gradStepM);
  const bedGradNorth = (bedPlusN - bedMinusN) / (2 * gradStepM);
  const gradMag = Math.hypot(bedGradEast, bedGradNorth);
  const shoreNormalEast = gradMag > 1e-6 ? bedGradEast / gradMag : 0;
  const shoreNormalNorth = gradMag > 1e-6 ? bedGradNorth / gradMag : 0;

  const { hit: inland, riverInfluenceShare } = worldLiquid && worldLiquid.kind !== 'lava'
    ? inlandWaterAt(world, dir, east, north, bedFn, footprintM, climate.riverSwell)
    : { hit: NO_INLAND, riverInfluenceShare: 0 };

  const refLiquid = worldLiquid ?? LIQUID_RECORDS.water;
  const refSalt = inland.spring ? inland.spring.saltGKg : inland.kind === 'river' || inland.kind === 'lake'
    ? 0.08
    : inland.kind === 'closed-sea' && inland.salty
      ? Math.max(120, baseOpenSeaSaltGKg * 3.5)
      : refLiquid.kind === 'water' || refLiquid.kind === 'brine'
        ? baseOpenSeaSaltGKg * (1 - 0.85 * riverInfluenceShare)
        : 0;
  const refDensity = liquidDensityKgM3(refLiquid, climate.warmthK, refSalt, world.pressurePa);

  const levelInputs: LevelInputs = {
    seed: world.seed,
    radiusM: world.radiusM,
    gravityMS2: world.gravityMS2,
    ageGyr: world.ageGyr,
    tiltRad: world.tiltRad,
    lockedToStar,
    waterShare: worldLiquid ? world.waterShare : 0,
    warmthK: world.warmthK,
    pressurePa: world.pressurePa,
    liquidDensityKgM3: refDensity,
    system: world.system,
    bodyId: world.bodyId,
  };

  const lvl = levelAt(levelInputs, dir, bedHereM, shoreNormalEast, shoreNormalNorth, climate, inland, momentNow);

  if (!worldLiquid) {
    return succeeded(dryWaterReading({
      world, dir, refLiquid, refDensity, bedHereM, bedGradEast, bedGradNorth,
      climate, geothermalWm2, basePh, lockedToStar, footprintM, lvl, inland, crust, momentNow,
    }));
  }

  const pool = inland.kind === 'none'
    ? tidePoolAt(bedFn, lvl.seaStillLevelM, lvl.tide, dir, east, north, world.radiusM, bedHereM)
    : { hasPool: false, poolLevelM: lvl.stillLevelM, poolDepthM: 0 };

  const effectiveStillM = pool.hasPool ? pool.poolLevelM : lvl.stillLevelM;
  const inlandSurface = lvl.stillLevelM > lvl.seaStillLevelM;

  const effectiveBedM = (inland.kind === 'river' || inland.kind === 'lake') && inland.baseDepthM > 0
    ? Math.min(bedHereM, inland.baseLevelM - inland.baseDepthM)
    : bedHereM;

  const preWaveDepthM = Math.max(0, effectiveStillM - effectiveBedM);
  const windSpeedMS = Math.hypot(climate.windEastMS, climate.windNorthMS);

  const ice = iceAt(
    worldLiquid, dir, world.radiusM, climate.warmthK, refSalt, geothermalWm2,
    windSpeedMS, preWaveDepthM, world.pressurePa, world.seed, footprintM,
  );

  const gas: GasOverLiquid = {
    densityKgM3: airDensity,
    kinematicViscosityM2S: airDensity > 1e-4 ? clamp(1.8e-5 / airDensity, 5e-7, 1e-2) : 1.5e-5,
  };

  const stillDepthM = effectiveStillM - effectiveBedM;
  const gScale = 9.81 / Math.max(world.gravityMS2, 0.2);
  let farAboveSwash = false;
  let deepAndUnresolved = false;
  if (inland.kind === 'none' && !pool.hasPool && (stillDepthM < -0.5 || stillDepthM > 0 && footprintM >= 20)) {
    const maxFetchM = Math.max(300, Math.min(2500000, 0.8 * world.radiusM * Math.max(world.waterShare, 0.05)));
    const maxWindShape = waveShape({
      liquid: worldLiquid,
      liquidDensityKgM3: refDensity,
      gas,
      gravityMS2: world.gravityMS2,
      windSpeed10mMS: windSpeedMS,
      fetchM: maxFetchM,
      durationHours: 24,
      depthM: 1000,
    });
    const maxWindHsM = significantWaveHeightM(maxWindShape) * ice.shortWaveCalmShare;
    const maxWindWavelengthM = (2 * Math.PI) / Math.max(maxWindShape.peakWavenumberPerM, 1e-5);
    const openSwell = swellExposure(world.waterShare, climate.inlandShare, airDensity, worldLiquid);
    let maxSwellHsM = 0;
    if (openSwell > 0.02) {
      if (stormTracks) {
        const tracks = stormTracks();
        if (!tracks.ok) return failed({ kind: 'surface-forcing', cause: tracks.error });
        const maxTrains = tracks.value.reduce((count, track) => count + Math.max(0, track.wind.length - 1), 0);
        maxSwellHsM = openSwell * 7.5 * Math.sqrt(maxTrains);
      } else {
        maxSwellHsM = openSwell * 7.5 * Math.SQRT2;
      }
    }
    const maxCombinedHsM = Math.hypot(maxWindHsM, maxSwellHsM);
    if (stillDepthM < -0.5) {
      const maxWavelengthM = maxSwellHsM > 0 ? Math.max(maxWindWavelengthM, 480) : maxWindWavelengthM;
      const { swashScaleM } = stockdonSetupAndSwashM(gradMag, maxCombinedHsM, maxWavelengthM);
      farAboveSwash = stillDepthM < -3 * Math.max(swashScaleM, 0.25) - 0.5;
    } else {
      const maxWindModeWavelengthM = maxWindHsM > 0 ? Math.min(520 * gScale, 5.5 * maxWindWavelengthM) : 0;
      const maxModeWavelengthM = Math.max(maxWindModeWavelengthM, maxSwellHsM > 0 ? 480 : 0);
      const maxBreakerDepthM = Math.max(0.25, maxCombinedHsM / 0.78);
      deepAndUnresolved = 1.2 * footprintM >= maxModeWavelengthM && stillDepthM >= 1.4 * maxBreakerDepthM + 0.5;
    }
  }

  const computeWave = (fetchM: number, trains: readonly SwellTrain[]) => waterWavesAt(dir, {
    seed: world.seed,
    radiusM: world.radiusM,
    gravityMS2: world.gravityMS2,
    liquid: worldLiquid,
    liquidDensityKgM3: refDensity,
    gas,
    windEastMS: climate.windEastMS,
    windNorthMS: climate.windNorthMS,
    fetchM,
    durationHours: 24,
    stillLevelM: effectiveStillM,
    bedHeightM: effectiveBedM,
    bedGradEast,
    bedGradNorth,
    swells: trains,
    iceCalmShare: ice.shortWaveCalmShare,
    iceCoverShare: ice.coverShare,
    footprintM,
    localEastOffsetM: 0,
    localNorthOffsetM: 0,
    bodyPositionM: bodyPosM,
  }, momentNow);

  const readWaveInputs = (kind: InlandWaterHit['kind'] | 'pool', distanceM: number, local: boolean) => {
    const fetchM = fetchOf(
      { radiusM: world.radiusM, waterShare: world.waterShare, bedAt: bedFn },
      dir, east, north, effectiveStillM, climate.windEastMS, climate.windNorthMS, kind, distanceM,
    );
    const swell = readSwell({
      dir, moment: momentNow, radiusM: world.radiusM, levelM: effectiveStillM, waterShare: world.waterShare,
      inlandShare: climate.inlandShare, gravityMS2: world.gravityMS2, airDensityKgM3: airDensity, liquid: worldLiquid,
      bedHeightM: bedFn,
    }, local, windBeltsOfWorld, stormTracks);
    // source: OURS, a place as wide as a cell seen from orbit lies in the mean half its width from any shore within it, or one island under its middle would still the whole cell and leave a dark square in the glint
    return { fetchM: kind === 'none' ? Math.max(fetchM, 0.5 * footprintM) : fetchM, swell };
  };

  let cachedWave: ReturnType<typeof waterWavesAt> | undefined;
  let swellSource: 'active-storm-tracks' | 'climate' | undefined;
  let waveHeightKnown: number | undefined;
  let surfaceDepthM: number;
  if (farAboveSwash) {
    waveHeightKnown = 0;
    surfaceDepthM = 0;
  } else if (deepAndUnresolved) {
    waveHeightKnown = 0;
    surfaceDepthM = stillDepthM;
    swellSource = stormTracks ? 'active-storm-tracks' : 'climate';
  } else {
    const { fetchM, swell } = readWaveInputs(
      pool.hasPool ? 'pool' : inland.kind,
      pool.hasPool ? 4 : inland.distanceToEdgeM,
      inland.kind !== 'none' || pool.hasPool,
    );
    if (!swell.ok) return failed({ kind: 'surface-forcing', cause: swell.error });
    swellSource = swell.value.source;
    cachedWave = computeWave(fetchM, swell.value.trains);
    const oscSurfaceM = effectiveStillM + (cachedWave.heightM - cachedWave.swashDepthM);
    surfaceDepthM = Math.max(0, oscSurfaceM - effectiveBedM) + cachedWave.swashDepthM;
  }

  const getWave = () => {
    if (cachedWave) return cachedWave;
    if (farAboveSwash) return cachedWave = computeWave(0, []);
    const { fetchM, swell } = readWaveInputs('none', inland.distanceToEdgeM, false);
    return cachedWave = computeWave(fetchM, swell.ok ? swell.value.trains : []);
  };

  const freeSurfaceM = effectiveBedM + surfaceDepthM;
  const surfacePresent = surfaceDepthM > 1e-5;

  let bodyKind: WaterBodyKind = 'none';
  if (surfacePresent) {
    if (pool.hasPool || inland.kind === 'pool' && inlandSurface) bodyKind = 'pool';
    else if (inland.kind === 'river' && inlandSurface) bodyKind = 'river';
    else if ((inland.kind === 'lake' || inland.kind === 'closed-sea') && inlandSurface) bodyKind = 'lake';
    else bodyKind = 'sea';
  } else if (resolved.includeGroundWater && worldLiquid.kind !== 'lava' && world.waterShare > 0 && climate.rainMYr > 0.03) {
    bodyKind = 'ground-water';
  }

  const aquiferDepthM = bodyKind === 'ground-water'
    ? Math.max(0.4, 18 * sat(climate.rainMYr / 0.8) * smooth(0.8, 0.05, gradMag))
    : 0;
  const present = surfacePresent || bodyKind === 'ground-water';
  const effectiveDepthM = surfacePresent ? surfaceDepthM : aquiferDepthM;
  const actualSurfaceM = surfacePresent ? freeSurfaceM : effectiveBedM;

  const localLiquidRecord = (inland.kind === 'closed-sea' && inland.salty) || refSalt >= 80
    ? LIQUID_RECORDS.brine
    : worldLiquid;

  const surfaceLiquidWarmthK = surfacePresent
    ? Math.max(freezingWarmthK(localLiquidRecord, refSalt), inland.spring?.warmthK ?? climate.warmthK)
    : climate.warmthK;

  const riverFreshShare = bodyKind === 'river' || bodyKind === 'lake' ? 1 : riverInfluenceShare;
  let cachedColumn: ReturnType<typeof depthColumnAt> | undefined;
  const getColumn = () => {
    if (cachedColumn) return cachedColumn;
    const starInfo = illuminationAt(world, dir, momentNow);
    const oxygenGasShare = world.gases?.o2 ?? 0;
    const { coastMS, equatorMS } = upwellingAt(dir[2], climate.currentWarmingK, climate.windEastMS, surfaceLiquidWarmthK);
    const matter = inland.spring?.matter ?? world.matter ?? openWaterMatter(
      localLiquidRecord, surfaceLiquidWarmthK, oxygenGasShare,
      world.haze ?? 0.1, world.hazeKind, effectiveDepthM, riverInfluenceShare, bodyKind === 'sea' ? coastMS + equatorMS : 0,
    );
    return cachedColumn = depthColumnAt({
      seed: world.seed,
      dir,
      liquid: localLiquidRecord,
      matter,
      totalDepthM: surfacePresent ? surfaceDepthM : 0,
      queryDepthM: surfacePresent ? subDepthM : 0,
      surfacePressurePa: world.pressurePa,
      surfaceWarmthK: surfaceLiquidWarmthK,
      surfaceSaltGKg: refSalt,
      surfacePh: basePh,
      hasOxygen: oxygenGasShare > 0.005 || (world.oxygenMgKg ?? 0) > 0.5,
      riverFreshShare,
      gravityMS2: world.gravityMS2,
      windSpeedMS,
      dayS: world.dayS,
      lockedToStar,
      starWarmthK: starInfo.starWarmthK,
      starFluxWm2: starInfo.starFluxWm2,
      starCosineZenith: starInfo.starCosineZenith,
      iceThicknessM: surfacePresent ? ice.thicknessM : 0,
      iceLightTransmissionShare: surfacePresent ? ice.lightTransmissionShare : 0,
      bodyKind,
      shelterShare: sat(0.2 + 1.8 * gradMag + 0.5 * climate.inlandShare),
      imaginedLife: !!world.imaginedLife,
      crust,
    }, momentNow);
  };

  let cachedCurrent: ReturnType<typeof currentAt> | undefined;
  const getCurrent = () => {
    if (cachedCurrent) return cachedCurrent;
    if (surfacePresent) {
      const column = getColumn();
      const climatePlusE = climateFn(dirPlusE);
      const climateMinusE = climateFn(dirMinusE);
      const climatePlusN = climateFn(dirPlusN);
      const climateMinusN = climateFn(dirMinusN);
      const warmthGradE = (climatePlusE.warmthK - climateMinusE.warmthK) / (2 * gradStepM);
      const warmthGradN = (climatePlusN.warmthK - climateMinusN.warmthK) / (2 * gradStepM);
      const evapFactor = (c: LocalClimateSample) => 0.03 * Math.exp(0.04 * clamp(c.warmthK - 288, -30, 20)) - 0.04 * c.rainMYr;
      const saltGradE = refSalt * (evapFactor(climatePlusE) - evapFactor(climateMinusE)) / (2 * gradStepM);
      const saltGradN = refSalt * (evapFactor(climatePlusN) - evapFactor(climateMinusN)) / (2 * gradStepM);

      const strait = bodyKind === 'sea' && surfaceDepthM > 2 && surfaceDepthM < 1800
        ? measureStrait(dir, world.radiusM, effectiveStillM, bedFn)
        : { constriction: 1, axisEast: 1, axisNorth: 0 };

      return cachedCurrent = currentAt(dir, {
        seed: world.seed,
        radiusM: world.radiusM,
        gravityMS2: world.gravityMS2,
        dayS: world.dayS,
        airDensityKgM3: airDensity,
        liquid: localLiquidRecord,
        liquidDensityKgM3: column.densityKgM3,
        totalDepthM: surfaceDepthM,
        queryDepthM: subDepthM,
        windEastMS: climate.windEastMS,
        windNorthMS: climate.windNorthMS,
        warmthK: column.warmthK,
        warmthGradEastPerM: warmthGradE,
        warmthGradNorthPerM: warmthGradN,
        saltGKg: column.saltGKg,
        saltGradEastPerM: saltGradE,
        saltGradNorthPerM: saltGradN,
        climateGyreWarmingK: climate.currentWarmingK,
        bedGradEast,
        bedGradNorth,
        straitConstriction: strait.constriction,
        straitAxisEast: strait.axisEast,
        straitAxisNorth: strait.axisNorth,
        iceCoverShare: ice.coverShare,
        tide: lvl.tide,
        inland: pool.hasPool ? { ...inland, kind: 'pool' } : inland,
      });
    }
    if (bodyKind === 'ground-water') {
      return cachedCurrent = groundFlowAt(dir, gradStepM, [
        waterTableHeightM(bedPlusE, lvl.seaStillLevelM, climateFn(dirPlusE), NO_INLAND),
        waterTableHeightM(bedMinusE, lvl.seaStillLevelM, climateFn(dirMinusE), NO_INLAND),
        waterTableHeightM(bedPlusN, lvl.seaStillLevelM, climateFn(dirPlusN), NO_INLAND),
        waterTableHeightM(bedMinusN, lvl.seaStillLevelM, climateFn(dirMinusN), NO_INLAND),
      ]);
    }
    return cachedCurrent = STILL_CURRENT;
  };

  const isSeaCoast = bodyKind === 'sea' && climate.inlandShare > 0.08 && climate.inlandShare < 0.92;
  let cachedWays: ReturnType<typeof waysWaterAt> | undefined;
  let cachedParticles: ReturnType<typeof particlesWaterAt> | undefined;
  let cachedSound: ReturnType<typeof soundWaterAt> | undefined;
  let cachedHarbour: ReturnType<typeof harbourAt> | undefined;

  const surfaceSalt = bodyKind === 'ground-water'
    ? Math.min(2.5, 0.15 + 0.4 * sat(1 - climate.rainMYr))
    : !surfacePresent
      ? 0
      : subDepthM === 0
        ? Math.max(0, refSalt * (1 - 0.85 * riverFreshShare))
        : undefined;

  return succeeded({
    present,
    surfacePresent,
    bodyKind,
    liquid: present ? localLiquidRecord.kind : null,
    liquidRecord: present ? localLiquidRecord : null,
    bedHeightM: effectiveBedM,
    stillLevelM: effectiveStillM,
    surfaceLevelM: actualSurfaceM,
    depthM: effectiveDepthM,
    ...(bodyKind === 'sea' && swellSource && { swellSource }),
    waterTableM: lvl.waterTableM,
    aquiferDepthM,
    get flowEastMS() { return getCurrent().eastMS; },
    get flowNorthMS() { return getCurrent().northMS; },
    get flowUpMS() { return getCurrent().upMS; },
    get flowSpeedMS() { return getCurrent().speedMS; },
    get flowVectorBodyMS() { return getCurrent().vectorBodyMS; },
    ...(inland.kind === 'river' && { riverPlace: inland.riverPlace, riverDischargeM3S: inland.dischargeM3S }),
    get warmthK() { return surfacePresent ? getColumn().warmthK : climate.warmthK; },
    get saltGKg() { return surfaceSalt ?? getColumn().saltGKg; },
    get clearnessM() { return surfacePresent ? getColumn().optics.clearnessM : 0; },
    iceThicknessM: surfacePresent ? ice.thicknessM : 0,
    iceCoverShare: surfacePresent ? ice.coverShare : 0,
    ice,
    level: lvl,
    get current() { return getCurrent(); },
    get wave() { return getWave(); },
    get column() { return getColumn(); },
    get ways() {
      const current = getCurrent();
      return cachedWays ??= waysWaterAt(
        present, bodyKind, localLiquidRecord,
        surfacePresent ? surfaceDepthM : 0, surfacePresent ? ice.thicknessM : 0,
        surfacePresent ? ice.coverShare : 0, current.surfaceEastMS, current.surfaceNorthMS,
      );
    },
    get particles() {
      const column = getColumn();
      return cachedParticles ??= particlesWaterAt(surfacePresent, localLiquidRecord, column.densityKgM3, windSpeedMS, getWave(), column.vent.strength);
    },
    get sound() {
      const column = getColumn();
      return cachedSound ??= soundWaterAt(
        surfacePresent, column.densityKgM3, world.pressurePa, world.gravityMS2,
        surfacePresent ? surfaceDepthM : 0, getCurrent().speedMS, surfacePresent ? ice.coverShare : 0, getWave(),
      );
    },
    get harbour() {
      return cachedHarbour ??= harbourAt(
        isSeaCoast, surfacePresent ? surfaceDepthM : 0, climate.inlandShare, getWave().significantHeightM,
        lvl.tide.equilibriumRangeM, effectiveStillM, surfacePresent ? ice.coverShare : 0,
        riverInfluenceShare, climate.rainMYr,
      );
    },
    get happening() {
      return waterHappeningAt(lvl.stormSurgeM, lvl.floodOffsetM, tideScheduleAt(world.system, world.bodyId, dir, momentNow), climate.rainMYr);
    },
    get why() {
      return !present
        ? `Dry ground at ${bedHereM.toFixed(1)} m above still level ${effectiveStillM.toFixed(1)} m`
        : bodyKind === 'ground-water'
          ? `Aquifer table at ${lvl.waterTableM.toFixed(1)} m (${(effectiveBedM - lvl.waterTableM).toFixed(1)} m below ground)`
          : `${bodyKind} of ${localLiquidRecord.id} (${surfaceDepthM.toFixed(2)} m deep, tide ${lvl.tide.heightM.toFixed(2)} m, wave ${(waveHeightKnown ?? getWave().heightM).toFixed(2)} m, zone ${getColumn().zone})`;
    },
  });
}
