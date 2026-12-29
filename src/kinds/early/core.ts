/**
 * The first light and the web of matter, by the makers of cloud/cmb and cloud/early-universe in Rust run as wasm (core/). This file only asks them, in a worker.
 * What the old solver found (tools/objects/cmb/make-tables.py) comes beside it in tables.bin.
 */
import { heldFile, wasmCore } from '../../core/wasm';

export type Triple = readonly [number, number, number];
interface Core {
  memory: WebAssembly.Memory; at(): number; size(): number; room(n: number): number; file(n: number): number; load(): void; clear(): void;
  project(what: number, bottom: number, top: number, seed: number, x: number, y: number, z: number): void;
  sky(nlat: number, row: number, rows: number, col: number, cols: number, top: number, random: number, rings: number, seed: number, x: number, y: number, z: number): void;
  bake(seed: number, i0: number, i1: number, j0: number, j1: number): void; depth(dr: number): number;
  deflection(rings: number): void; rings(n: number): void; merger(w: number, h: number, step: number, row: number, rows: number, n: number): void;
  blurred(n: number): void; fronts(n: number, na: number, nb: number, row: number, rows: number): void; cleared(nx: number, ny: number, nz: number, step: number): void;
}
const CORE = wasmCore<Core>('early', () => new URL('./early.wasm', import.meta.url), 'af53e5b7ace4');
export const TABLES = heldFile('first light', () => new URL('./tables.bin', import.meta.url));
export const EARLY_MAKER = CORE.version;

const loaded = new WeakSet<Core>();
/** Copies the answer out. */
function ask(given: ArrayLike<number> | null, f: (c: Core) => void): Float32Array<ArrayBuffer> {
  return CORE.ask(c => {
    if (!loaded.has(c)) { const b = new Uint8Array(TABLES.bytes()); const at = c.file(b.length); new Uint8Array(c.memory.buffer, at, b.length).set(b); c.load(); loaded.add(c); }
    if (given) { const at = c.room(given.length); new Float64Array(c.memory.buffer, at, given.length).set(given); }
    f(c);
    const at = c.at(); return new Float32Array(c.memory.buffer.slice(at, at + 4 * c.size()));
  });
}
/** Lets go of the maker's memory, up to 300 MB while it works: the next question starts a new one. */
export const letGo = () => CORE.drop();

export const SOURCES = ['temperature', 'polarisation', 'bending'] as const;
/** Along unit vectors, noise bands bottom to top: dT/T; the potential of polarisation; that of the bending. */
export const project = (what: (typeof SOURCES)[number], directions: ArrayLike<number>, bottom: number, top: number, seed: number, from: Triple = [0, 0, 0]) =>
  ask(directions, c => c.project(SOURCES.indexOf(what), bottom, top, seed, ...from));

/** Rings of a whole sky. */
export const RINGS = 1536;
/** Noise bands of the whole sky from the shared field; what is finer is drawn at random from the spectrum, as the old map has it. */
export const SKY_TOP = 5;
export const BEND_RINGS = 384;
/** dT/T on rows x cols points of the whole sky, bent by the matter in front. `bend`: potential on BEND_RINGS rings, or null. */
export const skyPiece = (row: number, rows: number, col: number, cols: number, seed: number, from: Triple, bend: ArrayLike<number> | null, rings = RINGS) =>
  ask(bend, c => c.sky(rings, row, rows, col, cols, SKY_TOP, 1, bend ? BEND_RINGS : 0, seed, ...from));

/** The curved slab about an axis from home: half width and height at the layer's middle, step across, step in depth, cMpc; noise bands. */
export interface Slab { axis: Triple; half: readonly [number, number]; du: number; dr: number; bands: number }
/** Columns [i0, i1) of rows [j0, j1) of a slab: dT/T, ripple of the electrons, potential of the velocity; depth goes fastest. */
export const bakePart = (s: Slab, seed: number, i0: number, i1: number, j0: number, j1: number) => ask([...s.axis, ...s.half, s.du, s.dr, s.bands], c => c.bake(seed, i0, i1, j0, j1));
/** Its depth, points. */
export const slabDepth = (dr: number): number => { let n = 0; ask(null, c => { n = c.depth(dr); }); return n; };
/** Slopes of the bending's potential, rows of rings from the south: with the angle from the pole, along the ring. */
export const deflection = (potential: ArrayLike<number>, rings: number) => ask(potential, c => c.deflection(rings));
export const ringAngles = (n: number) => ask(null, c => c.rings(n));
/** The merging clusters of cluster.png: 960 x 540 points over 32 x 18 minutes of arc. */
export const CLUSTER = { w: 960, h: 540, step: 32 / 60 * Math.PI / 180 / 960, steps: 110, rows: 54 } as const;
export const clusterPart = (row: number, rows: number) => ask(null, c => c.merger(CLUSTER.w, CLUSTER.h, CLUSTER.step, row, rows, CLUSTER.steps));

/** A source of light in a block of gas, box units (glow_view.py): its place; the cloud round it: strength, width, steepness, and a swept shell's radius and strength; finer threads: strength and scale. */
export interface Site { at: Triple; core: readonly [number, number, number, number, number]; threads: readonly [number, number]; seed: number; /** Atoms a cm^3 at the mean, cm across the box, photons a second, seconds, clumping. */ n0: number; across: number; photons: number; seconds: number; clump: number; /** Two cones of light about an axis; cosine 1: all ways. */ axis: Triple; cosine: number }
export const FRONT = { a: 128, b: 256 } as const;
/** Matter on n^3 cells, blurred by .9 of a cell. */
export const blurred = (matter: ArrayLike<number>, n: number) => ask(matter, c => c.blurred(n));
/** Radius, box units, that the light reaches in each direction: rows of the cosine of the angle from z, points round it. */
export function fronts(s: Site, gas: ArrayLike<number>, n: number, row = 0, rows: number = FRONT.a) {
  const g = new Float64Array(20 + gas.length); g.set([...s.at, ...s.core, ...s.threads, s.seed, s.n0, s.across, s.photons, s.seconds, s.clump, ...s.axis, s.cosine]); g.set(gas, 20);
  return ask(g, c => c.fronts(n, FRONT.a, FRONT.b, row, rows));
}
export interface ClearGas { radii: number[]; growth: number[]; need: number[]; raw: number[]; true: number[] }
/** Growth at which each cell of a box of today's linear density is first inside a bubble of clear gas (gas.py bubble_growth, with its clock). `t`: clear-gas.json. */
export const clearedAt = (t: ClearGas, density: ArrayLike<number>, n: Triple, step: number) => ask([t.radii.length, t.growth.length, t.raw.length, ...t.radii, ...t.growth, ...t.need, ...t.raw, ...t.true, ...Array.from(density)], c => c.cleared(...n, step));
