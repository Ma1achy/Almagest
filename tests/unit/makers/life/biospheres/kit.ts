import type { Dir3 } from '../../../../../src/makers/life/biospheres/habitat/barriers';
import type { ConditionsDoor, Place, PlaceConditions } from '../../../../../src/makers/life/biospheres/habitat/conditions';
import { worldAgeAt, type LifeWorld } from '../../../../../src/makers/life/biospheres/habitat/world';
import { succeeded, type Fault, type Result } from '../../../../../src/core/result';

export const EARTH: LifeWorld = {
  worldSeed: 104729, address: 'earth-like', radiusM: 6.371e6, gravityMS2: 9.81, pressurePa: 101325, meanWarmthK: 288, liquidSea: true, starTempK: 5772,
  dayS: 86400, yearS: 365.25 * 86400, tidallyLocked: false, ageGyr: 4.5, oxygenShare: 0.21, imagined: 0, earthLike: true,
};
export const value = <T, E extends Fault>(asked: Result<T, E>): T => { if (!asked.ok) throw Error(JSON.stringify(asked.error)); return asked.value; };
const flat = (x: number) => Array.from({ length: 12 }, () => x);

export function face(over: Partial<PlaceConditions> & { dir: Dir3 }): PlaceConditions {
  const mean = over.meanWarmthC ?? 14, swing = 7, rain = over.rainMmYr ?? 1100, sea = (over.depthM ?? 0) > 0;
  return {
    elevationM: sea ? -over.depthM! : 100, depthM: 0, slope: 0.03, aspectSun: 0, monthlyWarmthC: Array.from({ length: 12 }, (_, m) => mean - swing * Math.cos(2 * Math.PI * m / 12)), monthlyRainMm: flat(rain / 12), meanWarmthC: mean,
    coldestMonthC: mean - swing, warmestMonthC: mean + swing, rainMmYr: rain, wetness: sea ? 1 : 0.6, lightShare: 0.8, soilShare: 0.8, saltPpt: sea ? 35 : 0, dimsPerM: sea ? [0.2, 0.07] : [0, 0], gravityMS2: 9.81, pressurePa: 101325, oxygenShare: 0.21, heatWm2: 0.09, windMS: 5, ...over,
  };
}

export function doorOf(world: LifeWorld, heightM: (dir: Dir3) => number, more: (dir: Dir3) => Partial<PlaceConditions> = () => ({})): ConditionsDoor {
  return {
    heightAt: dir => succeeded(heightM(dir)),
    at(dir, date) {
      const h = heightM(dir), base = { dir, elevationM: h, depthM: Math.max(0, -h), ...more(dir) };
      const place: Place = { dir, date, ageGyr: worldAgeAt(world.ageGyr, date), landShare: h < 0 ? 0 : 1, freshShare: h < 0 ? 0 : 0.01, ...h < 0 ? { wet: face(base) } : { dry: face(base), fresh: face({ ...base, depthM: 2, saltPpt: 0 }) }, landWithinM: h < 0 ? Infinity : 0, waterWithinM: h < 0 ? 0 : Infinity };
      return succeeded(place);
    },
  };
}

export const coastPlace = (date = 0n): Place => {
  const dir: Dir3 = [1, 0, 0];
  return { dir, date, ageGyr: 4.5, landShare: 0.5, freshShare: 0.01, dry: face({ dir, elevationM: 20 }), wet: face({ dir, depthM: 60 }), fresh: face({ dir, elevationM: 20, depthM: 2, saltPpt: 0 }), landWithinM: 0, waterWithinM: 0 };
};
