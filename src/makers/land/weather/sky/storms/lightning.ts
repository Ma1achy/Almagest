import { gasSoundMS } from '../../../../../core/physics/matter/gas-scale';
import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import { SECOND, seconds, steps, window, type Moment } from '../../../../../universe/time/clock';
import {
  clampValue,
  depthScaleRatio,
  drawUnit,
  localEastNorth,
  smoothRange,
  windowSeed,
} from '../../math';
import {
  specificGasConstant,
  validateDirection,
  withAir,
  type WeatherWorld,
} from '../../records';
import { failed, succeeded, type Result } from '../../../../../core/result';
import type { WeatherError } from '../../faults';

export interface ConvectiveCell {
  readonly id: number;
  readonly offsetEastM: number;
  readonly offsetNorthM: number;
  readonly ageShare: number;
  readonly intensity: number;
  readonly speedEastMS: number;
  readonly speedNorthMS: number;
  readonly isStorm: boolean;
  readonly radiusM: number;
  readonly rainRateMmH: number;
}

export interface LightningFlash {
  readonly moment: Moment;
  readonly offsetEastM: number;
  readonly offsetNorthM: number;
  readonly originAltitudeM: number;
  readonly cloudToGround: boolean;
  readonly strokeCount: number;
  readonly relativePower: number;
  readonly key: number;
}

export interface ThunderTiming {
  readonly arrivalDelayS: number;
  readonly endDelayS: number;
  readonly relativeLoudness: number;
}

export function speedOfSoundMS(world: WeatherWorld, temperatureK: number): number {
  const rDry = specificGasConstant(world);
  const gamma = world.heatCapacityJKgK / Math.max(world.heatCapacityJKgK - rDry, 1);
  return gasSoundMS(gamma, rDry * Math.max(temperatureK, 20));
}

// source: whole-weather ground.rs, storms stand on a shifting lattice of 24 km, in two generations that overlap
const CELL_SPACING_M = 24000, GENERATIONS = 2, LEAST_INTENSE = 0.6, MORE_INTENSE = 0.4, GROWN_AT = 0.25, FADES_AT = 0.72;
const cellChance = (activity: number): number => 0.12 + 0.45 * activity;
const spacingOf = (world: WeatherWorld): number => CELL_SPACING_M * clampValue(depthScaleRatio(world), 0.4, 6);
const ALIVE = GROWN_AT / 2 + (FADES_AT - GROWN_AT) + (1 - FADES_AT) / 2, MEAN_STRENGTH = LEAST_INTENSE + MORE_INTENSE / 2, STORM_RADIUS_M = 3200;
const stormsPerKm2 = (world: WeatherWorld, stormIntensity: number): number =>
  GENERATIONS * cellChance(stormIntensity) / (spacingOf(world) / 1000) ** 2 * ALIVE;
// source: Petersen and Rutledge 1998, J. Geophys. Res. 103, 14025, abstract: the rain that comes with one flash to the ground, 1e8 kg over the middle of a continent, 4e8 over tropical land, 1e10 over the tropical ocean
const LAND_KG = 1e8, TROPICAL_LAND_KG = 4e8, SEA_KG = 1e10;
// source: whole-weather ground.rs, the share of flashes that reach the ground
const TO_GROUND = 0.28;
export function flashesPerKm2H(world: WeatherWorld, stormIntensity: number, rainMmH: number, landShare: number, tropicalShare: number): number {
  const wetShare = stormsPerKm2(world, stormIntensity) * Math.PI * (STORM_RADIUS_M * clampValue(depthScaleRatio(world), 0.4, 6) / 1000) ** 2;
  const landKg = LAND_KG * (TROPICAL_LAND_KG / LAND_KG) ** tropicalShare;
  return rainMmH * wetShare * 1e6 * (landShare / landKg + (1 - landShare) / SEA_KG) / TO_GROUND;
}
export const MOST_STORM_RAIN_MMH = 180;
// source: the law above at its greatest: the strongest storm, the most rain, the middle of a continent outside the tropics; the depth of the air falls out of it, and the last factor is for rounding
export const MOST_FLASHES_PER_KM2_H = (1 + 1e-9) * MOST_STORM_RAIN_MMH * 1e6 / LAND_KG / TO_GROUND
  * GENERATIONS * cellChance(1) / (CELL_SPACING_M / 1000) ** 2 * ALIVE * Math.PI * (STORM_RADIUS_M / 1000) ** 2;

export function convectiveCellsAt(
  world: WeatherWorld,
  dir: Vector3,
  moment: Moment,
  stormIntensity: number,
  showeriness: number,
  rainRateMmH: number,
  steerEastMS: number,
  steerNorthMS: number,
  searchRadiusM: number,
): Result<ConvectiveCell[], WeatherError> {
  const checkedWorld = withAir(world);
  if (!checkedWorld.ok) return checkedWorld;
  const checkedDir = validateDirection(dir);
  if (!checkedDir.ok) return checkedDir;
  if (!(searchRadiusM > 0 && Number.isFinite(searchRadiusM))) {
    return failed({ kind: 'invalid-altitude', altitudeM: searchRadiusM });
  }

  const d = checkedDir.value;
  const depth = clampValue(depthScaleRatio(world), 0.4, 6);
  const spacingM = spacingOf(world);
  const lifeS = 5400 * Math.sqrt(depth);
  const lifeTicks = steps(lifeS);
  const halfTicks = lifeTicks >> 1n;

  const isStorm = stormIntensity > 0.12;
  const activity = isStorm ? stormIntensity : showeriness > 0.8 ? 0.6 : 0;
  if (activity < 0.04) return succeeded([]);

  const { east, north } = localEastNorth(d);
  const baseX = world.radiusM * Math.atan2(d[1], d[0]) * Math.max(Math.hypot(d[0], d[1]), 0.05);
  const baseY = world.radiusM * Math.asin(clampValue(d[2], -1, 1));
  void east;
  void north;

  const cells: ConvectiveCell[] = [];
  const radiusSq = searchRadiusM * searchRadiusM;
  const margin = Math.ceil(searchRadiusM / spacingM) + 1;

  for (let gen = 0; gen < GENERATIONS; gen++) {
    const win = window(moment, lifeTicks, gen === 0 ? 0n : halfTicks);
    const age = win.share;
    const envelope = smoothRange(0, GROWN_AT, age) * smoothRange(1, FADES_AT, age);
    if (envelope < 0.02) continue;

    const dtFromMidS = (age - 0.5) * lifeS;
    const driftX = steerEastMS * dtFromMidS;
    const driftY = steerNorthMS * dtFromMidS;
    const i0 = Math.floor((baseX - driftX) / spacingM);
    const j0 = Math.floor((baseY - driftY) / spacingM);

    for (let j = j0 - margin; j <= j0 + margin; j++) {
      for (let i = i0 - margin; i <= i0 + margin; i++) {
        const cellHash = ((Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) >>> 0);
        const seed = windowSeed(world.seed, 'weather.cell', win.number, (cellHash ^ (gen << 16)) | 0);
        if (drawUnit(seed, 0) > cellChance(activity)) continue;

        const cx = (i + 0.15 + 0.7 * drawUnit(seed, 1)) * spacingM + driftX - baseX;
        const cy = (j + 0.15 + 0.7 * drawUnit(seed, 2)) * spacingM + driftY - baseY;
        if (cx * cx + cy * cy > radiusSq) continue;

        const cellIntensity = activity * (LEAST_INTENSE + MORE_INTENSE * drawUnit(seed, 3)) * envelope;
        if (cellIntensity < 0.02) continue;
        cells.push({
          id: cellHash & 0xffff,
          offsetEastM: cx,
          offsetNorthM: cy,
          ageShare: age,
          intensity: cellIntensity,
          speedEastMS: steerEastMS,
          speedNorthMS: steerNorthMS,
          isStorm,
          radiusM: isStorm ? STORM_RADIUS_M * depth : 1400 * depth,
          rainRateMmH: (isStorm ? rainRateMmH : 3 * rainRateMmH) * smoothRange(0.12, 0.45, age),
        });
      }
    }
  }

  cells.sort((a, b) => a.id - b.id || Number(a.isStorm) - Number(b.isStorm));
  return succeeded(cells);
}

export interface LightningStormContext {
  readonly stormIntensity: number;
  readonly flashRatePerKm2H: number;
  readonly stormBaseM: number;
  readonly stormTopM: number;
  readonly steerEastMS: number;
  readonly steerNorthMS: number;
}

export function flashesInInterval(
  world: WeatherWorld,
  dir: Vector3,
  startMoment: Moment,
  endMoment: Moment,
  searchRadiusM: number,
  contextAt: (moment: Moment) => LightningStormContext | Result<LightningStormContext, WeatherError>,
): Result<LightningFlash[], WeatherError> {
  const checkedWorld = withAir(world);
  if (!checkedWorld.ok) return checkedWorld;
  const checkedDir = validateDirection(dir);
  if (!checkedDir.ok) return checkedDir;
  if (endMoment <= startMoment) {
    return failed({ kind: 'invalid-span', startTicks: startMoment, endTicks: endMoment });
  }

  // source: fixed 2-second flash slots queried on a 60-second storm cadence (whole-weather ground.rs)
  const slotTicks = 2n * SECOND;
  const firstSlot = window(startMoment, slotTicks).number;
  const lastSlot = window(endMoment - 1n, slotTicks).number;
  const flashes: LightningFlash[] = [];

  let cachedMinute = -1n;
  let cachedCells: ConvectiveCell[] = [];
  let cachedCtx: LightningStormContext | null = null;

  for (let slot = firstSlot; slot <= lastSlot; slot++) {
    const minuteBucket = slot >= 0n ? slot / 30n : (slot - 29n) / 30n;
    if (cachedCtx === null || minuteBucket !== cachedMinute) {
      const minuteMoment = minuteBucket * 30n * slotTicks;
      const reading = contextAt(minuteMoment);
      if ('ok' in reading && !reading.ok) return reading;
      cachedCtx = 'ok' in reading ? reading.value : reading;
      const cellsRes = convectiveCellsAt(
        world,
        checkedDir.value,
        minuteMoment,
        cachedCtx.stormIntensity,
        1,
        10,
        cachedCtx.steerEastMS,
        cachedCtx.steerNorthMS,
        searchRadiusM,
      );
      if (!cellsRes.ok) return cellsRes;
      cachedCells = cellsRes.value.filter(c => c.isStorm);
      cachedMinute = minuteBucket;
    }

    if (cachedCtx.stormIntensity < 0.12 || cachedCtx.flashRatePerKm2H <= 0) continue;

    const flashesPerMin = cachedCtx.flashRatePerKm2H / 60 / (stormsPerKm2(world, cachedCtx.stormIntensity) * cachedCtx.stormIntensity * MEAN_STRENGTH);
    for (let i = 0; i < cachedCells.length; i++) {
      const cell = cachedCells[i]!;
      const seed = windowSeed(world.seed, 'weather.flash', slot, cell.id);
      const prob = Math.min(0.9, (flashesPerMin * cell.intensity * 2) / 60);
      if (drawUnit(seed, 0) >= prob) continue;

      const offsetInSlot = BigInt(Math.floor(drawUnit(seed, 1) * 65536)) * (slotTicks >> 16n);
      const flashMoment = slot * slotTicks + offsetInSlot;
      if (flashMoment < startMoment || flashMoment >= endMoment) continue;

      const dist = cell.radiusM * 0.9 * Math.sqrt(drawUnit(seed, 2));
      const angle = 2 * Math.PI * drawUnit(seed, 3);
      const cloudToGround = drawUnit(seed, 4) < TO_GROUND;
      const strokeDraw = drawUnit(seed, 6);
      const strokeCount = cloudToGround ? 1 + Math.floor(strokeDraw * strokeDraw * 7) : 1 + Math.floor(strokeDraw * 3);
      const relativePower = Math.exp(1.1 * (drawUnit(seed, 7) - 0.5)) * (cloudToGround ? 1 : 0.5);
      const originAltitudeM = cachedCtx.stormBaseM + (0.35 + 0.3 * drawUnit(seed, 5)) * Math.max(cachedCtx.stormTopM - cachedCtx.stormBaseM, 500);

      flashes.push({
        moment: flashMoment,
        offsetEastM: cell.offsetEastM + dist * Math.cos(angle),
        offsetNorthM: cell.offsetNorthM + dist * Math.sin(angle),
        originAltitudeM,
        cloudToGround,
        strokeCount,
        relativePower,
        key: ((Number(BigInt.asUintN(20, slot)) ^ (cell.id << 12)) >>> 0),
      });
    }
  }

  flashes.sort((a, b) => (a.moment < b.moment ? -1 : a.moment > b.moment ? 1 : a.key - b.key));
  return succeeded(flashes);
}

// source: whole-weather stroke train envelope used by flashLightAt.
export const FLASH_DURATION_S = 1.2;

export function flashLightAt(flash: LightningFlash, moment: Moment): number {
  if (moment < flash.moment) return 0;
  const elapsedS = seconds(moment - flash.moment);
  if (elapsedS < 0 || elapsedS > FLASH_DURATION_S) return 0;
  let light = 0;
  let strokeAtS = 0;
  for (let k = 0; k < flash.strokeCount; k++) {
    const r = drawUnit(flash.key, k);
    const dt = elapsedS - strokeAtS;
    if (dt >= 0) {
      const amp = k === 0 ? 1 : 0.35 + 0.5 * r;
      light += flash.relativePower * amp * (Math.exp(-dt / 0.0009) + 0.06 * Math.exp(-dt / 0.04));
    }
    strokeAtS += 0.03 + 0.06 * r;
  }
  return light;
}

export function thunderTiming(
  world: WeatherWorld,
  flash: LightningFlash,
  temperatureK: number,
): ThunderTiming | null {
  const horizM = Math.hypot(flash.offsetEastM, flash.offsetNorthM);
  const cutoffM = 25000 * clampValue(depthScaleRatio(world), 0.4, 6);
  if (horizM > cutoffM) return null;
  const cSound = speedOfSoundMS(world, temperatureK);
  const lowM = flash.cloudToGround ? 0 : Math.max(0, flash.originAltitudeM - 800);
  const nearDistM = Math.hypot(horizM, lowM);
  const farDistM = Math.hypot(horizM + 1200, flash.originAltitudeM + 800);
  return {
    arrivalDelayS: nearDistM / cSound,
    endDelayS: farDistM / cSound,
    relativeLoudness: flash.relativePower / Math.max(nearDistM / 1000, 0.05),
  };
}
