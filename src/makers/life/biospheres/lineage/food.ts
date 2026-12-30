import { productionGM2Yr } from '../web';
import type { PlaceConditions } from '../habitat/conditions';
import * as det from '../../../../core/math/det';
import { latitudeAt, provinceK, type Atlas } from './planet/places';
import type { LineageWorld } from './planet/setting';
import type { Occupancy } from './tree';
import type { LifeStage } from '../record';

export interface Food {
  readonly landPgCYr: number;
  readonly seaPgCYr: number;
  readonly peopleMillions: number;
  readonly byPlace: readonly number[];
}

// source: zonal mean rain of the Earth, some 2000 mm a year at the equator, a dry belt at 25 to 30 degrees, a second wet belt near 50 (Legates & Willmott 1990, rounded); 2 % more for each K (Held & Soden 2006)
function rainMm(latDeg: number, warmerK: number, seaShare: number): number {
  const x = Math.abs(latDeg), bell = (at: number, wide: number) => det.exp(-((x - at) / wide) * ((x - at) / wide));
  return (250 + 1750 * bell(0, 13) + 700 * bell(50, 15)) * Math.max(0.1, 1 + 0.02 * warmerK) * Math.min(1.3, Math.sqrt(seaShare / 0.7));
}

export function faceOfProvince(world: LineageWorld, atlas: Atlas, index: number, climate: Occupancy['climate']): PlaceConditions {
  const p = atlas.provinces[index]!, warmthC = provinceK(world.seed, p, climate) - 273.15, rain = rainMm(latitudeAt(world.seed, p, climate.ageGyr), climate.meanK - 288, climate.seaShare);
  const monthly = Array.from({ length: 12 }, () => warmthC);
  const light = Math.max(0, Math.min(1.5, climate.fluxEarth * (0.45 + 0.55 * det.cos(latitudeAt(world.seed, p, climate.ageGyr) * Math.PI / 180))));
  return {
    dir: [1, 0, 0], elevationM: p.heightM - climate.seaLevelM, depthM: p.sea ? climate.seaLevelM - p.heightM : 0, slope: 0.05, aspectSun: 0,
    monthlyWarmthC: monthly, monthlyRainMm: monthly.map(() => rain / 12), meanWarmthC: warmthC, coldestMonthC: warmthC, warmestMonthC: warmthC, rainMmYr: p.sea ? 0 : rain,
    wetness: p.sea ? 1 : Math.min(1, rain / 1500), lightShare: light, soilShare: p.sea ? 0 : 0.8, saltPpt: p.sea ? 35 : 0, dimsPerM: [0.2, 0.07],
    gravityMS2: world.gravityMS2, pressurePa: world.pressurePa, oxygenShare: world.oxygenShare ?? 0.2, heatWm2: 0.09, windMS: 5,
  };
}

// source: Binford 2001 and Tallavaara and others 2018, hunter gatherers from some 0.01 to 1 a square km, more where plants grow more; the share is PRIOR
const PEOPLE_PER_KM2_AT_500 = 0.3;

export function foodAt(world: LineageWorld, atlas: Atlas, occupied: Occupancy, stage: LifeStage): Food {
  const producers = ['plant', 'weed', 'mat'] as const;
  const earthM2 = 4 * Math.PI * world.radiusM * world.radiusM;
  let land = 0, sea = 0, people = 0;
  const byPlace = atlas.provinces.map((p, i) => {
    if (!producers.some(g => occupied.held.get(g)?.has(i))) return 0;
    const gM2 = productionGM2Yr(faceOfProvince(world, atlas, i, occupied.climate), stage);
    const area = earthM2 * p.areaShare;
    if (p.sea) sea += gM2 * area;
    else {
      land += gM2 * area;
      if (stage === 'complex' && occupied.held.get('grazer')?.has(i)) people += PEOPLE_PER_KM2_AT_500 * gM2 / 500 * area / 1e6;
    }
    return gM2;
  });
  return { landPgCYr: land / 1e15, seaPgCYr: sea / 1e15, peopleMillions: people / 1e6, byPlace };
}
