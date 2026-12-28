import { CELLS, faceOf } from '../../core/math/cube';
import { groundHeight, sheetPlaces, world, type Land, type Sheet, type World } from '../../makers/worlds/land/ground/relief';
import { finerClimate } from '../../makers/worlds/living/globe';
import { sampleClimateMonths, type ClimateMonthEntry } from '../../makers/land/climate';
import { DEEP_M, type LivingSheet } from '../../makers/worlds/living/ground/relief';
import { wet } from '../../makers/worlds/living/record';
import type { AnyKind, Cell } from '../things/kind';
import type { Fields } from './index';
import { materialRow, type Vector3 } from '../../core/matter/types';
import { substance } from '../../makers/stuffs/substances';
import { newFields } from './stubs';

/** What the present ground says of a place: metres over the sphere, and broken rock, 0 to 1. */
export interface GroundNow { height(d: Vector3): number; broken(d: Vector3): number; /** Level of the sea, a lake or a river over this place, m; null where it is dry. */ water?(d: Vector3): number | null; /** Of that water, m; 0 where it is dry. */ depth?(d: Vector3): number; seasons?(d: Vector3): readonly ClimateMonthEntry[]; climate?(d: Vector3): { kelvin: number; rainMm: number } }
export const GROUND_MAP = 'ground map';
const ROCK = materialRow({ sub: [substance('basalt'), 0xffffffff, 0xffffffff, 0xffffffff], rough: 0.5 });
export const LEVEL_GROUND: GroundNow = { height: () => 0, broken: () => 0.3 };

export function fieldsWith(on: readonly AnyKind[], ground: GroundNow): Fields {
  const f = newFields(), owned = new Set(on.flatMap(k => k.fields?.owns?.map(o => o.field) ?? []));
  if (!owned.has('land.height')) f.own({ id: 'present ground', field: 'land.height', value: p => ground.height(p.dir) });
  if (!owned.has('land.matter')) f.own({ id: 'present ground', field: 'land.matter', value: p => ({ material: ROCK, wet: 0, broken: ground.broken(p.dir) }) });
  if (ground.water && !owned.has('water.level')) f.own({ id: 'present ground', field: 'water.level', value: p => ground.water!(p.dir) });
  if (ground.depth && !owned.has('water.depth')) f.own({ id: 'present ground', field: 'water.depth', value: p => ground.depth!(p.dir) });
  if (ground.seasons && !owned.has('climate')) f.own({ id: 'present ground', field: 'climate', value: p => ground.seasons!(p.dir) });
  for (const k of on) { for (const o of k.fields?.owns ?? []) f.own(o); for (const c of k.fields?.changes ?? []) f.change(c); }
  return f.seal();
}

const worlds = new Map<string, World>();
export const heldWorlds = (): ReadonlyMap<string, World> => worlds;
export function worldFor(land: Land, radiusM: number): World {
  const key = JSON.stringify([land, radiusM]), w = worlds.get(key) ?? world(land, radiusM);
  worlds.delete(key); worlds.set(key, w);
  if (worlds.size > 4) worlds.delete(worlds.keys().next().value!);
  return w;
}
const pages = new WeakMap<World, Map<string, GroundNow>>();

export function groundOfCell(land: Land | undefined, radiusM: number, cell: Cell): GroundNow {
  if (!land) return LEVEL_GROUND;
  const w = worldFor(land, radiusM);
  let cache = pages.get(w);
  if (!cache) pages.set(w, cache = new Map());
  const key = `${cell.level},${cell.at.join()}`;
  const page = cache.get(key) ?? groundPage(w, cell);
  cache.delete(key);
  cache.set(key, page);
  if (cache.size > 64) cache.delete(cache.keys().next().value!);
  return page;
}

function groundPage(w: World, cell: Cell): GroundNow {
  const [face, i, j] = cell.at, nodes = CELLS / 2 * 2 ** cell.level, side = CELLS + 1;
  type Samples = Pick<Sheet, 'h' | 'rubble'> & Partial<Pick<LivingSheet, 'water'>>;
  let s: Samples | null = null, fill: (i: number) => void = () => {}, outside: ((d: [number, number, number]) => number) | null = null;
  const read = (d: Vector3, field: keyof Samples): number | null => {
    const at = faceOf([...d]), x = (at.u + 1) * nodes - CELLS * i, y = (at.v + 1) * nodes - CELLS * j;
    if (at.face !== face || x < -1e-6 || y < -1e-6 || x > CELLS + 1e-6 || y > CELLS + 1e-6) return null;
    if (!s) {
      const lazy = sheetPlaces(w, face, cell.level, CELLS * i, CELLS * j, side, side);
      s = lazy.sheet;
      fill = lazy.fill;
    }
    const v = s[field]!, a = Math.min(CELLS - 1, Math.max(0, Math.floor(x))), b = Math.min(CELLS - 1, Math.max(0, Math.floor(y))), p = x - a, q = y - b, o = b * side + a;
    fill(o); fill(o + 1); fill(o + side); fill(o + side + 1);
    return (v[o]! * (1 - p) + v[o + 1]! * p) * (1 - q) + (v[o + side]! * (1 - p) + v[o + side + 1]! * p) * q;
  };
  const height = (d: Vector3) => read(d, 'h') ?? (outside ??= groundHeight(w, cell.level))([...d]), broken = (d: Vector3) => read(d, 'rubble') ?? 0;
  if (!w.living || !wet(w.living.planet)) return { height, broken };
  const depth = (d: Vector3) => { const h = height(d); if (h < 0) return -h; const v = read(d, 'water') ?? 0; return v <= 0.125 ? 0 : Math.max(0.05, DEEP_M * Math.max(0, 2 * v - 1) ** 2); };
  const { globe } = w.living, seasons = (d: Vector3) => sampleClimateMonths(globe.seasonal, d, height(d), finerClimate(globe, [...d]));
  const climate = (d: Vector3) => {
    const year = seasons(d), mean = (of: (m: ClimateMonthEntry) => number) => year.reduce((sum, m) => sum + of(m), 0) / year.length;
    return { kelvin: mean(m => m.kelvin), rainMm: mean(m => m.rainMm) };
  };
  return { height, broken, depth, seasons, climate, water: d => { const h = height(d); return h < 0 ? 0 : (read(d, 'water') ?? 0) > 0.125 ? h : null; } };
}
