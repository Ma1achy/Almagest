// source: cloud/ocean-2
import { madeRecord } from '../../../core/loading/maker-request';
import { wasmCore } from '../../../core/loading/wasm';

export interface Core {
  memory: WebAssembly.Memory;
  at(): number;
  size(): number;
  room(n: number): number;
  glint(el: number, az: number): number;
  sea(
    gravity: number, wind: number, way: number, fetchM: number, hours: number,
    depthM: number, seed: number, cells: number, bands: number, finestM: number,
  ): number;
  fill(seconds: number): number;
  plan(): number;
  amplitudes(band: number): number;
  patches(band: number): number;
  tiles(band: number): number;
  octave(longestM: number, beta: number, gravity: number, tension: number, seed: number, seconds: number, long: number): number;
  waves(x: number, y: number, dx: number, dy: number, count: number, overM: number): number;
  coast(
    kind: number, heightM: number, periodS: number, way: number, half: number,
    cells: number, x: number, y: number, seed: number,
  ): number;
  surf(x: number, y: number, dx: number, dy: number, count: number, seconds: number): number;
  foam(
    seconds: number, wind: number, gusts: number, way: number,
    half0: number, half1: number, half2: number, half3: number,
    aheadX: number, aheadY: number, cells: number, fineS: number,
  ): number;
  foam_page(k: number): number;
  froth(x: number, y: number, dx: number, dy: number, count: number, overM: number): number;
  lace(): void;
  cover(x: number, y: number, dx: number, dy: number, count: number, life: number, overM: number): number;
  water(chl: number, silt: number, chalk: number, cdom: number, screen: number): number;
  lit(el: number, az: number, wind: number): number;
  shore(cells: number, halfM: number, heightM: number, periodS: number, way: number, gravity: number, stepM: number, lastM: number): number;
  land(place: number, cells: number): number;
  land_map(): number;
  land_surf(x: number, y: number, dx: number, dy: number, count: number, seconds: number, overM: number): number;
}

export const seaCore = wasmCore<Core>('sea', () => new URL('./core.wasm', import.meta.url), '74b3c3b908f8');
export const COASTS = ['beach', 'cove', 'islands', 'rocks', 'lagoon'] as const;
export const answer = (c: Core): Float32Array<ArrayBuffer> =>
  new Float32Array(c.memory.buffer, c.at(), c.size()).slice();

export interface Band {
  cells: number;
  side: number;
  first: number;
  last: number;
  patch: number;
  quick: number;
  along: number;
  across: number;
  swell: number;
  seed: number;
  strength: Float32Array;
  amplitudes: Float32Array;
  patches: Float32Array;
}

export interface Plan {
  height: number;
  peak: number;
  choppy: number;
  ride: number;
  drawn: number;
  winds: number;
  bands: Band[];
  finer: Float32Array;
}

export function planOf(c: Core): Plan {
  madeRecord(c.plan(), 'sea plan');
  const v = answer(c);
  const bits = new Uint32Array(v.buffer);
  const height = v[0]!;
  const peak = v[1]!;
  const choppy = v[2]!;
  const ride = v[3]!;
  const drawn = v[4]!;
  const n = v[5]!;
  const winds = v[6]!;
  const from = 7 + 10 * n;
  const bands = Array.from({ length: n }, (_, i): Band => {
    const o = 7 + 10 * i;
    madeRecord(c.amplitudes(i), 'sea amplitudes');
    const amplitudes = answer(c);
    madeRecord(c.patches(i), 'sea patches');
    return {
      cells: v[o]!,
      side: v[o + 1]!,
      first: v[o + 2]!,
      last: v[o + 3]!,
      patch: v[o + 4]!,
      quick: v[o + 5]!,
      along: v[o + 6]!,
      across: v[o + 7]!,
      swell: v[o + 8]!,
      seed: bits[o + 9]!,
      strength: v.slice(from + i * winds, from + (i + 1) * winds),
      amplitudes,
      patches: answer(c),
    };
  });
  return {
    height,
    peak,
    choppy,
    ride,
    drawn,
    winds,
    bands,
    finer: v.slice(from + n * winds, from + (n + 1) * winds),
  };
}

export const PLACES = ['strand', 'stack', 'storm', 'shingle', 'pass', 'cove', 'pool', 'isle'] as const;
