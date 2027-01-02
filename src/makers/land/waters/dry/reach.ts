import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { Answer } from '../../../../universe/address/faces';
import type { Moment } from '../../../../universe/time/clock';
import { add, clamp, scale, unit } from '../../terrain/noise';
import { eastNorthAt } from '../compass';
import type { WatersWorld } from '../face';
import { significantWaveHeightM, waveShape, type GasOverLiquid } from '../light/spectrum';
import { LIQUID_RECORDS, type LiquidRecord } from '../liquids';
import { inlandWaterAt } from '../rivers/inland';
import { MOST_SURGE_M, seasonalStorageOffsetM, secularSeaLevelM, yearPhaseAt } from '../sea/level';
import { mostSwellM, type StormSwellTrack } from '../sea/storm-swell';
import { clearOfSwash } from '../sea/swash';
import { LEAST_OPEN, LONGEST_TRAIN_M, swellExposure } from '../sea/swell';
import { highestTideM } from '../sea/tides';

export function groundAround(radiusM: number, dir: Vector3, footprintM: number, bedAt: (dir: Vector3) => number) {
  const [east, north] = eastNorthAt(dir);
  const stepM = clamp(Math.max(footprintM * 2, 250), 120, Math.max(8000, radiusM * 0.002)), turn = stepM / radiusM;
  const away = (way: Vector3, by: number) => unit(add(dir, scale(way, by)));
  const plusE = away(east, turn), minusE = away(east, -turn), plusN = away(north, turn), minusN = away(north, -turn);
  const beds = { plusE: bedAt(plusE), minusE: bedAt(minusE), plusN: bedAt(plusN), minusN: bedAt(minusN) };
  const eastward = (beds.plusE - beds.minusE) / (2 * stepM), northward = (beds.plusN - beds.minusN) / (2 * stepM);
  return { stepM, plusE, minusE, plusN, minusN, beds, eastward, northward, steepness: Math.hypot(eastward, northward) };
}

export function mostWindSea({ radiusM, waterShare, gravityMS2 }: WatersWorld,
  { liquid, liquidDensityKgM3, gas, windMS }: { readonly liquid: LiquidRecord; readonly liquidDensityKgM3: number; readonly gas: GasOverLiquid; readonly windMS: number }) {
  const fetchM = Math.max(300, Math.min(2500000, 0.8 * radiusM * Math.max(waterShare, 0.05)));
  const shape = waveShape({ liquid, liquidDensityKgM3, gas, gravityMS2, windSpeed10mMS: windMS, fetchM, durationHours: 24, depthM: 1000 });
  return { heightM: significantWaveHeightM(shape), wavelengthM: 2 * Math.PI / Math.max(shape.peakWavenumberPerM, 1e-5) };
}

// source: OURS, half again the strongest cyclone that the weather makes, 68 m/s on warm water times 1.5 (weather/sky/storms), over an air so dense that the short waves are at their fullest
const STRONGEST_MS = 150, MOST_AIR_KGM3 = 1e3, DENSEST: GasOverLiquid = { densityKgM3: MOST_AIR_KGM3, kinematicViscosityM2S: 1e-5 };

// source: OURS, true only where no sea, tide, surge, swash, river, lake or pool can lie; false says that the whole reading must tell
export function surelyDry(world: WatersWorld, tracksOfWorld?: () => Answer<readonly StormSwellTrack[]>): (dir: Vector3, footprintM: number, at: Moment) => boolean {
  const water = LIQUID_RECORDS.water;
  let wind: ReturnType<typeof mostWindSea> | undefined, highest: { readonly at: Moment; readonly seaM: number } | undefined;
  const highestSeaM = (at: Moment): number => {
    if (highest?.at !== at) {
      const eustaticM = seasonalStorageOffsetM({ ...world, lockedToStar: !!world.lockedToStar, liquidDensityKgM3: water.baseDensityKgM3 }, yearPhaseAt(world, at)).eustaticSeaM;
      highest = { at, seaM: Math.max(0, secularSeaLevelM(world, at) + eustaticM) + highestTideM(world.system, world.bodyId, at) + MOST_SURGE_M };
    }
    return highest.seaM;
  };
  return (dir, footprintM, at) => {
    const bedAt = (direction: Vector3) => world.bedHeightM(direction, footprintM), stillDepthM = highestSeaM(at) - bedAt(dir);
    if (!(stillDepthM < 0)) return false;
    const open = swellExposure(world.waterShare, world.climateAt(dir).inlandShare, Infinity, water), tracks = open > LEAST_OPEN ? tracksOfWorld?.() : undefined;
    if (tracks && !tracks.ok) return false;
    wind ??= mostWindSea(world, { liquid: water, liquidDensityKgM3: water.baseDensityKgM3, gas: DENSEST, windMS: STRONGEST_MS });
    const heightM = Math.hypot(wind.heightM, mostSwellM(open, tracks?.value)), wavelengthM = Math.max(wind.wavelengthM, LONGEST_TRAIN_M);
    const clearAt = (steepness: number) => clearOfSwash(stillDepthM, steepness, heightM, wavelengthM);
    if (!clearAt(0) || !clearAt(Infinity) && !clearAt(groundAround(world.radiusM, dir, footprintM, bedAt).steepness)) return false;
    const [east, north] = eastNorthAt(dir);
    return inlandWaterAt(world, dir, east, north, bedAt, footprintM).hit.kind === 'none';
  };
}
