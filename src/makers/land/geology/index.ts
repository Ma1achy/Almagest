/** The maker of cloud/planet-geology, whole, in Rust (core/), run as wasm in the workers that make pages of ground. Build: see core/Cargo.toml, then copy geology.wasm here. */
import { wasmCore } from '../../../core/wasm';
import { giveMaker, madeBy, type Maker } from '../core';

export const GEOLOGIES = ['terra', 'rust', 'forge', 'rime', 'anvil', 'ember'] as const;
export type Geology = (typeof GEOLOGIES)[number];
/** Size, m, and gravity, m s-2 (makers/land/geology/core/src/record.rs). */
export const GEOLOGY: Record<Geology, { radiusM: number; gravity: number }> = { terra: { radiusM: 6.371e6, gravity: 9.81 }, rust: { radiusM: 3.39e6, gravity: 3.71 }, forge: { radiusM: 1.82e6, gravity: 1.8 }, rime: { radiusM: 1.56e6, gravity: 1.31 }, anvil: { radiusM: 2.1e6, gravity: 2.6 }, ember: { radiusM: 7.6e6, gravity: 13.5 } };
/** Nested squares round a place, coarse to fine: rivers, beds and forms worked out there. `at`: its direction; `halves`: half their widths, m; `cells` a side. */
export interface GeoSite { at: readonly [number, number, number]; halves: readonly number[]; cells: number; steps: number; /** x, y, z, turn, seed */ arch?: readonly number[]; spring?: readonly number[] }
export interface GeoWorld { geology: Geology; /** Cells a side of a cube's face. */ cells: number; site?: GeoSite }
/** Numbers for each node of `geoSheet` (core/src/door.rs, SPOT). */
export const GEO = { h: 0, sent: 1, warm: 4, melt: 5, water: 6, deep: 7, crack: 8, all: 10 } as const;

interface Core extends Maker { open(which: number, n: number): void; site(halves: number, cells: number, steps: number, arch: number, spring: number): void; crust(coarse: number, fine: number, every: number): void; crust_part(k: number): void; heights(n: number, fp: number): void; sheet(nx: number, ny: number, fp: number): void }
const core = wasmCore<Core>('geology', () => new URL('./geology.wasm', import.meta.url), 'e565eb70b3b3');
let world = '', place = '';
/** One world is held; one of 512 cells takes some 200 MB and ten to forty seconds. A place on it takes up to a minute more, and another place on the same world does not make the world again. */
function ask<T>(w: GeoWorld, f: (c: Core) => T): T {
  const globe = `${w.geology} ${w.cells}`, spot = JSON.stringify(w.site ?? null), had = globe === world, stands = had && spot === place;
  if (!had && world) core.drop();
  world = place = '';
  const made = core.ask(c => {
    if (!had) c.open(GEOLOGIES.indexOf(w.geology), w.cells);
    // Without a place its frame stands at the pole, as `open` leaves it.
    if (!stands) { const s = w.site ?? { at: [0, 0, 1], halves: [], cells: 0, steps: 0 } as GeoSite; giveMaker(c, [...s.at, ...s.halves, ...s.arch ?? [], ...s.spring ?? []]); c.site(s.halves.length, s.cells, s.steps, s.arch ? 1 : 0, s.spring ? 1 : 0); }
    return f(c);
  });
  world = globe; place = spot;
  return made;
}
/** Heights, m, at directions (three numbers each) for a pixel `fp` m wide. */
export const geoHeights = (w: GeoWorld, dirs: ArrayLike<number>, fp: number): Float32Array => ask(w, c => { giveMaker(c, dirs); c.heights(dirs.length / 3, fp); return madeBy(c); });
export const geoSheet = (w: GeoWorld, dirs: ArrayLike<number>, nx: number, ny: number, fp: number): Float32Array => ask(w, c => { giveMaker(c, dirs); c.sheet(nx, ny, fp); return madeBy(c); });

/** What a grown world's crust is worked out from (makers/land/geology/core/src/record.rs). Gyr, W/m2, K, m of rain a year, bar. */
export interface CrustCauses { seed: number; radiusM: number; gravity: number; age: number; heat: number; warmth: number; /** K from equator to pole. */ swing: number; /** Shares of the surface under the sea, and of thick crust. */ sea: number; land: number; /** Low: one great land. High: many. */ grain: number; ice?: boolean; rain: number; air: number; /** Plates at the Earth's heat and size, mm a year; the world's own heat and size say the rest. */ pull: number }
/** Numbers for each node, plate, volcano and line between plates, in the order of makers/land/geology/core/src/crust.rs. */
export const CRUST = { h: 0, thickKm: 1, floorAge: 2, strain: 3, built: 4, plate: 5, edge: 6, speed: 7, edgeKm: 8, heat: 9, quakes: 10, uplift: 11, fold: 12, all: 13 } as const;
export const PLATE_ROW = 8, VENT_ROW = 8, EDGE_ROW = 8;
export interface CrustMaps { fine: number; coarse: number; nodes: Float32Array<ArrayBuffer>; plates: Float32Array<ArrayBuffer>; vents: Float32Array<ArrayBuffer>; edges: Float32Array<ArrayBuffer>; ages: Float32Array<ArrayBuffer> }
/** The large shapes of a grown world and what lies below them. In a core of its own, which goes with its memory. `every`: steps of 4 million years between the earlier times that are kept, 0 none. */
export function crustMaps(w: CrustCauses, coarse: number, fine: number, every = 0): CrustMaps {
  const c = core.own(), part = (k: number) => { c.crust_part(k); return madeBy(c); };
  giveMaker(c, [w.seed, w.radiusM, w.gravity, w.age, w.heat, w.warmth, w.swing, w.sea, w.land, w.grain, Number(!!w.ice), w.rain, w.air, w.pull]); c.crust(coarse, fine, every);
  return { fine, coarse, nodes: part(0), plates: part(1), vents: part(2), edges: part(3), ages: part(4) };
}
