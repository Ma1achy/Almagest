import { clamp, dot, len, scale, sub, type Vector3 } from '../../../core/math/vec';
import type { Living } from '../../../makers/land/planet-sites/living/ground/relief';
import { REACH, VALLEY_M, cellOf, finerClimate } from '../../../makers/land/planet-sites/living/globe';
import { broadGroundM } from '../../../kinds/land/planet/living/ground/broad';
import { gridOf, sampleClimateAt, type ClimateSample } from '../../../makers/land/climate';
import { entries, log, share, type Field } from '../../../search/field';
import type { FieldSite } from '../../../search/field/site';

const seasonal = entries('planet', 'globe', '16 cells per face, 12 months', 'four nodes, two months', 'makers/land/climate → seasonal globe');

const cache = new WeakMap<FieldSite, ClimateSample>();

function sampleOf(s: FieldSite): ClimateSample | undefined {
  const c = s.climate();
  const dir = s.point.dir;
  if (!c || !dir) return undefined;
  const hit = cache.get(s);
  if (hit) return hit;
  const l = s.living();
  const elevationM = l
    ? broadGroundM(l.planet, l.globe, dir)
    : gridOf(c.solution.cellsAFace).read(c.solution.heightM, dir[0], dir[1], dir[2]);
  const finer = l && finerClimate(l.globe, dir);
  const sample = sampleClimateAt(c, dir, elevationM, s.time, finer);
  cache.set(s, sample);
  return sample;
}

function largestRiverM3S({ globe, radiusM }: Living, dir: Vector3): number {
  const cell = cellOf([...dir]), rows = globe.rivers, rivers = rows.length / REACH;
  let most = 0;
  for (let k = globe.start[cell]!; k < globe.start[cell + 1]!; k++) {
    const id = globe.list[k]!, o = id * REACH;
    if (id >= rivers || rows[o + 9]! <= most) continue;
    const from: Vector3 = [rows[o]!, rows[o + 1]!, rows[o + 2]!], way = sub([rows[o + 3]!, rows[o + 4]!, rows[o + 5]!], from), there = sub(dir, from);
    const along = clamp(dot(there, way) / Math.max(dot(way, way), Number.MIN_VALUE), 0, 1);
    if (len(sub(there, scale(way, along))) * radiusM <= VALLEY_M) most = rows[o + 9]!;
  }
  return most;
}

function riverFlowM3S(s: FieldSite): number | undefined {
  const l = s.living(), sample = sampleOf(s);
  return l && sample && !sample.isSea ? largestRiverM3S(l, s.point.dir!) * sample.riverSwell : undefined;
}

const seasonFields: readonly Field[] = [
  seasonal('physics', 'seasonWarmth', 'Surface temperature', 'K', s => sampleOf(s)?.kelvin,
    ['planet.mean', 'planet.day', 'planet.pressure'], [120, 420]),
  seasonal('physics', 'warmestMonth', 'Warmest month temperature', 'K', s => sampleOf(s)?.warmestMonthKelvin,
    ['planet.seasonWarmth'], [120, 420]),
  seasonal('physics', 'coldestMonth', 'Coldest month temperature', 'K', s => sampleOf(s)?.coldestMonthKelvin,
    ['planet.seasonWarmth'], [120, 420]),
  seasonal('physics', 'seasonRain', 'Rain and snow', 'mm/day', s => sampleOf(s)?.rainMmDay,
    ['planet.seasonWarmth', 'planet.pressure'], [0, 30]),
  seasonal('physics', 'seasonSnow', 'Snow cover', 'share', s => sampleOf(s)?.snowCover,
    ['planet.seasonWarmth', 'planet.seasonRain'], share),
  seasonal('physics', 'snowPack', 'Snow pack', 'kg/m²', s => sampleOf(s)?.snowKgM2,
    ['planet.seasonWarmth', 'planet.seasonRain'], log),
  seasonal('physics', 'glacierIce', 'Permanent ice cover', 'share', s => sampleOf(s)?.glacierIce,
    ['planet.snowPack', 'planet.warmestMonth'], share),
  seasonal('physics', 'seaIce', 'Sea ice cover', 'share', s => sampleOf(s)?.seaIce,
    ['planet.seasonWarmth'], share),
  seasonal('physics', 'dryness', 'Possible evaporation over rain', 'ratio', s => sampleOf(s)?.dryness,
    ['planet.seasonWarmth', 'planet.seasonRain'], log),
  seasonal('physics', 'climateZone', 'Climate zone', 'zone', s => sampleOf(s)?.zoneName,
    ['planet.seasonWarmth', 'planet.seasonRain', 'planet.dryness', 'planet.glacierIce']),
  seasonal('physics', 'seasonWindEast', 'East wind, season', 'm/s', s => sampleOf(s)?.windEastMS,
    ['planet.seasonWarmth', 'planet.day', 'planet.pressure'], [-30, 30]),
  seasonal('physics', 'seasonWindNorth', 'North wind, season', 'm/s', s => sampleOf(s)?.windNorthMS,
    ['planet.seasonWarmth', 'planet.day', 'planet.pressure'], [-30, 30]),
  seasonal('physics', 'seasonWindSpeed', 'Wind speed', 'm/s', s => sampleOf(s)?.windSpeedMS,
    ['planet.seasonWindEast', 'planet.seasonWindNorth'], [0, 30]),
  seasonal('physics', 'riverFlow', 'Largest river nearby, flow', 'm³/s', riverFlowM3S,
    ['planet.seasonRain', 'planet.seasonWarmth'], log),
  seasonal('physics', 'sunlight', 'Mean sunlight', 'W/m²', s => sampleOf(s)?.sunlightWm2,
    ['planet.light'], [0, 2000]),
  seasonal('physics', 'soilWetness', 'Soil wetness', 'share', s => sampleOf(s)?.soilWetness,
    ['planet.seasonRain', 'planet.dryness'], share),
  seasonal('physics', 'seasonCloud', 'Cloud cover', 'share', s => sampleOf(s)?.cloud,
    ['planet.seasonWarmth', 'planet.seasonRain'], share),
];
export const climateFields: readonly Field[] = seasonFields.map(field => ({ ...field, science: 'climate' }));

export const CLIMATE_FIELD_IDS: readonly string[] = climateFields.map(f => f.id);
