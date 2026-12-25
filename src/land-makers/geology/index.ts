/** The maker of cloud/planet-geology, whole, in Rust (core/), run as wasm in the workers that make pages of ground. Build: see core/Cargo.toml, then copy geology.wasm here. */
import { wasmCore } from '../../engine/wasm';
import { giveMaker, madeBy, type Maker } from '../core';

export const GEOLOGIES = ['terra', 'rust', 'forge', 'rime', 'anvil', 'ember'] as const;
export type Geology = (typeof GEOLOGIES)[number];
/** Size, m, and gravity, m s-2 (core/src/record.rs). */
export const GEOLOGY: Record<Geology, { radiusM: number; gravity: number }> = { terra: { radiusM: 6.371e6, gravity: 9.81 }, rust: { radiusM: 3.39e6, gravity: 3.71 }, forge: { radiusM: 1.82e6, gravity: 1.8 }, rime: { radiusM: 1.56e6, gravity: 1.31 }, anvil: { radiusM: 2.1e6, gravity: 2.6 }, ember: { radiusM: 7.6e6, gravity: 13.5 } };
/** Nested squares round a place, coarse to fine: rivers, beds and forms worked out there. `at`: its direction; `halves`: half their widths, m; `cells` a side. */
export interface GeoSite { at: readonly [number, number, number]; halves: readonly number[]; cells: number; steps: number; /** x, y, z, turn, seed */ arch?: readonly number[]; spring?: readonly number[] }
export interface GeoWorld { geology: Geology; /** Cells a side of a cube's face. */ cells: number; site?: GeoSite }
/** Numbers for each node of `geoSheet` (core/src/door.rs, SPOT). */
export const GEO = { h: 0, sent: 1, warm: 4, melt: 5, water: 6, deep: 7, crack: 8, all: 10 } as const;

interface Core extends Maker { open(which: number, n: number): void; site(halves: number, cells: number, steps: number, arch: number, spring: number): void; heights(n: number, fp: number): void; sheet(nx: number, ny: number, fp: number): void }
const core = wasmCore<Core>('geology', () => new URL('./geology.wasm', import.meta.url), '9cb8a49a60ab');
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
