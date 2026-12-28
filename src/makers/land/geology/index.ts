import { madeRecord } from '../../../core/maker-request';
// source: cloud/planet-geology
import { wasmCore } from '../../../core/wasm';
import { giveMaker, madeBy, type Maker } from '../core';

export const GEOLOGIES = ['terra', 'rust', 'forge', 'rime', 'anvil', 'ember'] as const;
export type Geology = (typeof GEOLOGIES)[number];
/** Size, m, and gravity, m s-2 (makers/land/geology/core/src/record.rs). */
export const GEOLOGY: Record<Geology, { radiusM: number; gravity: number }> = { terra: { radiusM: 6.371e6, gravity: 9.81 }, rust: { radiusM: 3.39e6, gravity: 3.71 }, forge: { radiusM: 1.82e6, gravity: 1.8 }, rime: { radiusM: 1.56e6, gravity: 1.31 }, anvil: { radiusM: 2.1e6, gravity: 2.6 }, ember: { radiusM: 7.6e6, gravity: 13.5 } };
/** Nested squares round a place, coarse to fine: rivers, beds and forms worked out there. `at`: its direction; `halves`: half their widths, m; `cells` a side. */
export interface GeoSite { at: readonly [number, number, number]; halves: readonly number[]; cells: number; steps: number;   arch?: readonly number[]; spring?: readonly number[] }
export interface GeoWorld { geology: Geology;   cells: number; site?: GeoSite }
export const GEO = { h: 0, sent: 1, warm: 4, melt: 5, water: 6, deep: 7, crack: 8, all: 10 } as const;

interface Core extends Maker { open(which: number, n: number): number; site(halves: number, cells: number, steps: number, arch: number, spring: number): number; crust(coarse: number, fine: number, every: number): number; crust_part(k: number): number; heights(n: number, fp: number): number; sheet(nx: number, ny: number, fp: number): number }
const core = wasmCore<Core>('geology', () => new URL('./geology.wasm', import.meta.url), 'dd50f229197e');
let world = '', place = '';
function ask<T>(w: GeoWorld, f: (c: Core) => T): T {
  const globe = `${w.geology} ${w.cells}`, spot = JSON.stringify(w.site ?? null), had = globe === world, stands = had && spot === place;
  if (!had && world) core.drop();
  world = place = '';
  const made = core.ask(c => {
    if (!had) madeRecord(c.open(GEOLOGIES.indexOf(w.geology), w.cells), 'geology open');
    if (!stands) { const s = w.site ?? { at: [0, 0, 1], halves: [], cells: 0, steps: 0 } as GeoSite; giveMaker(c, [...s.at, ...s.halves, ...s.arch ?? [], ...s.spring ?? []]); madeRecord(c.site(s.halves.length, s.cells, s.steps, s.arch ? 1 : 0, s.spring ? 1 : 0), 'geology site'); }
    return f(c);
  });
  world = globe; place = spot;
  return made;
}
/** Heights, m, at directions (three numbers each) for a pixel `fp` m wide. */
export const geoHeights = (w: GeoWorld, dirs: ArrayLike<number>, fp: number): Float32Array => ask(w, c => { giveMaker(c, dirs); madeRecord(c.heights(dirs.length / 3, fp), 'geology heights'); return madeBy(c); });
export const geoSheet = (w: GeoWorld, dirs: ArrayLike<number>, nx: number, ny: number, fp: number): Float32Array => ask(w, c => { giveMaker(c, dirs); madeRecord(c.sheet(nx, ny, fp), 'geology sheet'); return madeBy(c); });

/** What a grown world's crust is worked out from (makers/land/geology/core/src/record.rs). Gyr, W/m2, K, m of rain a year, bar. */
export interface CrustCauses { seed: number; radiusM: number; gravity: number; age: number; heat: number; warmth: number;   swing: number;   sea: number; land: number;   grain: number; ice?: boolean; rain: number; air: number; pull: number }
export const CRUST = { h: 0, thickKm: 1, floorAge: 2, strain: 3, built: 4, plate: 5, edge: 6, speed: 7, edgeKm: 8, heat: 9, quakes: 10, uplift: 11, fold: 12, all: 13 } as const;
export const PLATE_ROW = 8, VENT_ROW = 8, EDGE_ROW = 8;
export interface CrustMaps { fine: number; coarse: number; nodes: Float32Array<ArrayBuffer>; plates: Float32Array<ArrayBuffer>; vents: Float32Array<ArrayBuffer>; edges: Float32Array<ArrayBuffer>; ages: Float32Array<ArrayBuffer> }
export function crustMaps(w: CrustCauses, coarse: number, fine: number, every = 0): CrustMaps {
  const c = core.own(), part = (k: number) => { madeRecord(c.crust_part(k), 'geology crust_part'); return madeBy(c); };
  giveMaker(c, [w.seed, w.radiusM, w.gravity, w.age, w.heat, w.warmth, w.swing, w.sea, w.land, w.grain, Number(!!w.ice), w.rain, w.air, w.pull]); madeRecord(c.crust(coarse, fine, every), 'geology crust');
  return { fine, coarse, nodes: part(0), plates: part(1), vents: part(2), edges: part(3), ages: part(4) };
}
