import { BoundedMap } from '../../../core/memory/cache';
import type { Metres, UnitInterval } from '../../../core/units';
import { CELLS, faceOf } from '../../../core/math/geometry/cube';
import { groundRelief, sheetPlaces, world, type Land, type Sheet, type World } from '../../../makers/land/planet-sites/land/ground/relief';
import { finerClimate } from '../../../makers/land/planet-sites/living/globe';
import { sampleClimateMonths, type ClimateMonthEntry } from '../../../makers/land/climate';
import { DEEP_M, type LivingSheet } from '../../../makers/land/planet-sites/living/ground/relief';
import { holdsSea } from '../../../makers/land/planet-sites/wet';
import type { AnyKind, Cell } from '../things/kind';
import type { Fields } from './index';
import { materialRow, type Vector3 } from '../../../core/physics/matter/types';
import { substance } from '../../../core/physics/matter/substances/index';
import { newFields } from './stubs';
import type { PlaceTerrain } from './terrain';

export interface GroundNow {
  relief(d: Vector3): Metres;
  broken(d: Vector3): UnitInterval;
  water?(d: Vector3): Metres | null;
  depth?(d: Vector3): Metres;
  seasons?(d: Vector3): readonly ClimateMonthEntry[];
  climate?(d: Vector3): { kelvin: number; rainMm: number } }
export const GROUND_MAP = 'ground map';
const ROCK = materialRow({ sub: [substance('basalt'), 0xffffffff, 0xffffffff, 0xffffffff], rough: 0.5 });
export const LEVEL_GROUND: GroundNow = { relief: () => 0, broken: () => 0.3 };

export function fieldsWith(on: readonly AnyKind[], ground: GroundNow): Fields {
  const f = newFields(), owned = new Set(on.flatMap(k => k.fields?.owns?.map(o => o.field) ?? []));
  if (!owned.has('land.relief')) f.own({ id: 'present ground', field: 'land.relief', value: p => ground.relief(p.dir) });
  if (!owned.has('land.matter')) f.own({ id: 'present ground', field: 'land.matter', value: p => ({ material: ROCK, wet: 0, broken: ground.broken(p.dir) }) });
  if (ground.water && !owned.has('water.level')) f.own({ id: 'present ground', field: 'water.level', value: p => ground.water!(p.dir) });
  if (ground.depth && !owned.has('water.depth')) f.own({ id: 'present ground', field: 'water.depth', value: p => ground.depth!(p.dir) });
  if (ground.seasons && !owned.has('climate')) f.own({ id: 'present ground', field: 'climate', value: p => ground.seasons!(p.dir) });
  for (const k of on) { for (const o of k.fields?.owns ?? []) f.own(o); for (const c of k.fields?.changes ?? []) f.change(c); }
  return f.seal();
}

const worlds = new BoundedMap<string, World>(4);
export const heldWorlds = (): ReadonlyMap<string, World> => worlds;
const earlyWorlds = new WeakMap<PlaceTerrain, BoundedMap<string, World>>();
export function worldFor(land: Land, radiusM: number, terrain?: PlaceTerrain): World {
  const key = JSON.stringify([land, radiusM]);
  if (terrain) {
    let held = earlyWorlds.get(terrain);
    if (!held) earlyWorlds.set(terrain, held = new BoundedMap(worlds.limit));
    return held.getOrMake(key, () => world(land, radiusM, terrain));
  }
  return worlds.getOrMake(key, () => world(land, radiusM));
}
const pages = new WeakMap<World, BoundedMap<string, GroundNow>>();

export function groundOfCell(land: Land | undefined, radiusM: number, cell: Cell, terrain?: PlaceTerrain): GroundNow {
  if (!land) return LEVEL_GROUND;
  const w = worldFor(land, radiusM, terrain);
  let cache = pages.get(w);
  if (!cache) pages.set(w, cache = new BoundedMap(64));
  const key = `${cell.level},${cell.at.join()}`;
  return cache.getOrMake(key, () => groundPage(w, cell));
}

export const whenRead = (page: () => GroundNow): GroundNow => ({
  relief: d => page().relief(d), broken: d => page().broken(d), water: d => page().water?.(d) ?? null, depth: d => page().depth?.(d) ?? 0, seasons: d => page().seasons!(d),
});

function groundPage(w: World, cell: Cell): GroundNow {
  const [face, i, j] = cell.at, nodes = CELLS / 2 * 2 ** cell.level, side = CELLS + 1;
  type Samples = Pick<Sheet, 'h' | 'rubble' | 'reliefM' | 'poolsM'> & Partial<Pick<LivingSheet, 'water'>>;
  let s: Samples | null = null, fill: (i: number) => void = () => {}, outside: ((d: [number, number, number]) => number) | null = null;
  const read = (d: Vector3, field: keyof Samples): number | null => {
    const at = faceOf([...d]), x = (at.u + 1) * nodes - CELLS * i, y = (at.v + 1) * nodes - CELLS * j;
    if (at.face !== face || x < -1e-6 || y < -1e-6 || x > CELLS + 1e-6 || y > CELLS + 1e-6) return null;
    if (!s) {
      const lazy = sheetPlaces(w, face, cell.level, CELLS * i, CELLS * j, side, side);
      s = lazy.sheet;
      fill = lazy.fill;
    }
    const v = s[field];
    if (!v) return null;
    const a = Math.min(CELLS - 1, Math.max(0, Math.floor(x))), b = Math.min(CELLS - 1, Math.max(0, Math.floor(y))), p = x - a, q = y - b, o = b * side + a;
    fill(o); fill(o + 1); fill(o + side); fill(o + side + 1);
    return (v[o]! * (1 - p) + v[o + 1]! * p) * (1 - q) + (v[o + side]! * (1 - p) + v[o + side + 1]! * p) * q;
  };
  const relief = (d: Vector3) => read(d, w.datum ? 'reliefM' : 'h') ?? (outside ??= groundRelief(w, cell.level))([...d]), broken = (d: Vector3) => read(d, 'rubble') ?? 0;
  const pools = w.reliefSites?.some(site => site.parts.some(part => part.profile === 'pools'));
  const pool = (d: Vector3) => pools ? read(d, 'poolsM') ?? 0 : 0;
  const planet = w.living ?? w.forming;
  const ocean = planet && holdsSea(planet.planet);
  const water = (d: Vector3) => {
    const depthM = pool(d);
    if (depthM > 0) return relief(d) + depthM;
    if (!ocean) return null;
    const h = relief(d);
    if (h < 0) return 0;
    return (read(d, 'water') ?? 0) > 0.125 ? h : null;
  };
  if (!ocean) return pools ? { relief, broken, depth: pool, water } : { relief, broken };
  const depth = (d: Vector3) => {
    const depthM = pool(d);
    if (depthM > 0) return depthM;
    const h = relief(d);
    if (h < 0) return -h;
    const v = read(d, 'water') ?? 0;
    return v <= 0.125 ? 0 : Math.max(0.05, DEEP_M * Math.max(0, 2 * v - 1) ** 2);
  };
  if (!w.living) return { relief, broken, depth, water };
  const { globe } = w.living, seasons = (d: Vector3) => sampleClimateMonths(globe.seasonal, d, relief(d), finerClimate(globe, [...d]));
  const climate = (d: Vector3) => {
    const year = seasons(d), mean = (of: (m: ClimateMonthEntry) => number) => year.reduce((sum, m) => sum + of(m), 0) / year.length;
    return { kelvin: mean(m => m.kelvin), rainMm: mean(m => m.rainMm) };
  };
  return { relief, broken, depth, seasons, climate, water };
}
