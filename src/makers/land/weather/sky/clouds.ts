import { flowingSky } from './flow';
import {
  clamp01,
  clampValue,
  depthScaleRatio,
  dryLapseRateKM,
  lerpValue,
  moistLapseRateKM,
  saturationMixingRatio,
  smoothRange,
} from '../math';
import {
  specificGasConstant,
  WATER_VAPOUR,
  type ClimateMeanSample,
  type WeatherWorld,
} from '../records';
import {
  classifyHeapsName,
  classifySheetName,
  classifyStormName,
  type CloudCause,
  type CloudHeaps,
  type CloudLayer,
  type ColumnProfileInput,
  type SkyDiagnosis,
  type StormCloud,
} from './cloud-kinds';
import { finishSkyDiagnosis, readProfile } from './precip';

function stabilityN2(world: WeatherWorld, col: ColumnProfileInput, altitudeM: number, halfSpanM: number): number {
  const tLow = readProfile(col.heightsM, col.temperatureK, Math.max(0, altitudeM - halfSpanM));
  const tHigh = readProfile(col.heightsM, col.temperatureK, altitudeM + halfSpanM);
  const tMid = readProfile(col.heightsM, col.temperatureK, altitudeM);
  const dTdz = (tHigh - tLow) / Math.max(2 * halfSpanM, 10);
  return (world.gravityMS2 / Math.max(tMid, 30)) * (dTdz + dryLapseRateKM(world));
}

function shearMag(col: ColumnProfileInput, altitudeM: number, halfSpanM: number): number {
  const du = readProfile(col.heightsM, col.windEastMS, altitudeM + halfSpanM)
    - readProfile(col.heightsM, col.windEastMS, Math.max(0, altitudeM - halfSpanM));
  const dv = readProfile(col.heightsM, col.windNorthMS, altitudeM + halfSpanM)
    - readProfile(col.heightsM, col.windNorthMS, Math.max(0, altitudeM - halfSpanM));
  return Math.hypot(du, dv) / Math.max(2 * halfSpanM, 10);
}

function vapourLoadRelative(world: WeatherWorld, col: ColumnProfileInput, altitudeM: number): number {
  const t = readProfile(col.heightsM, col.temperatureK, altitudeM);
  const p = readProfile(col.heightsM, col.pressurePa, altitudeM);
  const qs = saturationMixingRatio(world, t, p);
  const rho = p / (specificGasConstant(world) * Math.max(t, 25));
  return ((qs * rho) / 0.0094) * Math.min(WATER_VAPOUR.liquidDensityKgM3 / world.vapour.liquidDensityKgM3, 3);
}

const MICROMETRES_TO_PER_KM = 1e9;
export function extinctionPerKm(massKgM3: number, radiusUm: number, densityKgM3: number): number {
  // source: large-particle limit, extinction efficiency 2: 3 LWC / (2 density radius)
  return 1.5 * massKgM3 * MICROMETRES_TO_PER_KM / (radiusUm * densityKgM3);
}

function liquidExtinctionPerKm(
  world: WeatherWorld,
  col: ColumnProfileInput,
  altitudeM: number,
  thicknessM: number,
  dropRadiusUm: number,
): number {
  // source: adiabatic liquid water content with 0.66 entrainment factor (whole-weather kinds.rs)
  const t = readProfile(col.heightsM, col.temperatureK, altitudeM);
  const p = readProfile(col.heightsM, col.pressurePa, altitudeM);
  const gammaDiff = dryLapseRateKM(world) - moistLapseRateKM(world, t, p);
  const dqDz = (gammaDiff * world.heatCapacityJKgK) / world.vapour.latentHeatJKg;
  const rho = p / (specificGasConstant(world) * Math.max(t, 25));
  const lwcKgM3 = 0.66 * dqDz * thicknessM * rho;
  return clampValue(extinctionPerKm(lwcKgM3, dropRadiusUm, world.vapour.liquidDensityKgM3), 0, 90);
}

function iceExtinctionPerKm(world: WeatherWorld, temperatureK: number, pressurePa: number): number {
  const qs = saturationMixingRatio(world, temperatureK, pressurePa);
  const rho = pressurePa / (specificGasConstant(world) * Math.max(temperatureK, 25));
  // source: cirrus crystal effective radius ~40 um (whole-weather kinds.rs)
  return clampValue(extinctionPerKm(0.05 * qs * rho, 40, 1000), 0.02, 6);
}

function buildMoistureLayer(
  world: WeatherWorld,
  col: ColumnProfileInput,
  damp: number,
  baseM: number,
  topM: number,
  liftedShare: number,
  cause: CloudCause,
  depthScale: number,
): CloudLayer {
  const midM = 0.5 * (baseM + topM);
  const t = readProfile(col.heightsM, col.temperatureK, midM);
  const p = readProfile(col.heightsM, col.pressurePa, midM);
  const tempOverFreeze = t - world.vapour.triplePointK;
  const iceShare = smoothRange(-19, -33, tempOverFreeze);
  const thickM = Math.max(topM - baseM, 60);
  const n2 = stabilityN2(world, col, midM, 300 * depthScale);
  const shear = shearMag(col, midM, 350 * depthScale);
  const richardson = n2 / Math.max(shear * shear, 1e-8);

  const turnover = Math.max(
    (1 - liftedShare) * smoothRange(1.1e-4, 0.4e-4, Math.max(0, n2) * 0.5),
    (1 - liftedShare) * 0.55,
  );
  const aboveN2 = stabilityN2(world, col, topM + 350 * depthScale, 300 * depthScale);
  const moistN2 = (world.gravityMS2 / Math.max(t, 30)) * (dryLapseRateKM(world) - moistLapseRateKM(world, t, p));
  const turrets = smoothRange(1.25, 0.88, aboveN2 / Math.max(moistN2, 1e-6)) * (1 - liftedShare);
  const cellWidthM = clampValue(3.1 * Math.min(thickM, 550 * depthScale), 100, 2400) * lerpValue(1, 0.55, iceShare);

  const underRh = readProfile(col.heightsM, col.relativeHumidity, Math.max(0, baseM - 500 * depthScale));
  const coldDrop = smoothRange(-6, -14, tempOverFreeze);
  const virgaDepthM = coldDrop * lerpValue(100, 1900, smoothRange(0.3, 0.85, underRh))
    * Math.max(smoothRange(100, 450, thickM / depthScale), 0.75 * iceShare) * depthScale;
  const rolls = smoothRange(0.0016, 0.005, shear) * (1 - 0.5 * turrets);
  const cover = smoothRange(0.76, 1.05, damp);
  const sinkMS = readProfile(col.heightsM, col.verticalWindMS, midM);
  const holes = (1 - liftedShare) * (1 - iceShare)
    * smoothRange(-0.002, -0.015, sinkMS) * smoothRange(0.4, 0.75, cover) * (1 - rolls);
  const ext = lerpValue(
    Math.max(
      liquidExtinctionPerKm(world, col, baseM, 0.55 * thickM, 8),
      6 * smoothRange(0.002, 0.02, vapourLoadRelative(world, col, baseM)),
    ),
    iceExtinctionPerKm(world, t, p) * lerpValue(1, 1.7, smoothRange(500, 3000, thickM)),
    iceShare,
  );
  const wavelengthM = clampValue(2160 * depthScale * clampValue(shear / 0.012, 0.4, 1.5), 600, 6000);
  const billowHeightM = richardson < 0.55 && thickM > 60
    ? 0.34 * wavelengthM
      * smoothRange(0.55, 0.22, richardson)
    : 0;
  const cavumPits = (1 - iceShare) * smoothRange(-11, -16, tempOverFreeze)
    * smoothRange(0.55, 0.9, cover) * smoothRange(700, 350, thickM / depthScale) * (1 - liftedShare);

  const belowMS = (values: Float64Array) => readProfile(col.heightsM, values, baseM - 800 * depthScale)
    - readProfile(col.heightsM, values, midM);
  const partial: Omit<CloudLayer, 'kindName'> = {
    structure: { lifted: liftedShare, shearPerS: shear, depthScale, wavelengthM: billowHeightM > 0 ? wavelengthM : 0,
      belowEastMS: belowMS(col.windEastMS), belowNorthMS: belowMS(col.windNorthMS) },
    baseM,
    topM,
    cover,
    extinctionPerKm: ext,
    iceShare,
    cellWidthM,
    lumpiness: clamp01(turnover * (1 - 0.45 * iceShare)),
    rolls,
    turrets,
    fray: Math.max(lerpValue(0.25, 0.8, smoothRange(0.8, 0.35, underRh)), 0.7 * iceShare),
    virgaDepthM,
    holes,
    billowHeightM,
    cavumPits,
    driftEastMS: readProfile(col.heightsM, col.windEastMS, midM),
    driftNorthMS: readProfile(col.heightsM, col.windNorthMS, midM),
    cause,
  };
  return { ...partial, kindName: classifySheetName(partial, depthScale) };
}

export function diagnoseSky(
  world: WeatherWorld,
  col: ColumnProfileInput,
  climate: ClimateMeanSample,
  rainShare: number,
): SkyDiagnosis {
  const depthScale = clampValue(depthScaleRatio(world), 0.4, 6);
  const sheets: CloudLayer[] = [];
  const lclM = col.lift.lclM > 0 ? col.lift.lclM : 99000;
  const leeFactor = 1 - 0.85 * clamp01(-climate.upwindSlope * 1.4);
  const upliftBoost = Math.max(0, climate.upwindSlope) * 0.45;

  const nearTopRh = Math.max(
    readProfile(col.heightsM, col.relativeHumidity, col.mixedDepthM * 0.95),
    readProfile(col.heightsM, col.relativeHumidity, col.mixedDepthM * 0.8),
  );
  const sheetBaseM = Math.min(lclM, col.mixedDepthM);
  const capped = smoothRange(1.5, 5.0, col.inversionJumpK);
  const deckRaw = smoothRange(0.92, 1.04, nearTopRh + 0.14 * upliftBoost)
    * smoothRange(30 * depthScale, 140 * depthScale, col.mixedDepthM - sheetBaseM)
    * lerpValue(0.55, 1.0, capped);
  const deckCover = clamp01(
    (0.55 * deckRaw + 0.45 * climate.meanDecksCover * (1 + 0.45 * col.frontalLift - 0.45 * col.anticycloneCalm)) * leeFactor,
  );
  if (deckCover > 0.04 && sheetBaseM < 3000 * depthScale) {
    const thickM = clampValue(Math.max(col.mixedDepthM - sheetBaseM, 180 * depthScale), 80, 1300 * depthScale);
    const windAtFoot = Math.hypot(
      readProfile(col.heightsM, col.windEastMS, sheetBaseM),
      readProfile(col.heightsM, col.windNorthMS, sheetBaseM),
    );
    const plain = smoothRange(420 * depthScale, 140 * depthScale, sheetBaseM)
      * smoothRange(550 * depthScale, 200 * depthScale, thickM);
    const radiusUm = 9;
    const deckPartial: Omit<CloudLayer, 'kindName'> = {
      radiusUm,
      baseM: sheetBaseM,
      topM: sheetBaseM + thickM,
      cover: deckCover,
      extinctionPerKm: Math.max(
        liquidExtinctionPerKm(world, col, sheetBaseM, 0.6 * thickM, radiusUm),
        8 * smoothRange(0.004, 0.05, vapourLoadRelative(world, col, sheetBaseM)),
      ),
      iceShare: 0,
      cellWidthM: clampValue(3.4 * thickM, 350, 5000),
      lumpiness: 1 - plain,
      rolls: smoothRange(6, 13, windAtFoot) * (1 - plain),
      turrets: 0.25 * smoothRange(0, 40, col.lift.capeJKg),
      fray: lerpValue(0.25, 0.75, plain),
      virgaDepthM: 0,
      holes: 0,
      billowHeightM: 0,
      cavumPits: 0,
      driftEastMS: readProfile(col.heightsM, col.windEastMS, sheetBaseM),
      driftNorthMS: readProfile(col.heightsM, col.windNorthMS, sheetBaseM),
      cause: 'subsidence-deck',
    };
    sheets.push({ ...deckPartial, kindName: classifySheetName(deckPartial, depthScale) });
  }

  const liveFlux = Math.max(0, 0.55 * Math.max(0, col.previousHeatFluxWM2) + 0.45 * Math.max(0, col.sensibleHeatFluxWM2));
  const overshoot = (col.mixedDepthM * 1.18 - lclM) / (1000 * depthScale);
  const force = smoothRange(-0.08, 0.35, overshoot) * smoothRange(10, 85, liveFlux);
  const floatM = col.lift.equilibriumM > lclM ? col.lift.equilibriumM - lclM : 0;
  const freeConvect = col.lift.capeJKg > 25 && col.lift.cinJKg < 15 + 0.12 * liveFlux + 70 * col.coldFrontProximity;
  let heapDepthM = Math.max(
    (100 + 550 * Math.max(0, overshoot)) * depthScale,
    freeConvect ? 0.72 * floatM : 0.32 * Math.min(floatM, 1200 * depthScale),
  );
  if (col.inversionLidM > lclM) {
    heapDepthM = lerpValue(heapDepthM, Math.min(heapDepthM, col.inversionLidM - lclM + 180 * depthScale), smoothRange(1, 6, col.inversionJumpK));
  }
  const vapourFactor = smoothRange(0.004, 0.05, vapourLoadRelative(world, col, Math.min(lclM, 6000 * depthScale)));
  const heapCoverRaw = vapourFactor * force
    * (0.14 + 0.42 * smoothRange(0.5, 0.9, readProfile(col.heightsM, col.relativeHumidity, Math.min(lclM, col.mixedDepthM))))
    * (1 - 0.6 * deckCover);
  const heapCover = clamp01(
    (0.55 * heapCoverRaw + 0.45 * climate.meanHeapsCover * (0.65 + 0.7 * smoothRange(0, 120, liveFlux)) * (1 - 0.5 * col.anticycloneCalm)) * leeFactor,
  );
  const torn = smoothRange(6, 13, col.surfaceWindMS) * smoothRange(600 * depthScale, 250 * depthScale, heapDepthM);
  const heaps: CloudHeaps = heapCover > 0.02 && lclM < 6000 * depthScale
    ? {
      baseM: lclM,
      depthM: Math.min(heapDepthM, 5500 * depthScale),
      cover: heapCover,
      halfWidthM: Math.min(0.3 * Math.min(lclM, 2200 * depthScale) + 0.26 * heapDepthM, 1700 * depthScale),
      vigour: smoothRange(-0.6, 0.6, (col.sensibleHeatFluxWM2 + 25) / (col.previousHeatFluxWM2 + 20) - 0.75),
      streetAlignment: smoothRange(5, 11, col.surfaceWindMS) * smoothRange(800, 160, col.lift.capeJKg),
      torn,
      kindName: classifyHeapsName(Math.min(heapDepthM, 5500 * depthScale), torn, depthScale),
    }
    : { baseM: 0, depthM: 0, cover: 0, halfWidthM: 0, vigour: 0, streetAlignment: 0, torn: 0, kindName: 'Clear' };

  const stormTrigger = smoothRange(110, 850, col.lift.capeJKg)
    * smoothRange(3000 * depthScale, 5500 * depthScale, col.lift.equilibriumM - lclM)
    * smoothRange(0, 1, (12 + 0.25 * liveFlux + 130 * col.coldFrontProximity + 50 * col.tropicalWetness - col.lift.cinJKg) / 40);
  const stormIntensity = clamp01(stormTrigger * vapourFactor * Math.max(smoothRange(20, 130, liveFlux), col.coldFrontProximity, col.tropicalWetness));
  let storm: StormCloud = {
    intensity: 0, baseM: 0, topM: 0, coreHalfWidthM: 0, updraughtMS: 0, shear6kmMS: 0,
    rotation: 0, gustFrontMS: 0, shelfCloud: 0, rollCloud: 0, mammatus: 0, wallCloud: 0,
    funnelCloud: 0, pileusCap: 0, anvilShare: 0, anvilReachM: 0, rainRateMmH: 0, hailIndex: 0,
    flashRatePerKm2H: 0, kindName: 'Clear',
  };
  if (stormIntensity > 0.04) {
    const updraughtMS = 0.55 * Math.sqrt(Math.max(2 * col.lift.capeJKg, 1));
    const du6 = readProfile(col.heightsM, col.windEastMS, 6000 * depthScale) - col.windEastMS[0]!;
    const dv6 = readProfile(col.heightsM, col.windNorthMS, 6000 * depthScale) - col.windNorthMS[0]!;
    const shear6kmMS = Math.hypot(du6, dv6);
    const rotation = smoothRange(14, 26, shear6kmMS) * smoothRange(700, 1800, col.lift.capeJKg);
    const dryMid = 1 - readProfile(col.heightsM, col.relativeHumidity, 4000 * depthScale);
    const gustFrontMS = 26 * stormIntensity * (0.35 + dryMid) * Math.max(0.25, smoothRange(300, 2200, col.lift.capeJKg));
    const topM = Math.min(col.lift.equilibriumM + 0.1 * updraughtMS * updraughtMS, col.tropopauseM + 1500 * depthScale);
    const anvilShare = col.lift.freezingLevelM > 0
      ? smoothRange(0, 1200 * depthScale, col.lift.equilibriumM - Math.max(col.lift.glaciationLevelM, col.lift.freezingLevelM + 1000 * depthScale))
      : 0;
    const anvilWind = Math.hypot(
      readProfile(col.heightsM, col.windEastMS, 0.92 * col.lift.equilibriumM),
      readProfile(col.heightsM, col.windNorthMS, 0.92 * col.lift.equilibriumM),
    );
    const belowAnvilRh = readProfile(col.heightsM, col.relativeHumidity, 0.72 * col.lift.equilibriumM);
    const shelfCloud = smoothRange(12, 20, gustFrontMS) * smoothRange(0.55, 0.8, col.relativeHumidity[0]!);
    const rollCloud = smoothRange(9, 15, gustFrontMS) * (col.nightChillK > 1.2 || col.inversionJumpK > 3 ? 1 - shelfCloud : 0);
    const mammatus = anvilShare * smoothRange(0.65, 0.35, belowAnvilRh) * smoothRange(500, 1600, col.lift.capeJKg);
    const wallCloud = rotation * smoothRange(1600 * depthScale, 800 * depthScale, lclM);
    const funnelCloud = wallCloud * smoothRange(1500, 2600, col.lift.capeJKg) * smoothRange(16, 28, shear6kmMS);
    const pileusCap = smoothRange(0.7, 0.92, readProfile(col.heightsM, col.relativeHumidity, lclM + 0.55 * (topM - lclM))) * smoothRange(8, 20, updraughtMS);
    const rho0 = col.pressurePa[0]! / (specificGasConstant(world) * Math.max(col.temperatureK[0]!, 30));
    const qsBase = saturationMixingRatio(world, col.lift.baseTemperatureK, readProfile(col.heightsM, col.pressurePa, lclM));
    const stormRain = Math.min(180, 14 * stormIntensity * Math.log(1 + col.lift.capeJKg / 300) * clampValue((qsBase / 0.012) * (rho0 / 1.2), 0, 6));
    const hailIndex = smoothRange(18, 34, updraughtMS) * smoothRange(5200 * depthScale, 2800 * depthScale, col.lift.freezingLevelM);
    // source: Price & Rind (1992) fifth-power convective cloud-top lightning scaling; whole-weather kinds.rs
    const flashRatePerKm2H = 2.0 * stormIntensity * (updraughtMS / 20) ** 2 * anvilShare;
    const partialStorm: Omit<StormCloud, 'kindName'> = {
      intensity: stormIntensity,
      baseM: lclM,
      topM,
      coreHalfWidthM: clampValue(0.24 * (topM - lclM), 800, 4200),
      updraughtMS,
      shear6kmMS,
      rotation,
      gustFrontMS,
      shelfCloud,
      rollCloud,
      mammatus,
      wallCloud,
      funnelCloud,
      pileusCap,
      anvilShare,
      anvilReachM: anvilWind * 1900 + 8000,
      rainRateMmH: stormRain,
      hailIndex,
      flashRatePerKm2H,
    };
    storm = { ...partialStorm, kindName: classifyStormName(partialStorm) };
  }

  let frontalRainMmH = 0;
  if (col.frontalLift > 0.03) {
    const baseM = col.frontalBaseM;
    const topM = Math.max(col.frontalTopM, baseM + 400);
    sheets.push(buildMoistureLayer(world, col, 0.80 + 0.25 * col.frontalLift, baseM, topM, 1.0, 'front', depthScale));
    const thickM = topM - baseM;
    const vapourScale = clampValue(vapourLoadRelative(world, col, 1500 * depthScale), 0, 5);
    frontalRainMmH = 4.5 * col.frontalLift
      * smoothRange(2400 * depthScale, 6000 * depthScale, thickM)
      * smoothRange(3400 * depthScale, 1000 * depthScale, baseM)
      * Math.min(Math.sqrt(vapourScale), vapourScale * 4)
      * smoothRange(0.002, 0.05, vapourScale);
    if (frontalRainMmH > 0.1) {
      const scudPartial: Omit<CloudLayer, 'kindName'> = {
        baseM: 220 * depthScale,
        topM: 420 * depthScale,
        cover: 0.45 * smoothRange(0.1, 1.5, frontalRainMmH),
        extinctionPerKm: 14,
        iceShare: 0,
        cellWidthM: 700,
        lumpiness: 0.6,
        rolls: 0.2,
        turrets: 0,
        fray: 1,
        virgaDepthM: 0,
        holes: 0,
        billowHeightM: 0,
        cavumPits: 0,
        driftEastMS: col.windEastMS[0]!,
        driftNorthMS: col.windNorthMS[0]!,
        cause: 'rain-scud',
      };
      sheets.push({ ...scudPartial, kindName: classifySheetName(scudPartial, depthScale) });
    }
  }

  if (smoothRange(0.76, 1.05, col.midMoisture) > 0.03 && col.midBaseM > col.mixedDepthM + 200) {
    sheets.push(buildMoistureLayer(world, col, col.midMoisture, col.midBaseM, col.midBaseM + col.midDepthM, 0.25, 'mid-moisture', depthScale));
  }
  const highCoverTarget = clamp01(
    0.55 * smoothRange(0.72, 1.04, col.highMoisture)
      + 0.45 * climate.meanHighCover * (1 + 0.4 * col.frontalLift - 0.35 * col.anticycloneCalm),
  );
  if (highCoverTarget > 0.03) {
    const highSheet = buildMoistureLayer(world, col, lerpValue(0.76, 1.05, highCoverTarget), col.highBaseM, col.highBaseM + col.highDepthM, 0.35, 'high-ice', depthScale);
    sheets.push({ ...highSheet, cover: highCoverTarget });
  }

  if (col.ridgeWaveAmpM > 120 && climate.ridgeHeightM > 200) {
    const waveBaseM = climate.ridgeHeightM * 0.95 + 400 * depthScale;
    const waveRh = readProfile(col.heightsM, col.relativeHumidity, waveBaseM);
    if (waveRh > 0.62) {
      const waveT = readProfile(col.heightsM, col.temperatureK, waveBaseM);
      const waveIce = smoothRange(-30, -40, waveT - world.vapour.triplePointK);
      const wavePartial: Omit<CloudLayer, 'kindName'> = {
        baseM: waveBaseM,
        topM: waveBaseM + 550 * depthScale,
        cover: smoothRange(0.62, 0.88, waveRh),
        extinctionPerKm: lerpValue(14, 3, waveIce),
        iceShare: waveIce,
        cellWidthM: col.ridgeWavelengthM,
        wave: { eastMS: readProfile(col.heightsM, col.windEastMS, waveBaseM),
          northMS: readProfile(col.heightsM, col.windNorthMS, waveBaseM) },
        lumpiness: 0.1,
        rolls: 0.8,
        turrets: 0,
        fray: 0.15,
        virgaDepthM: 0,
        holes: 0,
        billowHeightM: 0,
        cavumPits: 0,
        driftEastMS: 0,
        driftNorthMS: 0,
        cause: 'orographic-wave',
      };
      sheets.push({ ...wavePartial, kindName: classifySheetName(wavePartial, depthScale) });
    }
  }

  return flowingSky(world, col, finishSkyDiagnosis(world, col, climate, rainShare, depthScale, lclM, sheetBaseM, deckCover, frontalRainMmH, sheets, heaps, storm));
}
