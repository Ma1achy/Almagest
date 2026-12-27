import { sunHeightAt } from '../../land/climate';
import type { Vector3 } from '../../../core/light/sunlight';
import { phase, rate, steps, window, type Moment } from '../../../universe/time/clock';
import { giantVortexCenterAt } from '../giants';
import {
  clamp01,
  clampValue,
  dot3,
  drawUnit,
  eastNorthToTangent,
  greatCircleDistanceM,
  localEastNorth,
  scaleHeightM,
  smoothRange,
  transportOnSphere,
  windowSeed,
} from '../math';
import {
  hadleyEdgeRad,
  specificGasConstant,
  withAir,
  type ClimateMean,
  type GiantRecord,
  type WeatherWorld,
  starFluxWm2,
  spinDayS,
} from '../records';
import { failed, succeeded, type Result } from '../../../core/result';
import type { WeatherError } from '../faults';

export type StormKind =
  | 'extratropical-low'
  | 'anticyclone'
  | 'tropical-cyclone'
  | 'dust-storm'
  | 'giant-vortex';

export interface StormRecord {
  readonly id: string;
  readonly name: string;
  readonly kind: StormKind;
  readonly slot: number;
  readonly windowNumber: bigint;
  readonly birthMoment: Moment;
  readonly deathMoment: Moment;
  readonly ageShare: number;
  readonly centerDir: Vector3;
  readonly radiusM: number;
  readonly peakWindMS: number;
  readonly centralPressureAnomalyPa: number;
  readonly hemisphereSign: 1 | -1;
  readonly steeringEastMS: number;
  readonly steeringNorthMS: number;
  readonly frontStrength: number;
  readonly strength: number;
}

export interface FrontalGeometry {
  readonly warmFrontAheadM: number;
  readonly coldFrontBehindM: number;
  readonly warmSector: number;
  readonly warmFrontLift: number;
  readonly coldFrontLift: number;
  readonly frontalLift: number;
  readonly stormWeight: number;
}

export interface StormTrackPoint {
  readonly moment: Moment;
  readonly ageShare: number;
  readonly centerDir: Vector3;
  readonly peakWindMS: number;
  readonly centralPressureAnomalyPa: number;
}

// source: sine of the Earth's tilt, 23.44 degrees
const EARTH_SIN_TILT = 0.398;

const LEAD_SYLLABLES = [
  'Al', 'Bel', 'Cor', 'Dan', 'El', 'Fen', 'Gal', 'Hal', 'Ir', 'Jor', 'Kal', 'Lin',
  'Mar', 'Nor', 'Or', 'Pel', 'Quin', 'Ren', 'Sol', 'Tal', 'Ul', 'Val', 'Wen', 'Zor',
] as const;

const MID_SYLLABLES = [
  'a', 'e', 'i', 'o', 'an', 'en', 'ir', 'on', 'ar', 'el', 'is', 'or',
] as const;

const END_SYLLABLES = [
  'a', 'en', 'is', 'on', 'ra', 'us', 'ia', 'or', 'el', 'an', 'os', 'in',
] as const;

export function stormName(worldSeed: number, kind: StormKind, slot: number, windowNumber: bigint): string {
  const seed = windowSeed(worldSeed, `weather.name.${kind}`, windowNumber, slot);
  const first = LEAD_SYLLABLES[Math.floor(drawUnit(seed, 0) * LEAD_SYLLABLES.length)]!;
  const mid = MID_SYLLABLES[Math.floor(drawUnit(seed, 1) * MID_SYLLABLES.length)]!;
  const end = END_SYLLABLES[Math.floor(drawUnit(seed, 2) * END_SYLLABLES.length)]!;
  return drawUnit(seed, 3) < 0.45 ? `${first}${end}` : `${first}${mid}${end}`;
}

export function rossbyRadiusM(world: WeatherWorld): number {
  // source: Rossby deformation radius L_d = sqrt(R_d T) / f_45 (Holton; planet-wind weather.ts)
  const omega = (2 * Math.PI) / Math.max(spinDayS(world), 3600);
  const f45 = 2 * omega * Math.SQRT1_2;
  const cWave = Math.sqrt(specificGasConstant(world) * world.meanTemperatureK);
  return clampValue((cWave / Math.max(f45, 1e-6)) * 1.4, 2.5e5, 0.32 * world.radiusM);
}

function synopticLifeS(world: WeatherWorld): number {
  const dayScale = clampValue((spinDayS(world) / 86164) ** 0.15, 0.6, 2.5);
  // source: extratropical baroclinic cyclone lifetime ~7 days on Earth (whole-weather state.rs)
  return 7 * 86400 * dayScale;
}

function pairSlotCount(world: WeatherWorld): number {
  const rd = rossbyRadiusM(world);
  return clampValue(Math.round(0.14 * (world.radiusM / rd) ** 2), 3, 8);
}

function buildSynopticPair(
  world: WeatherWorld,
  climate: ClimateMean,
  moment: Moment,
  slot: number,
  hemi: 1 | -1,
  generationOffset: number,
): [low: StormRecord, high: StormRecord] | null {
  const lifeS = synopticLifeS(world);
  const lifeTicks = steps(lifeS);
  const pairs = pairSlotCount(world);
  const phaseFrac = ((slot * 3 + (hemi < 0 ? 1 : 0)) % (2 * pairs)) / (2 * pairs);
  const offsetTicks = steps(lifeS * (phaseFrac + generationOffset * 0.5));
  const win = window(moment, lifeTicks, offsetTicks);
  const age = win.share;
  const envelope = Math.sin(Math.PI * age) ** 0.85;
  if (envelope < 0.01) return null;

  const birthMoment = win.number * lifeTicks + offsetTicks;
  const deathMoment = birthMoment + lifeTicks;
  const slotKey = slot * 4 + (hemi < 0 ? 2 : 0) + generationOffset;
  const seed = windowSeed(world.seed, 'weather.synoptic', win.number, slotKey);
  const beltDeg = hadleyEdgeRad(world) * (180 / Math.PI);

  const season = sunHeightAt(world.sky, phase(birthMoment, rate(world.sky.yearS)) + world.sky.yearTurn0).sinDeclination / EARTH_SIN_TILT * hemi;
  const latBirthDeg = clampValue(
    beltDeg * 1.48 + 4.5 * season + 12 * (drawUnit(seed, 0) - 0.5),
    15,
    74,
  );
  const lonSlotDeg = (slot / pairs) * 360;
  const lonBirthDeg = lonSlotDeg + (360 / pairs) * (drawUnit(seed, 1) - 0.5);

  const latRad = hemi * latBirthDeg * (Math.PI / 180);
  const lonRad = lonBirthDeg * (Math.PI / 180);
  const birthDir: Vector3 = [Math.cos(latRad) * Math.cos(lonRad), Math.cos(latRad) * Math.sin(lonRad), Math.sin(latRad)];

  const baseClimate = climate.sampleAt(birthDir, birthMoment), way = world.sky.spinWay;
  const jetScale = clampValue((starFluxWm2(world) / 1361) ** 0.25 * (101325 / Math.max(world.surfacePressurePa, 500)) ** 0.12, 0.35, 2.5);
  const steeringEastMS = way * Math.max(4.5 * jetScale, way * baseClimate.meanWindEastMS + 6.5 * jetScale * (0.75 + 0.5 * drawUnit(seed, 2)));
  const steeringNorthMS = hemi * (1.2 + 1.4 * drawUnit(seed, 3)) * jetScale;
  const steeringVel = eastNorthToTangent(birthDir, steeringEastMS, steeringNorthMS);

  const centerLow = transportOnSphere(birthDir, steeringVel, age * lifeS, world.radiusM);

  const rd = rossbyRadiusM(world);
  const radiusM = rd * (0.75 + 0.45 * drawUnit(seed, 4));
  const intensityDraw = 0.65 + 0.7 * drawUnit(seed, 5);
  const peakWindMS = (10 + 11 * intensityDraw) * jetScale * envelope;
  const density = world.surfacePressurePa / (specificGasConstant(world) * world.meanTemperatureK);
  // source: cyclostrophic/geostrophic pressure drop ΔP ~ rho * V * f * R (Holton)
  const omega = (2 * Math.PI) / Math.max(spinDayS(world), 3600);
  const coriolis = Math.max(2 * omega * Math.abs(centerLow[2]), 3e-5);
  const pressureMagPa = clampValue(
    density * peakWindMS * coriolis * radiusM * 0.28,
    30,
    0.06 * world.surfacePressurePa,
  );

  const halfWaveLon = lonRad + Math.PI / pairs;
  const highBirthDir: Vector3 = [Math.cos(latRad) * Math.cos(halfWaveLon), Math.cos(latRad) * Math.sin(halfWaveLon), Math.sin(latRad)];
  const highSteeringVel = eastNorthToTangent(highBirthDir, steeringEastMS, -0.35 * steeringNorthMS);
  const centerHigh = transportOnSphere(highBirthDir, highSteeringVel, age * lifeS, world.radiusM);

  const lowRecord: StormRecord = {
    id: `low:${hemi > 0 ? 'N' : 'S'}:${slot}:${generationOffset}:${win.number.toString()}`,
    name: stormName(world.seed, 'extratropical-low', slotKey, win.number),
    kind: 'extratropical-low',
    slot,
    windowNumber: win.number,
    birthMoment,
    deathMoment,
    ageShare: age,
    centerDir: centerLow,
    radiusM,
    peakWindMS,
    centralPressureAnomalyPa: -pressureMagPa,
    hemisphereSign: hemi,
    steeringEastMS,
    steeringNorthMS,
    frontStrength: clamp01(0.55 + 0.45 * drawUnit(seed, 6)),
    strength: envelope * intensityDraw,
  };

  const highRecord: StormRecord = {
    id: `high:${hemi > 0 ? 'N' : 'S'}:${slot}:${generationOffset}:${win.number.toString()}`,
    name: stormName(world.seed, 'anticyclone', slotKey, win.number),
    kind: 'anticyclone',
    slot,
    windowNumber: win.number,
    birthMoment,
    deathMoment,
    ageShare: age,
    centerDir: centerHigh,
    radiusM: radiusM * 1.15,
    peakWindMS: peakWindMS * 0.85,
    centralPressureAnomalyPa: pressureMagPa,
    hemisphereSign: hemi,
    steeringEastMS,
    steeringNorthMS: -0.35 * steeringNorthMS,
    frontStrength: 0,
    strength: envelope * intensityDraw,
  };

  return [lowRecord, highRecord];
}

function tropicalCyclonesAt(world: WeatherWorld, climate: ClimateMean, moment: Moment): StormRecord[] {
  if (world.giant || world.sky.locked || world.waterShare < 0.15 || world.surfacePressurePa < 2e4) {
    return [];
  }
  const lifeS = 9 * 86400;
  const lifeTicks = steps(lifeS);
  const slots = 4;
  const out: StormRecord[] = [];
  const warmThresholdK = world.vapour.triplePointK + 22;

  for (let slot = 0; slot < slots; slot++) {
    const offset = steps((lifeS * slot) / slots);
    const win = window(moment, lifeTicks, offset);
    const age = win.share;
    const envelope = Math.sin(Math.PI * age) ** 0.7;
    if (envelope < 0.02) continue;

    const seed = windowSeed(world.seed, 'weather.tropical', win.number, slot);
    if (drawUnit(seed, 0) > 0.55 * world.waterShare) continue;

    const hemi: 1 | -1 = drawUnit(seed, 1) < 0.55 ? 1 : -1;
    const latBirthDeg = 10 + 11 * drawUnit(seed, 2);
    const lonBirthDeg = drawUnit(seed, 3) * 360 - 180;
    const lat0Rad = hemi * latBirthDeg * (Math.PI / 180);
    const lon0Rad = lonBirthDeg * (Math.PI / 180);
    const birthDir: Vector3 = [Math.cos(lat0Rad) * Math.cos(lon0Rad), Math.cos(lat0Rad) * Math.sin(lon0Rad), Math.sin(lat0Rad)];

    const birthMoment = win.number * lifeTicks + offset;
    const cBirth = climate.sampleAt(birthDir, birthMoment);
    if (cBirth.seaShare < 0.65 || cBirth.seaLevelTemperatureK < warmThresholdK) continue;

    const steerEastMS = -6.2 * world.sky.spinWay * (1 - 1.5 * age) + 0.35 * cBirth.meanWindEastMS;
    const steerNorthMS = hemi * (1.8 + 4.2 * age);
    const avgVel = eastNorthToTangent(birthDir, -6.2 * world.sky.spinWay * (1 - 0.75 * age) + 0.35 * cBirth.meanWindEastMS, hemi * (1.8 + 2.1 * age));
    const centerDir = transportOnSphere(birthDir, avgVel, age * lifeS, world.radiusM);

    const cNow = climate.sampleAt(centerDir, moment);
    const landDecay = 0.35 + 0.65 * cNow.seaShare;
    const thermalBoost = clampValue((cBirth.seaLevelTemperatureK - warmThresholdK) / 8, 0.3, 1.5);
    const peakWindMS = (34 + 34 * drawUnit(seed, 4)) * thermalBoost * envelope * landDecay;
    const eyeMaxRadM = (2.8e4 + 3.2e4 * drawUnit(seed, 5)) * (world.radiusM / 6.371e6);
    const density = world.surfacePressurePa / (specificGasConstant(world) * cNow.seaLevelTemperatureK);
    const pressureDropPa = clampValue(density * peakWindMS * peakWindMS * 1.45, 200, 0.12 * world.surfacePressurePa);

    out.push({
      id: `tc:${hemi > 0 ? 'N' : 'S'}:${slot}:${win.number.toString()}`,
      name: stormName(world.seed, 'tropical-cyclone', slot, win.number),
      kind: 'tropical-cyclone',
      slot,
      windowNumber: win.number,
      birthMoment,
      deathMoment: birthMoment + lifeTicks,
      ageShare: age,
      centerDir,
      radiusM: eyeMaxRadM,
      peakWindMS,
      centralPressureAnomalyPa: -pressureDropPa,
      hemisphereSign: hemi,
      steeringEastMS: steerEastMS,
      steeringNorthMS: steerNorthMS,
      frontStrength: 0,
      strength: envelope * thermalBoost * landDecay,
    });
  }
  return out;
}

function dustStormsAt(world: WeatherWorld, climate: ClimateMean, moment: Moment): StormRecord[] {
  if (world.giant || world.dustSupply < 0.25) return [];
  const lifeS = 6 * 86400;
  const lifeTicks = steps(lifeS);
  const slots = world.waterShare < 0.1 ? 5 : 3;
  const out: StormRecord[] = [];

  for (let slot = 0; slot < slots; slot++) {
    const offset = steps((lifeS * slot) / slots);
    const win = window(moment, lifeTicks, offset);
    const age = win.share;
    const envelope = Math.sin(Math.PI * age) ** 0.8;
    if (envelope < 0.02) continue;

    const seed = windowSeed(world.seed, 'weather.duststorm', win.number, slot);
    if (drawUnit(seed, 0) > 0.75 * world.dustSupply) continue;

    const hemi: 1 | -1 = drawUnit(seed, 1) < 0.5 ? 1 : -1;
    const latDeg = hemi * (12 + 34 * drawUnit(seed, 2));
    const lonDeg = drawUnit(seed, 3) * 360 - 180;
    const latRad = latDeg * (Math.PI / 180);
    const lonRad = lonDeg * (Math.PI / 180);
    const birthDir: Vector3 = [Math.cos(latRad) * Math.cos(lonRad), Math.cos(latRad) * Math.sin(lonRad), Math.sin(latRad)];

    const birthMoment = win.number * lifeTicks + offset;
    const cBirth = climate.sampleAt(birthDir, birthMoment);
    if (cBirth.seaShare > 0.25 || cBirth.relativeHumidity > 0.45) continue;

    const steerEastMS = cBirth.meanWindEastMS + (drawUnit(seed, 4) - 0.3) * 14;
    const steerNorthMS = cBirth.meanWindNorthMS + (drawUnit(seed, 5) - 0.5) * 6;
    const vel = eastNorthToTangent(birthDir, steerEastMS, steerNorthMS);
    const centerDir = transportOnSphere(birthDir, vel, age * lifeS, world.radiusM);

    const scaleM = scaleHeightM(world, world.meanTemperatureK);
    const radiusM = clampValue(world.radiusM * (0.09 + 0.14 * drawUnit(seed, 6)), 2.5e5, 0.35 * world.radiusM);
    const peakWindMS = (16 + 18 * drawUnit(seed, 7)) * envelope * clampValue(scaleM / 8500, 0.6, 2.2);
    out.push({
      id: `dust:${slot}:${win.number.toString()}`,
      name: stormName(world.seed, 'dust-storm', slot, win.number),
      kind: 'dust-storm',
      slot,
      windowNumber: win.number,
      birthMoment,
      deathMoment: birthMoment + lifeTicks,
      ageShare: age,
      centerDir,
      radiusM,
      peakWindMS,
      centralPressureAnomalyPa: -clampValue(0.015 * world.surfacePressurePa * envelope, 5, 450),
      hemisphereSign: hemi,
      steeringEastMS: steerEastMS,
      steeringNorthMS: steerNorthMS,
      frontStrength: 0,
      strength: envelope * world.dustSupply,
    });
  }
  return out;
}

function giantVortexRecordsAt(giant: GiantRecord, world: WeatherWorld, moment: Moment): StormRecord[] {
  return giant.vortices.map((vortex, index) => {
    const centerDir = giantVortexCenterAt(vortex, moment);
    const cosLat = Math.cos(vortex.latDeg * (Math.PI / 180));
    const driftEastMS = (vortex.driftDegPerDay * (Math.PI / 180) * world.radiusM * cosLat) / 86400;
    const hemi: 1 | -1 = vortex.latDeg >= 0 ? 1 : -1;
    return {
      id: `giant:${index}`,
      name: stormName(world.seed, 'giant-vortex', index, 0n),
      kind: 'giant-vortex',
      slot: index,
      windowNumber: 0n,
      birthMoment: moment - steps(365 * 86400),
      deathMoment: moment + steps(365 * 86400),
      ageShare: 0.5,
      centerDir,
      radiusM: vortex.radiusM,
      peakWindMS: vortex.peakSpeedMS,
      centralPressureAnomalyPa: (vortex.anticyclonic ? 1 : -1) * 1400 * (vortex.peakSpeedMS / 100),
      hemisphereSign: hemi,
      steeringEastMS: driftEastMS,
      steeringNorthMS: 0,
      frontStrength: 0,
      strength: 1,
    };
  });
}

export function activeStormsAt(
  world: WeatherWorld,
  climate: ClimateMean,
  moment: Moment,
): Result<StormRecord[], WeatherError> {
  const checked = withAir(world);
  if (!checked.ok) return checked;

  if (world.giant) {
    return succeeded(giantVortexRecordsAt(world.giant, world, moment));
  }

  const storms: StormRecord[] = [];
  if (!world.sky.locked) {
    const pairs = pairSlotCount(world);
    for (let slot = 0; slot < pairs; slot++) {
      for (const hemi of [1, -1] as const) {
        for (let gen = 0; gen < 2; gen++) {
          const pair = buildSynopticPair(world, climate, moment, slot, hemi, gen);
          if (pair) {
            storms.push(pair[0], pair[1]);
          }
        }
      }
    }
  }
  storms.push(...tropicalCyclonesAt(world, climate, moment));
  storms.push(...dustStormsAt(world, climate, moment));
  return succeeded(storms);
}

export function frontalGeometryAt(
  world: WeatherWorld,
  storm: StormRecord,
  dir: Vector3,
): FrontalGeometry {
  const empty: FrontalGeometry = {
    warmFrontAheadM: 9e6,
    coldFrontBehindM: -9e6,
    warmSector: 0,
    warmFrontLift: 0,
    coldFrontLift: 0,
    frontalLift: 0,
    stormWeight: 0,
  };
  if (storm.kind !== 'extratropical-low' || storm.frontStrength <= 0 || storm.strength <= 0.01) {
    return empty;
  }
  const distM = greatCircleDistanceM(dir, storm.centerDir, world.radiusM);
  const scale = storm.radiusM / 1.1e6;
  const maxReachM = 3.2e6 * scale;
  if (distM > maxReachM) return empty;

  const { east, north } = localEastNorth(storm.centerDir);
  const xM = world.sky.spinWay * world.radiusM * dot3(dir, east);
  const yM = world.radiusM * storm.hemisphereSign * dot3(dir, north);

  const stormWeight = storm.strength * storm.frontStrength
    * Math.exp(-(((xM - 1.5e5 * scale) / (1.5e6 * scale)) ** 2) - (((yM + 2.5e5 * scale) / (1.25e6 * scale)) ** 2));
  if (stormWeight < 0.01) return empty;

  // source: Bjerknes frontal cyclone model; whole-weather state.rs lows()
  const posX = Math.max(xM, 0);
  const yWarmM = -0.22 * posX - (1.1e-7 / Math.max(scale, 0.2)) * posX * posX;
  const rawWarmAheadM = (yM - yWarmM) * 0.93;
  const warmFrontAheadM = xM < 0 ? rawWarmAheadM + 0.55 * (-xM) : rawWarmAheadM;

  const xColdM = -0.12 * Math.abs(Math.min(yM, 0))
    - (2.4e-7 / Math.max(scale, 0.2)) * yM * yM
    + 4.2e5 * scale * storm.ageShare * smoothRange(0, -6e5 * scale, yM)
    - 6e4 * scale;
  const rawColdBehindM = (xColdM - xM) * 0.90;
  const coldFrontBehindM = yM > 0 ? Math.min(rawColdBehindM, 0) - yM : rawColdBehindM;

  const warmSector = smoothRange(4e4 * scale, -6e4 * scale, warmFrontAheadM)
    * smoothRange(4e4 * scale, -6e4 * scale, coldFrontBehindM);

  const warmFrontLift = smoothRange(1.25e6 * scale, 8.5e5 * scale, warmFrontAheadM)
    * smoothRange(-1.2e5 * scale, 6e4 * scale, warmFrontAheadM)
    * smoothRange(2e5 * scale, 4e4 * scale, coldFrontBehindM);

  const coldFrontLift = smoothRange(3.3e5 * scale, 1.3e5 * scale, coldFrontBehindM)
    * smoothRange(-7e4 * scale, 0, coldFrontBehindM);

  const frontalLift = smoothRange(0.05, 0.35, stormWeight) * Math.max(warmFrontLift, coldFrontLift);

  return {
    warmFrontAheadM,
    coldFrontBehindM,
    warmSector,
    warmFrontLift,
    coldFrontLift,
    frontalLift,
    stormWeight,
  };
}

export function stormTrack(
  world: WeatherWorld,
  climate: ClimateMean,
  stormId: string,
  startMoment: Moment,
  endMoment: Moment,
  sampleCount: number,
): Result<StormTrackPoint[], WeatherError> {
  const checked = withAir(world);
  if (!checked.ok) return checked;
  if (endMoment <= startMoment || sampleCount < 2) {
    return failed({ kind: 'invalid-span', startTicks: startMoment, endTicks: endMoment });
  }
  const span = endMoment - startMoment;
  const points: StormTrackPoint[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const moment = startMoment + (span * BigInt(i)) / BigInt(sampleCount - 1);
    const active = activeStormsAt(world, climate, moment);
    if (!active.ok) return active;
    const match = active.value.find(s => s.id === stormId);
    if (match) {
      points.push({
        moment,
        ageShare: match.ageShare,
        centerDir: match.centerDir,
        peakWindMS: match.peakWindMS,
        centralPressureAnomalyPa: match.centralPressureAnomalyPa,
      });
    }
  }
  return succeeded(points);
}

export function dominantFrontAt(
  world: WeatherWorld,
  storms: readonly StormRecord[],
  dir: Vector3,
): { storm: StormRecord | null; front: FrontalGeometry } {
  let bestStorm: StormRecord | null = null;
  let bestFront: FrontalGeometry = {
    warmFrontAheadM: 9e6,
    coldFrontBehindM: -9e6,
    warmSector: 0,
    warmFrontLift: 0,
    coldFrontLift: 0,
    frontalLift: 0,
    stormWeight: 0,
  };
  let secondWeight = 0;

  for (let i = 0; i < storms.length; i++) {
    const storm = storms[i]!;
    if (storm.kind !== 'extratropical-low') continue;
    const front = frontalGeometryAt(world, storm, dir);
    if (front.stormWeight > bestFront.stormWeight) {
      secondWeight = bestFront.stormWeight;
      bestFront = front;
      bestStorm = storm;
    } else if (front.stormWeight > secondWeight) {
      secondWeight = front.stormWeight;
    }
  }

  if (bestStorm && secondWeight > 0) {
    const separation = smoothRange(0, 0.35, (bestFront.stormWeight - secondWeight) / Math.max(bestFront.stormWeight, 1e-6));
    bestFront = {
      ...bestFront,
      stormWeight: bestFront.stormWeight * separation,
      frontalLift: bestFront.frontalLift * separation,
    };
  }
  return { storm: bestStorm, front: bestFront };
}

export function stormVelocityAt(
  world: WeatherWorld,
  storms: readonly StormRecord[],
  dir: Vector3,
): {
  velocityTangentMS: Vector3;
  pressureAnomalyPa: number;
  anticycloneCalm: number;
  tropicalWetness: number;
  dustStormBoost: number;
  nearestStorm: StormRecord | null;
} {
  let vx = 0;
  let vy = 0;
  let vz = 0;
  let pressureAnomalyPa = 0;
  let anticycloneCalm = 0;
  let tropicalWetness = 0;
  let dustStormBoost = 0;
  let nearestStorm: StormRecord | null = null;
  let bestInfluence = 0;
  const spinSign = world.sky.spinWay;

  for (let i = 0; i < storms.length; i++) {
    const storm = storms[i]!;
    const distM = greatCircleDistanceM(dir, storm.centerDir, world.radiusM);
    const u = distM / Math.max(storm.radiusM, 1);
    const maxU = storm.kind === 'tropical-cyclone' ? 14 : 4.2;
    if (u > maxU) continue;

    if (storm.kind === 'dust-storm') {
      const influence = storm.strength * Math.exp(-0.5 * u * u);
      dustStormBoost = Math.max(dustStormBoost, influence);
      pressureAnomalyPa += storm.centralPressureAnomalyPa * Math.exp(-0.5 * u * u);
      const steer = eastNorthToTangent(dir, storm.steeringEastMS, storm.steeringNorthMS);
      const boost = 0.45 * influence;
      vx += steer[0] * boost;
      vy += steer[1] * boost;
      vz += steer[2] * boost;
      if (influence > bestInfluence) {
        bestInfluence = influence;
        nearestStorm = storm;
      }
      continue;
    }

    const isHigh = storm.kind === 'anticyclone';
    const turnSign = (isHigh ? -1 : 1) * storm.hemisphereSign * spinSign;
    let speedMS: number;
    let inflowRad: number;
    let influence: number;

    if (storm.kind === 'tropical-cyclone') {
      // source: Holland (1980) hurricane radial wind and pressure profile (B = 1.45)
      const hollandB = 1.45;
      const y = (1 / Math.max(u, 0.05)) ** hollandB;
      const outerTaper = smoothRange(14, 5, u);
      speedMS = storm.peakWindMS * Math.sqrt(y * Math.exp(1 - y)) * outerTaper;
      inflowRad = 0.34 * smoothRange(0.4, 1.4, u);
      pressureAnomalyPa += storm.centralPressureAnomalyPa * (1 - Math.exp(-y)) * outerTaper;
      tropicalWetness = Math.max(tropicalWetness, 0.85 * smoothRange(12, 2.5, u) * storm.strength);
      influence = smoothRange(12, 1.5, u) * storm.strength;
    } else {
      const gaussian = Math.exp(0.5 * (1 - u * u));
      speedMS = storm.peakWindMS * u * gaussian;
      inflowRad = isHigh ? -0.22 : 0.24;
      const pWeight = Math.exp(-0.5 * u * u);
      pressureAnomalyPa += storm.centralPressureAnomalyPa * pWeight;
      if (isHigh) {
        anticycloneCalm = Math.max(anticycloneCalm, storm.strength * pWeight);
      }
      influence = storm.strength * pWeight;
    }

    if (influence > bestInfluence) {
      bestInfluence = influence;
      nearestStorm = storm;
    }

    const tang = [
      storm.centerDir[1] * dir[2] - storm.centerDir[2] * dir[1],
      storm.centerDir[2] * dir[0] - storm.centerDir[0] * dir[2],
      storm.centerDir[0] * dir[1] - storm.centerDir[1] * dir[0],
    ] as Vector3;
    const tangLen = Math.hypot(tang[0], tang[1], tang[2]);
    if (tangLen < 1e-9) continue;

    const invT = 1 / tangLen;
    const tUnit: Vector3 = [tang[0] * invT, tang[1] * invT, tang[2] * invT];
    const radialOut: Vector3 = [
      dir[1] * tUnit[2] - dir[2] * tUnit[1],
      dir[2] * tUnit[0] - dir[0] * tUnit[2],
      dir[0] * tUnit[1] - dir[1] * tUnit[0],
    ];

    const cosIn = Math.cos(inflowRad);
    const sinIn = Math.sin(inflowRad);
    vx += speedMS * (turnSign * tUnit[0] * cosIn - radialOut[0] * sinIn);
    vy += speedMS * (turnSign * tUnit[1] * cosIn - radialOut[1] * sinIn);
    vz += speedMS * (turnSign * tUnit[2] * cosIn - radialOut[2] * sinIn);
  }

  return {
    velocityTangentMS: [vx, vy, vz],
    pressureAnomalyPa,
    anticycloneCalm: clamp01(anticycloneCalm),
    tropicalWetness: clamp01(tropicalWetness),
    dustStormBoost: clamp01(dustStormBoost),
    nearestStorm,
  };
}
