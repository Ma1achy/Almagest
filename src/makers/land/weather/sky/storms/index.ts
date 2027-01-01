import { sinDeclinationAt } from '../../sun';
import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import { steps, window, type Moment } from '../../../../../universe/time/clock';
import { giantVortexRecordsAt } from './vortices';
import { stormName, type StormRecord } from './storm-record';
import {
  clamp01,
  clampValue,
  drawUnit,
  eastNorthToTangent,
  scaleHeightM,
  smoothRange,
  transportOnSphere,
  windowSeed,
} from '../../math';
import {
  hadleyEdgeRad,
  specificGasConstant,
  withAir,
  type ClimateMean,
  type WeatherWorld,
  starFluxWm2,
  spinDayS,
} from '../../records';
import { failed, succeeded, type Result } from '../../../../../core/result';
import { BoundedMap } from '../../../../../core/memory/cache';
import type { WeatherError } from '../../faults';

export * from './storm-record';

export interface StormTrackPoint {
  readonly moment: Moment;
  readonly ageShare: number;
  readonly centerDir: Vector3;
  readonly peakWindMS: number;
  readonly centralPressureAnomalyPa: number;
}

export function rossbyRadiusM(world: WeatherWorld): number {
  // source: Munich lectures on dynamical meteorology, synoptic-scale instability and cyclogenesis (2007), the deformation radius N H / f, here at 45 degrees; N from the lapse of the air under that of dry air, H its scale height
  const { gravityMS2, heatCapacityJKgK, lapseKM, meanTemperatureK } = world;
  const holdsKM = Math.max(gravityMS2 / heatCapacityJKgK - lapseKM, 0.1 * gravityMS2 / heatCapacityJKgK);
  return specificGasConstant(world) * Math.sqrt(meanTemperatureK * holdsKM / gravityMS2) / middleTurnPerS(world);
}

function middleTurnPerS(world: WeatherWorld): number { return 4 * Math.PI / Math.max(spinDayS(world), 3600) * Math.SQRT1_2; }

// source: Eady's waves as told in the same lecture, the wave that grows fastest is 3.9 deformation radii long; so many stand round the middle latitudes, and none where the air turns too slowly to hold one
export function wavesRound(world: WeatherWorld): number { return 2 * Math.PI * Math.SQRT1_2 * world.radiusM / (3.9 * rossbyRadiusM(world)); }

const BAND_RAD: readonly [number, number] = [20 * Math.PI / 180, 65 * Math.PI / 180];
const EARTH_SHEAR_MS = 26;
const shears = new WeakMap<ClimateMean, number>();
// source: thermal wind over one scale height, from the warmth at 20 and 65 degrees of latitude through the year; its share of the 26 m/s that this climate gives the Earth is that of the wind of its storms
export function stormShare(world: WeatherWorld, climate: ClimateMean): number {
  const known = shears.get(climate);
  if (known !== undefined) return known;
  let contrastK = 0;
  for (let i = 0; i < 64; i++) {
    const [lat, sign] = i & 1 ? [BAND_RAD[1], -1] : [BAND_RAD[0], 1], hemisphere = i & 2 ? -1 : 1, lon = 2 * Math.PI * ((i >> 2) % 8 + 0.5) / 8, season = i >> 5;
    const dir: Vector3 = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), hemisphere * Math.sin(lat)];
    contrastK += sign * climate.sampleAt(dir, steps(world.sky.yearS * season / 2)).seaLevelTemperatureK / 32;
  }
  const shearMS = specificGasConstant(world) * Math.abs(contrastK) / (middleTurnPerS(world) * world.radiusM * (BAND_RAD[1] - BAND_RAD[0]));
  const share = shearMS / EARTH_SHEAR_MS * smoothRange(0.5, 1.5, wavesRound(world));
  shears.set(climate, share);
  return share;
}

// source: an arrival on the twin (1 January 2027), a track reads all storms of a world at nine moments of one storm's life, and the climate at the birth of each was asked anew every time, a tenth of all work
const births = new WeakMap<ClimateMean, BoundedMap<string, ReturnType<ClimateMean['sampleAt']>>>();
const MOST_BIRTHS = 1024;
function birthClimate(climate: ClimateMean, dir: Vector3, moment: Moment) {
  let known = births.get(climate);
  if (!known) births.set(climate, known = new BoundedMap(MOST_BIRTHS));
  return known.getOrMake([...dir, moment].join(), () => climate.sampleAt(dir, moment));
}

function synopticLifeS(world: WeatherWorld): number {
  const dayScale = clampValue((spinDayS(world) / 86164) ** 0.15, 0.6, 2.5);
  // source: extratropical baroclinic cyclone lifetime ~7 days on Earth (whole-weather state.rs)
  return 7 * 86400 * dayScale;
}

function pairSlotCount(world: WeatherWorld): number {
  // source: OURS, more than eight round a small quick world are told as eight
  return Math.min(8, Math.round(wavesRound(world)));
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

  // source: previous weather storm model, 4.5 degrees of migration at Earth's solstice (sin(declination) = 0.398).
  const seasonShiftDeg = (4.5 / 0.398) * sinDeclinationAt(world, birthMoment) * hemi;
  const latBirthDeg = clampValue(beltDeg * 1.48 + seasonShiftDeg + 12 * (drawUnit(seed, 0) - 0.5), 15, 74);
  const lonSlotDeg = (slot / pairs) * 360;
  const lonBirthDeg = lonSlotDeg + (360 / pairs) * (drawUnit(seed, 1) - 0.5);

  const latRad = hemi * latBirthDeg * (Math.PI / 180);
  const lonRad = lonBirthDeg * (Math.PI / 180);
  const birthDir: Vector3 = [Math.cos(latRad) * Math.cos(lonRad), Math.cos(latRad) * Math.sin(lonRad), Math.sin(latRad)];

  const baseClimate = birthClimate(climate, birthDir, birthMoment);
  const way = world.sky.spinWay;
  const jetScale = clampValue(
    (starFluxWm2(world) / 1361) ** 0.25 * (101325 / Math.max(world.surfacePressurePa, 500)) ** 0.12,
    0.35,
    2.5,
  );
  const steeringEastMS = way * Math.max(4.5 * jetScale, way * baseClimate.meanWindEastMS + 6.5 * jetScale * (0.75 + 0.5 * drawUnit(seed, 2)));
  const steeringNorthMS = hemi * (1.2 + 1.4 * drawUnit(seed, 3)) * jetScale;
  const steeringVel = eastNorthToTangent(birthDir, steeringEastMS, steeringNorthMS);
  const centerLow = transportOnSphere(birthDir, steeringVel, age * lifeS, world.radiusM);

  const rd = rossbyRadiusM(world);
  const radiusM = rd * (0.75 + 0.45 * drawUnit(seed, 4));
  const intensityDraw = 0.65 + 0.7 * drawUnit(seed, 5);
  // source: ESTIMATE, the lows of the Earth on a usual day, so that with the wind of the month its seas have the 6.64 m/s at 10 m of Archer and Jacobson 2005
  const peakWindMS = (6 + 6.6 * intensityDraw) * stormShare(world, climate) * envelope;
  const density = world.surfacePressurePa / (specificGasConstant(world) * world.meanTemperatureK);
  // source: cyclostrophic/geostrophic pressure drop ΔP ~ rho * V * f * R (Holton)
  const omega = (2 * Math.PI) / Math.max(spinDayS(world), 3600);
  const coriolis = Math.max(2 * omega * Math.abs(centerLow[2]), 3e-5);
  const pressureMagPa = clampValue(density * peakWindMS * coriolis * radiusM * 0.28, 30, 0.06 * world.surfacePressurePa);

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
    // source: ESTIMATE, a high blows half as hard as a low, for the balance of push and turning bounds the wind round a high and not round a low
    peakWindMS: peakWindMS * 0.5,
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
  if (world.giant || world.sky.locked || world.waterShare < 0.15 || world.surfacePressurePa < 2e4) return [];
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
    const cBirth = birthClimate(climate, birthDir, birthMoment);
    if (cBirth.seaShare < 0.65 || cBirth.seaLevelTemperatureK < warmThresholdK) continue;

    const steerEastMS = -6.2 * world.sky.spinWay * (1 - 1.5 * age) + 0.35 * cBirth.meanWindEastMS;
    const steerNorthMS = hemi * (1.8 + 4.2 * age);
    const avgVel = eastNorthToTangent(
      birthDir,
      -6.2 * world.sky.spinWay * (1 - 0.75 * age) + 0.35 * cBirth.meanWindEastMS,
      hemi * (1.8 + 2.1 * age),
    );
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
    const cBirth = birthClimate(climate, birthDir, birthMoment);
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

export function activeStormsAt(
  world: WeatherWorld,
  climate: ClimateMean | undefined,
  moment: Moment,
): Result<StormRecord[], WeatherError> {
  const checked = withAir(world);
  if (!checked.ok) return checked;

  if (world.giant) return succeeded(giantVortexRecordsAt(world.giant, world, moment));
  if (!climate) return failed({ kind: 'climate-not-in-yet' });

  const storms: StormRecord[] = [];
  if (!world.sky.locked) {
    const pairs = pairSlotCount(world);
    for (let slot = 0; slot < pairs; slot++) {
      for (const hemi of [1, -1] as const) {
        for (let gen = 0; gen < 2; gen++) {
          const pair = buildSynopticPair(world, climate, moment, slot, hemi, gen);
          if (pair) storms.push(pair[0], pair[1]);
        }
      }
    }
  }
  storms.push(...tropicalCyclonesAt(world, climate, moment));
  storms.push(...dustStormsAt(world, climate, moment));
  return succeeded(storms);
}

export function stormTrack(
  world: WeatherWorld,
  climate: ClimateMean | undefined,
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
