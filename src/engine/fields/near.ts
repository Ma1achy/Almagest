/** The shared fields of one piece of ground, with the present ground as owner of what no kind owns yet. The same in a worker, where things are placed, and on the page. */
import { CELLS, faceOf } from '../../core/math/cube';
import { groundHeight, sheetPlaces, world, type Land, type Sheet, type World } from '../../kinds/planet/land/ground/relief';
import { finerClimate } from '../../kinds/planet/living/globe';
import { sampleClimateMonths, type ClimateMonthEntry } from '../../makers/land/climate';
import { DEEP_M, type LivingSheet } from '../../kinds/planet/living/ground/relief';
import { wet } from '../../kinds/planet/living/record';
import type { AnyKind, Cell } from '../kind';
import type { Fields } from './index';
import { materialRow, type V3 } from '../../core/matter/types';
import { substance } from '../matter/surface/substances';
import { newFields } from './stubs';

/** What the present ground says of a place: metres over the sphere, and broken rock, 0 to 1. */
export interface GroundNow { height(d: V3): number; broken(d: V3): number; /** Level of the sea, a lake or a river over this place, m; null where it is dry. */ water?(d: V3): number | null; /** Of that water, m; 0 where it is dry. */ depth?(d: V3): number; seasons?(d: V3): readonly ClimateMonthEntry[]; climate?(d: V3): { kelvin: number; rainMm: number } }
/** Under this topic the workers that place things are told the maps of living planets (kinds/planet/living/ground/relief.ts, MapNote). */
export const GROUND_MAP = 'ground map';
/** The solid rock of the present ground's worlds. Its loose cover is known to the ground's own shader only. */
const ROCK = materialRow({ sub: [substance('basalt'), 0xffffffff, 0xffffffff, 0xffffffff], rough: 0.5 });
export const LEVEL_GROUND: GroundNow = { height: () => 0, broken: () => 0.3 };

/** `on`: the kinds switched on; those that own or change a field are asked. */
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

/** The last few worlds of this thread: making one takes a while. */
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

/**
 * The ground of one cell from a sheet of 65 x 65 places, straight between them: some 40 times as quick as asking place by place. Only the places that are read are worked out. Between two of them, a 64th of the
 * cell apart, small bumps are missed: sink what stands there a little. Places outside the cell are worked out one by one.
 */
function groundPage(w: World, cell: Cell): GroundNow {
  const [face, i, j] = cell.at, nodes = CELLS / 2 * 2 ** cell.level, side = CELLS + 1;
  type Samples = Pick<Sheet, 'h' | 'rubble'> & Partial<Pick<LivingSheet, 'water'>>;
  let s: Samples | null = null, fill: (i: number) => void = () => {}, outside: ((d: [number, number, number]) => number) | null = null;
  const read = (d: V3, field: keyof Samples): number | null => {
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
  const height = (d: V3) => read(d, 'h') ?? (outside ??= groundHeight(w, cell.level))([...d]), broken = (d: V3) => read(d, 'rubble') ?? 0;
  if (!w.living || !wet(w.living.planet)) return { height, broken };
  // Under the sea, or where fresh water covers a quarter of the place or more (LivingSheet.water).
  // The sheet keeps share and depth of fresh water in one number: 0 to 0.5 the share, on to 1 the root of the depth over DEEP_M.
  const depth = (d: V3) => { const h = height(d); if (h < 0) return -h; const v = read(d, 'water') ?? 0; return v <= 0.125 ? 0 : Math.max(0.05, DEEP_M * Math.max(0, 2 * v - 1) ** 2); };
  const { globe } = w.living, seasons = (d: V3) => sampleClimateMonths(globe.seasonal, d, height(d), finerClimate(globe, [...d]));
  const climate = (d: V3) => {
    const year = seasons(d), mean = (of: (m: ClimateMonthEntry) => number) => year.reduce((sum, m) => sum + of(m), 0) / year.length;
    return { kelvin: mean(m => m.kelvin), rainMm: mean(m => m.rainMm) };
  };
  return { height, broken, depth, seasons, climate, water: d => { const h = height(d); return h < 0 ? 0 : (read(d, 'water') ?? 0) > 0.125 ? h : null; } };
}
