// source: cloud/cmb, cloud/early-universe, tools/studies/objects/cmb/make-tables.py
import { heldFile, loadMakerFile, wasmCore } from '../../../core/loading/wasm';
import type { FileFault } from '../../../core/loading/held-file';
import { succeeded, type Result } from '../../../core/result';

export type Triple = readonly [number, number, number];
interface Core {
  memory: WebAssembly.Memory; at(): number; size(): number; room(n: number): number; file(n: number): number; load(): number; clear(): void;
  project(what: number, bottom: number, top: number, seed: number, x: number, y: number, z: number): void;
  sky(nlat: number, row: number, rows: number, col: number, cols: number, top: number, random: number, rings: number, seed: number, x: number, y: number, z: number): void;
  bake(seed: number, i0: number, i1: number, j0: number, j1: number): void; depth(dr: number): number;
  deflection(rings: number): void; rings(n: number): void; merger(w: number, h: number, step: number, row: number, rows: number, n: number): void;
  blurred(n: number): void; fronts(n: number, na: number, nb: number, row: number, rows: number): void; cleared(nx: number, ny: number, nz: number, step: number): void;
}
const CORE = wasmCore<Core>('early', () => new URL('./early.wasm', import.meta.url), 'b8f3f937e771');
export const TABLES = heldFile('first light', () => new URL('./tables.bin', import.meta.url));
export const EARLY_MAKER = CORE.version;
export const earlyReady = (onHere?: () => void): boolean => CORE.here(onHere) && TABLES.here(onHere);
export async function earlySoon(): Promise<Result<void, FileFault>> {
  const [program, tables] = await Promise.all([CORE.soon(), TABLES.soon()]);
  if (!program.ok) return program;
  if (!tables.ok) return tables;
  return succeeded(undefined);
}

const loaded = new WeakSet<Core>();
function ask(given: ArrayLike<number> | null, f: (c: Core) => void): Float32Array<ArrayBuffer> {
  return CORE.ask(c => {
    if (!loaded.has(c)) { const b = new Uint8Array(TABLES.loaded()); const at = c.file(b.length); new Uint8Array(c.memory.buffer, at, b.length).set(b); loadMakerFile('first light', b.length, c.load()); loaded.add(c); }
    if (given) { const at = c.room(given.length); new Float64Array(c.memory.buffer, at, given.length).set(given); }
    f(c);
    const at = c.at(); return new Float32Array(c.memory.buffer.slice(at, at + 4 * c.size()));
  });
}

export const SOURCES = ['temperature', 'polarisation', 'bending'] as const;
export const project = (what: (typeof SOURCES)[number], directions: ArrayLike<number>, bottom: number, top: number, seed: number, from: Triple = [0, 0, 0]) =>
  ask(directions, c => c.project(SOURCES.indexOf(what), bottom, top, seed, ...from));

export const RINGS = 1536;
export const SKY_TOP = 5;
export const BEND_RINGS = 384;
export function smoothRings(want: number): number {
  let n = Math.min(RINGS, Math.max(48, Math.ceil(want)));
  while (n < RINGS) {
    let q = n;
    for (const p of [2, 3, 5]) while (q % p === 0) q /= p;
    if (q === 1) return n;
    n++;
  }
  return RINGS;
}
export const skyPiece = (row: number, rows: number, col: number, cols: number, seed: number, from: Triple, bend: ArrayLike<number> | null, rings = RINGS, top = SKY_TOP) =>
  ask(bend, c => c.sky(rings, row, rows, col, cols, top, 1, bend ? BEND_RINGS : 0, seed, ...from));

export interface Slab { axis: Triple; half: readonly [number, number]; du: number; dr: number; bands: number }
export const bakePart = (s: Slab, seed: number, i0: number, i1: number, j0: number, j1: number) => ask([...s.axis, ...s.half, s.du, s.dr, s.bands], c => c.bake(seed, i0, i1, j0, j1));
export const slabDepth = (dr: number): number => { let n = 0; ask(null, c => { n = c.depth(dr); }); return n; };
export const deflection = (potential: ArrayLike<number>, rings: number) => ask(potential, c => c.deflection(rings));
export const ringAngles = (n: number) => ask(null, c => c.rings(n));
export const CLUSTER = { w: 960, h: 540, step: 32 / 60 * Math.PI / 180 / 960, steps: 110, rows: 54 } as const;
export const clusterPart = (row: number, rows: number) => ask(null, c => c.merger(CLUSTER.w, CLUSTER.h, CLUSTER.step, row, rows, CLUSTER.steps));

// source: cloud/early-universe glow_view.py
export interface Site {
  at: Triple;
  core: readonly [number, number, number, number, number];
  threads: readonly [number, number];
  seed: number;
  n0: number;
  across: number;
  photons: number;
  seconds: number;
  clump: number;
  axis: Triple;
  cosine: number;
}
export const FRONT = { a: 128, b: 256 } as const;
export const blurred = (matter: ArrayLike<number>, n: number) => ask(matter, c => c.blurred(n));
export function fronts(s: Site, gas: ArrayLike<number>, n: number, row = 0, rows: number = FRONT.a) {
  const g = new Float64Array(20 + gas.length); g.set([...s.at, ...s.core, ...s.threads, s.seed, s.n0, s.across, s.photons, s.seconds, s.clump, ...s.axis, s.cosine]); g.set(gas, 20);
  return ask(g, c => c.fronts(n, FRONT.a, FRONT.b, row, rows));
}
export interface ClearGas { radii: number[]; growth: number[]; need: number[]; raw: number[]; true: number[] }
// source: cloud/early-universe gas.py (bubble_growth)
export const clearedAt = (t: ClearGas, density: ArrayLike<number>, n: Triple, step: number) => ask([t.radii.length, t.growth.length, t.raw.length, ...t.radii, ...t.growth, ...t.need, ...t.raw, ...t.true, ...Array.from(density)], c => c.cleared(...n, step));
