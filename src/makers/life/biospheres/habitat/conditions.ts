import { failed, succeeded, type Result } from '../../../../core/result';
import type { Moment } from '../../../../universe/time/clock';
import { sampleClimateMonth, type FinerMaps, type WorldClimate } from '../../../land/terrain-processes/climate';
import { clamp, sat, smooth } from '../../../land/terrain-processes/noise';
import type { Dir3 } from './barriers';
import { oxygenAtAge, spanStart, worldAgeAt, type LifeWorld } from './world';

export interface PlaceConditions {
  readonly dir: Dir3;
  readonly elevationM: number;
  readonly depthM: number;
  readonly slope: number;
  readonly aspectSun: number;
  readonly monthlyWarmthC: readonly number[];
  readonly monthlyRainMm: readonly number[];
  readonly meanWarmthC: number;
  readonly coldestMonthC: number;
  readonly warmestMonthC: number;
  readonly rainMmYr: number;
  readonly wetness: number;
  readonly lightShare: number;
  readonly soilShare: number;
  readonly saltPpt: number;
  readonly dimsPerM: readonly [upper: number, below: number];
  readonly gravityMS2: number;
  readonly pressurePa: number;
  readonly oxygenShare: number;
  readonly heatWm2: number;
  readonly windMS: number;
}

export interface Place {
  readonly dir: Dir3;
  readonly date: Moment;
  readonly ageGyr: number;
  readonly landShare: number;
  readonly dry?: PlaceConditions;
  readonly wet?: PlaceConditions;
  readonly fresh?: PlaceConditions;
  readonly freshShare: number;
  readonly landWithinM: number;
  readonly waterWithinM: number;
}

export type ConditionsFault = { readonly kind: 'before-the-world'; readonly ageGyr: number };

export interface ConditionsDoor {
  heightM(dir: Dir3, date: Moment): number;
  at(dir: Dir3, date: Moment): Result<Place, ConditionsFault>;
}

export interface WaterHere { readonly salty: boolean; readonly depthM: number; readonly warmthC: number; readonly freezesC: number; readonly saltPpt: number; readonly dimsPerM: readonly [upper: number, below: number] }

interface ConditionsFrom {
  readonly world: LifeWorld;
  readonly climate: WorldClimate;
  heightM(dir: Dir3): number;
  finer?(dir: Dir3): FinerMaps;
  heatWm2?(dir: Dir3): number;
  waterAt(dir: Dir3, date: Moment): WaterHere | undefined;
  soilFood?(dir: Dir3, warmthC: number, rainMYr: number, runoffMYr: number): number;
}

export const PATCH_M = 5000;
const MONTHS = 12, WAYS = 8;
const FAR_RINGS_M = [2e4, 6e4, 2e5, 6e5, 2e6];
// source: light on the top of the air over a day at the Earth's equator, mean of the year, W/m2 (Hartmann, Global Physical Climatology)
const FULL_LIGHT_WM2 = 417;
// source: mean heat out of the Earth's ground, W/m2 (Davies & Davies 2010)
const QUIET_HEAT_WM2 = 0.09;

const unit = (x: number, y: number, z: number): Dir3 => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };

function axesAt(d: Dir3): [Dir3, Dir3] {
  const east = Math.hypot(d[0], d[1]) > 1e-9 ? unit(-d[1], d[0], 0) : [0, 1, 0] as Dir3;
  return [east, [d[1] * east[2] - d[2] * east[1], d[2] * east[0] - d[0] * east[2], d[0] * east[1] - d[1] * east[0]]];
}

function ringAt(d: Dir3, angle: number): Dir3[] {
  const [e, n] = axesAt(d);
  return Array.from({ length: WAYS }, (_, k) => {
    const a = 2 * Math.PI * k / WAYS, x = angle * Math.cos(a), y = angle * Math.sin(a);
    return unit(d[0] + x * e[0] + y * n[0], d[1] + x * e[1] + y * n[1], d[2] + x * e[2] + y * n[2]);
  });
}

// source: Downing and others 2006, lakes and ponds cover some 3 % of the land, most where the ground is wet (PRIOR for the square)
const PONDS = 0.06, LAKE_SHARE = 0.3;
// source: PRIOR, a pond too small for the map of waters: 2 m deep, brown (Kirk 2011, light lost in humic ponds)
const POND: Omit<WaterHere, 'warmthC'> = { salty: false, depthM: 2, freezesC: 0, saltPpt: 0, dimsPerM: [0.8, 0.8] };

export const UPPER_M = 5;
export const lightUnder = ({ lightShare, dimsPerM: [upper, below] }: PlaceConditions, depthM: number): number => lightShare * Math.exp(-upper * Math.min(depthM, UPPER_M) - below * Math.max(0, depthM - UPPER_M));

function inWater(over: PlaceConditions, water: WaterHere): PlaceConditions {
  const shift = water.warmthC - over.meanWarmthC, monthlyWarmthC = over.monthlyWarmthC.map(c => Math.max(water.freezesC, c + shift));
  return {
    ...over, depthM: water.depthM, elevationM: water.salty ? -water.depthM : over.elevationM, aspectSun: 0, monthlyWarmthC, meanWarmthC: monthlyWarmthC.reduce((a, c) => a + c, 0) / monthlyWarmthC.length,
    coldestMonthC: Math.min(...monthlyWarmthC), warmestMonthC: Math.max(...monthlyWarmthC), wetness: 1, soilShare: sat(0.4 + 0.5 * smooth(4000, 100, water.depthM)), saltPpt: water.saltPpt, dimsPerM: water.dimsPerM,
  };
}

// source: PRIOR, thickness of soil by rain and warmth, thin on steep ground (Heimsath and others 1997 for the slope)
const soilDepth = (rainMmYr: number, warmthC: number, slope: number): number =>
  sat((0.25 + 0.7 * smooth(60, 900, rainMmYr) * smooth(-12, 6, warmthC)) * smooth(1.1, 0.35, slope));

function faceAt(from: ConditionsFrom, dir: Dir3, elevationM: number, slope: number, aspectSun: number, oxygenShare: number): PlaceConditions {
  const { climate, world } = from, finer = from.finer?.(dir);
  const year = Array.from({ length: MONTHS }, (_, m) => sampleClimateMonth(climate, dir, Math.max(0, elevationM), m, finer));
  const mean = (of: (m: typeof year[number]) => number) => year.reduce((a, m) => a + of(m), 0) / MONTHS;
  // source: PRIOR, ground that faces the sun is some 2 K warmer than level ground at a slope of 1 in 4 (Geiger, The Climate near the Ground)
  const facingC = 8 * aspectSun * Math.min(slope, 0.6), monthlyWarmthC = year.map(m => m.kelvin - 273.15 + facingC);
  const meanWarmthC = mean(m => m.kelvin) - 273.15 + facingC, rainMYr = mean(m => m.annualRainMYr), rainMmYr = 1000 * rainMYr;
  const food = from.soilFood?.(dir, meanWarmthC, rainMYr, mean(m => m.annualRunoffMYr)) ?? 1;
  return {
    dir, elevationM, depthM: 0, slope, aspectSun, monthlyWarmthC,
    monthlyRainMm: year.map(m => m.rainMmDay * 365 / MONTHS), meanWarmthC,
    coldestMonthC: Math.min(...monthlyWarmthC), warmestMonthC: Math.max(...monthlyWarmthC), rainMmYr,
    wetness: sat(mean(m => m.soilWetness) - 0.06 * aspectSun),
    lightShare: clamp(mean(m => m.sunlightWm2) / FULL_LIGHT_WM2 * (1 + 0.12 * aspectSun), 0, 1.5),
    soilShare: soilDepth(rainMmYr, meanWarmthC, slope) * food, saltPpt: 0, dimsPerM: [0, 0],
    gravityMS2: world.gravityMS2, pressurePa: world.pressurePa, oxygenShare,
    heatWm2: from.heatWm2?.(dir) ?? QUIET_HEAT_WM2, windMS: mean(m => m.windSpeedMS),
  };
}

export function conditionsDoor(from: ConditionsFrom): ConditionsDoor {
  const { world } = from, kept = new Map<string, Result<Place, ConditionsFault>>();
  const make = (dir: Dir3, date: Moment): Result<Place, ConditionsFault> => {
    const ageGyr = worldAgeAt(world.ageGyr, date);
    if (ageGyr <= 0) return failed({ kind: 'before-the-world', ageGyr });
    const patch = PATCH_M / world.radiusM, here = from.heightM(dir), rings = [0.5, 1].map(k => ringAt(dir, k * patch)), round = rings.map(ring => ring.map(d => from.heightM(d)));
    const outer = round[1]!, all = [{ dir, h: here }, ...rings.flatMap((ring, k) => ring.map((d, i) => ({ dir: d, h: round[k]![i]! })))], own = from.waterAt(dir, date);
    const low = world.liquidSea ? all.filter(({ h }) => h < 0).sort((a, b) => b.h - a.h) : [], middle = low[low.length >> 1];
    const sea = here < 0 ? own : middle && from.waterAt(middle.dir, date), landShare = sea ? 1 - low.length / all.length : 1;
    const rise = (way: number) => (outer[way]! - outer[(way + WAYS / 2) % WAYS]!) / (2 * PATCH_M), toNorth = rise(WAYS / 4), slope = Math.hypot(rise(0), toNorth);
    const within = (sought: (h: number) => boolean): number => {
      for (const ring of FAR_RINGS_M) if (ringAt(dir, ring / world.radiusM).some(d => sought(from.heightM(d)))) return ring;
      return Infinity;
    };
    const aspectSun = clamp((dir[2] >= 0 ? -1 : 1) * toNorth / Math.sqrt(1 + slope * slope) * Math.min(1, 4 * Math.abs(dir[2])), -1, 1), oxygen = oxygenAtAge(world, ageGyr);
    const lands = all.filter(({ h }) => h >= 0), landM = here >= 0 || !lands.length ? here : lands.reduce((a, { h }) => a + h, 0) / lands.length;
    const dry = landShare > 0 ? faceAt(from, dir, landM, slope, aspectSun, oxygen) : undefined, over = sea && faceAt(from, dir, 0, slope, 0, oxygen);
    const lake = own && !own.salty && here >= 0 ? own : undefined, freshShare = dry && world.liquidSea ? landShare * Math.max(lake ? LAKE_SHARE : 0, PONDS * dry.wetness ** 2) : 0;
    return succeeded({
      dir, date, ageGyr, landShare, freshShare, ...dry && { dry }, ...dry && freshShare > 0 && { fresh: inWater(dry, lake ?? { ...POND, warmthC: dry.meanWarmthC }) }, ...over && sea && { wet: inWater(over, sea) },
      landWithinM: landShare > 0 ? 0 : within(h => h >= 0), waterWithinM: landShare < 1 ? 0 : world.liquidSea ? within(h => h < 0) : Infinity,
    });
  };
  return {
    heightM: dir => from.heightM(dir),
    at(dir, date) {
      const since = spanStart(date), key = `${dir.join()}@${since}`, made = kept.get(key) ?? make(dir, since);
      kept.set(key, made);
      if (kept.size > 512) kept.delete(kept.keys().next().value!);
      return made.ok ? succeeded({ ...made.value, date }) : made;
    },
  };
}

export function movedTo(face: PlaceConditions, dir: Dir3, elevationM: number, lapseKM: number): PlaceConditions {
  const cooler = lapseKM * (Math.max(0, elevationM) - Math.max(0, face.elevationM));
  return { ...face, dir, elevationM, depthM: face.depthM > 0 ? Math.max(0, -elevationM) : 0, meanWarmthC: face.meanWarmthC - cooler, coldestMonthC: face.coldestMonthC - cooler, warmestMonthC: face.warmestMonthC - cooler, monthlyWarmthC: face.monthlyWarmthC.map(c => c - cooler) };
}
