// Hands memory to the WebAssembly loops of kernels.wasm.ts (source: tools/objects/universe/kernels.as.ts).
// The work space (some 60 MB while a tile is made) is dropped by `release`.
import bytes from './kernels.wasm';
import { log, turn } from './det';

interface Exports {
  memory: WebAssembly.Memory;
  reserve(bytes: number): void; scratch(p: number): void;
  noise(out: number, x: bigint, y: bigint, z: bigint, n: number, band: bigint, seed: bigint, rho: number, cosine: number): void;
  plan(n: number, turns: number, radices: number, count: number, a: number, b: number): void;
  waves(w: number, n: number, m: number, wide: number, re: number, im: number, t1: number, t2: number): void;
  field(re: number, im: number, n: number, m: number, wide: number, gain: number, top: number, axis: number, lo: number, size: number, out: number, t1: number, t2: number, t3: number): void;
  refine(from: number, px: number, py: number, pz: number, pn: number, x: number, y: number, z: number, n: number, out: number, t1: number, t2: number): void;
  laplacian(f: number, n: number, out: number): void;
  blend(f: number, l1: number, l2: number, l3: number, a: number, b: number, c: number, count: number, out: number): void;
  peak(f: number, n: number, from: number, to: number, least: number): number;
  largest(f: number, size: number, dx: number, dy: number, dz: number, n: number): number;
  pack(f: number, size: number, dx: number, dy: number, dz: number, n: number, s: number, out: number): void;
  unpack(d: number, count: number, s: number, out: number): void;
  tides(X: number, Y: number, Z: number, n: number, h: number, out: number, big: number): void;
}
let module: WebAssembly.Module | undefined, live: Exports | undefined, FIXED = 0, top = 0, planned = 0;
const NU = 8192, NV = 1024, MAX_N = 256;

/** sqrt(-2 ln u) and cos(2 pi v), quadratic between knots. */
function tables(out: Float64Array) {
  const sc = { s: 0, c: 0 }, fill = (at: number, n: number, q: (x: number) => number, from: number) => {
    for (let i = from; i < n; i++) { const a = q(i / n), m = q((i + 0.5) / n), b = q((i + 1) / n), o = at + 3 * i; out[o] = a; out[o + 1] = 4 * m - 3 * a - b; out[o + 2] = 2 * a + 2 * b - 4 * m; }
  };
  fill(0, NU, u => Math.sqrt(-2 * log(Math.min(u, 1 - 1e-13))), 1);
  fill(3 * NU, NV, v => { turn(v, sc); return sc.c; }, 0);
}
let table: Float64Array | undefined;
export function kernels(): Exports {
  if (live) return live;
  module ??= new WebAssembly.Module(Uint8Array.from(atob(bytes), c => c.charCodeAt(0)));
  live = new WebAssembly.Instance(module, { env: { abort() { throw new Error('kernel'); } } }).exports as unknown as Exports;
  if (!table) tables(table = new Float64Array(3 * (NU + NV)));
  // fixed part: tables, turns, radices, two work lines, scratch
  FIXED = 1024; live.reserve(FIXED + table.byteLength + MAX_N * 8 + 64 + MAX_N * 64 + 1024);
  new Float64Array(live.memory.buffer, FIXED, table.length).set(table);
  top = FIXED + table.byteLength + MAX_N * 8 + 64 + MAX_N * 64 + 1024;
  live.scratch(top - 1024); planned = 0;
  return live;
}
export function release() { live = undefined; }

const base = () => FIXED + table!.byteLength;
/** Start handing out memory anew. */
export function clear() { kernels(); top = Math.ceil((base() + MAX_N * 8 + 64 + MAX_N * 64 + 1024) / 16) * 16; }
/** Room for n floats (and a little more, since loops write in fours). */
export function room(n: number) { const p = top; top += Math.ceil((n + 8) / 4) * 16; kernels().reserve(top + 64); return p; }
export const mark = () => top;
export const back = (p: number) => { top = p; };
export const floats = (p: number, n: number) => new Float32Array(kernels().memory.buffer, p, n);

export function setLength(n: number) {
  const k = kernels();
  if (planned === n) return;
  const turns = base(), r = turns + MAX_N * 8, a = Math.ceil((r + 64) / 16) * 16, t = new Float32Array(k.memory.buffer, turns, 2 * n), radices: number[] = [], sc = { s: 0, c: 0 };
  for (let i = 0; i < n; i++) { turn(i / n, sc); t[2 * i] = sc.c; t[2 * i + 1] = -sc.s; }
  let m = n;
  for (const q of [4, 2, 3, 5]) while (m % q === 0) { radices.push(q); m /= q; }
  if (m !== 1 || n % 4 || n > MAX_N) throw new RangeError(`Length ${n}`);
  new Int32Array(k.memory.buffer, r, radices.length).set(radices);
  k.plan(n, turns, r, radices.length, a, a + n * 32);
  planned = n;
}
/** Smallest length 2^a 3^b 5^c, a multiple of 4, that holds n. */
export function fastLength(n: number) { for (let m = Math.ceil(n / 4) * 4; ; m += 4) { let r = m; for (const p of [2, 3, 5]) while (r % p === 0) r /= p; if (r === 1) return m; } }

export interface Waves { n: number; m: number; wide: number; re: number; im: number }
/** Noise of the cells from (x, y, z) on, n^3 of them, at `out`. */
export function noise(out: number, x: number, y: number, z: number, n: number, band: number, seed: number) {
  kernels().noise(out, BigInt(x), BigInt(y), BigInt(z), n, BigInt(band), BigInt(seed), FIXED, FIXED + 24 * NU);
}
/** Waves of the real cube at w. Its memory and all after it may be used again afterwards. */
export function wavesOf(w: number, n: number, m: number, re: number, im: number): Waves {
  setLength(n);
  const wide = Math.ceil((m + 1) / 4) * 4, my = 2 * m + 1, keep = mark(), t1 = room(2 * n * n * wide), t2 = room(2 * n * my * wide);
  kernels().waves(w, n, m, wide, re, im, t1, t2);
  back(keep);
  return { n, m, wide, re, im };
}
export const waveRoom = (m: number) => (2 * m + 1) ** 2 * Math.ceil((m + 1) / 4) * 4;
/** Adds the field of these waves, times gain(|k|^2) and, for axis 0 to 2, i k_axis, to out. */
export function addField(w: Waves, gain: Float64Array, axis: number, lo: number, size: number, out: number) {
  setLength(w.n);
  const keep = mark(), my = 2 * w.m + 1, g = room(gain.length), t1 = room(2 * size * my * w.wide), t2 = room(2 * size * w.wide), t3 = room(16 * w.wide);
  floats(g, gain.length).set(gain);
  kernels().field(w.re, w.im, w.n, w.m, w.wide, g, gain.length, axis, lo, size, out, t1, t2, t3);
  back(keep);
}
