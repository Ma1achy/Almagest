import { byName, draw } from '../../../../../core/random/chain';
import * as det from '../../../../../core/math/det';
import type { BarrierGraph } from '../../habitat/barriers';
import { POLE_K, type Climate } from './climate';
import { driftAt, sinDeg } from './drift';

export interface Province {
  readonly index: number;
  readonly name: string;
  readonly sea: boolean;
  readonly latDeg: number;
  readonly heightM: number;
  readonly areaShare: number;
}
export interface Link { readonly a: number; readonly b: number; readonly sillM: number }
export interface Atlas { readonly provinces: readonly Province[]; readonly links: readonly Link[] }

// source: PRIOR, lands part and meet again in some hundreds of millions of years (Nance, Murphy & Santosh 2014, the cycle of supercontinents)
const PLATE_GYR = 0.2, SILL_GYR = 0.12, SILL_SWING_M = 900, LAT_SWING_DEG = 25;
// source: the lapse of the air, 6.5 K for each km (the US Standard Atmosphere 1976)
const LAPSE_K_M = 0.0065;

export const latitudeAt = (seed: number, p: Province, ageGyr: number): number =>
  Math.max(-85, Math.min(85, p.latDeg + LAT_SWING_DEG * driftAt(seed, `plate:${p.name}`, ageGyr, PLATE_GYR)));

export function provinceK(seed: number, p: Province, climate: Climate): number {
  const x = sinDeg(latitudeAt(seed, p, climate.ageGyr));
  const above = p.sea ? 0 : Math.max(0, p.heightM - climate.seaLevelM);
  return climate.meanK - POLE_K * (1.5 * x * x - 0.5) - LAPSE_K_M * above;
}

export function linkOpen(seed: number, atlas: Atlas, link: Link, climate: Climate): boolean {
  const a = atlas.provinces[link.a]!, b = atlas.provinces[link.b]!;
  const sill = link.sillM + SILL_SWING_M * driftAt(seed, `sill:${a.name}:${b.name}`, climate.ageGyr, SILL_GYR);
  return a.sea ? sill < climate.seaLevelM : sill > climate.seaLevelM;
}

export function seededAtlas(seed: number, lands = 8, seas = 5): Atlas {
  const provinces: Province[] = [], links: Link[] = [];
  const u = (name: string, use: string) => draw(byName(seed, 'land', name), `lineage.${use}`);
  for (let index = 0; index < lands + seas; index++) {
    const sea = index >= lands, name = `${sea ? 'sea' : 'land'}${sea ? index - lands : index}`;
    provinces.push({
      index, name, sea, latDeg: det.asin(2 * u(name, 'lat') - 1) * 180 / Math.PI,
      heightM: sea ? -4000 * u(name, 'deep') - 200 : 50 + 1400 * u(name, 'high') ** 2,
      areaShare: (sea ? 0.7 / seas : 0.3 / lands) * (0.4 + 1.2 * u(name, 'area')),
    });
  }
  for (const sea of [false, true]) {
    const own = provinces.filter(p => p.sea === sea);
    for (let i = 0; i < own.length; i++) for (let j = i + 1; j < own.length; j++) {
      const a = own[i]!, b = own[j]!, key = `${a.name}:${b.name}`;
      if (j !== i + 1 && !(i === 0 && j === own.length - 1) && u(key, 'far') > 0.2) continue;
      // source: PRIOR, most sills lie within a few hundred metres of the sea of today
      links.push({ a: a.index, b: b.index, sillM: (sea ? -1 : 1) * (150 + 900 * u(key, 'sill')) - (sea ? 0 : 400) });
    }
  }
  return { provinces, links };
}

export function atlasFromBarriers(graph: BarrierGraph): Atlas {
  const regions = [...graph.landRegions, ...graph.seaRegions];
  const provinces = regions.map((r, index): Province => ({
    index, name: r.address, sea: r.isSea, latDeg: det.asin(Math.max(-1, Math.min(1, r.centerDir[2]))) * 180 / Math.PI,
    heightM: r.meanElevationM, areaShare: r.areaShare,
  }));
  const links: Link[] = [];
  const kept = new Set<string>();
  for (const [i, a] of regions.entries()) {
    const near = regions.map((b, j) => ({ j, b })).filter(({ j, b }) => j !== i && b.isSea === a.isSea)
      .map(({ j, b }) => ({ j, cost: graph.barrierBetween(a.id, b.id) })).sort((x, y) => x.cost.greatCircleKm - y.cost.greatCircleKm || x.j - y.j).slice(0, 3);
    for (const { j, cost } of near) {
      const key = i < j ? `${i}:${j}` : `${j}:${i}`;
      if (kept.has(key)) continue;
      kept.add(key);
      const sillM = a.isSea ? -200 - cost.seaKm * 0.1 : cost.seaKm > 0 ? -cost.seaKm : cost.maxMountainM + 100;
      links.push({ a: Math.min(i, j), b: Math.max(i, j), sillM });
    }
  }
  return { provinces, links };
}
