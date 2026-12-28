import { instantiateWasmAsync } from '../../../core/loading/wasm';
import { broken } from '../../../core/result';
import type { Moment as Time } from '../../../universe/time/clock';
import type { Bands } from '../../../core/physics/light/emission/bands';

interface Exports {
  memory: WebAssembly.Memory;
  room(n: number): number;
  free_room(p: number, n: number): void;
  out_len(d: number): number;
  disc_make(p: number): number;
  disc_free(d: number): void;
  disc_unit(d: number): number;
  disc_rows(d: number): number;
  disc_law(d: number): number;
  disc_clocks(d: number, hi: bigint, lo: bigint): number;
  disc_bands(d: number, p: number, n0: number, n1: number, n2: number, scale: number): number;
}
const W_PER_ERG_CM2 = 1e-3;
const EXPORT_FNS = ['room', 'free_room', 'out_len', 'disc_make', 'disc_free', 'disc_unit', 'disc_rows', 'disc_law', 'disc_clocks', 'disc_bands'] as const;
const isExports = (raw: unknown): raw is Exports => {
  if (typeof raw !== 'object' || raw === null) return false;
  const r = raw as Record<string, unknown>;
  return r.memory instanceof WebAssembly.Memory && EXPORT_FNS.every(name => typeof r[name] === 'function');
};

export class DiscTables {
  private constructor(private readonly x: Exports, private readonly d: number) {}
  static async make(wasm: BufferSource, numbers: readonly number[]): Promise<DiscTables> {
    const loaded = await instantiateWasmAsync<Exports>('disc core', wasm);
    if (!loaded.ok) broken(loaded.error.message);
    if (!isExports(loaded.value)) broken('disc core wasm exports missing');
    const x = loaded.value;
    const p = x.room(13); new Float64Array(x.memory.buffer, p, 13).set(numbers);
    const d = x.disc_make(p); x.free_room(p, 13);
    return new DiscTables(x, d);
  }
  private take(p: number): Float32Array { return new Float32Array(this.x.memory.buffer, p, this.x.out_len(this.d)).slice(); }
  private with(v: ArrayLike<number>, f: (p: number) => number): Float32Array {
    const n = Math.max(v.length, 1), p = this.x.room(n); new Float64Array(this.x.memory.buffer, p, n).set(v);
    const o = this.take(f(p)); this.x.free_room(p, n); return o;
  }
  get unitS(): number { return this.x.disc_unit(this.d); }
  rows(): Float32Array { return this.take(this.x.disc_rows(this.d)); }
  law(): Float32Array { return this.take(this.x.disc_law(this.d)); }
  clocks(t: Time): Float32Array { return this.take(this.x.disc_clocks(this.d, t >> 64n, BigInt.asUintN(64, t))); }
  bands(b: Bands | null): Float32Array {
    const c = b ? [0, 1, 2].map(k => b.channels[k]!) : [[], [], []];
    return this.with(c.flat().flatMap(([um, w]) => [um / (1 + b!.z), w]), p => this.x.disc_bands(this.d, p, c[0]!.length, c[1]!.length, c[2]!.length, b ? W_PER_ERG_CM2 / (1 + b.z) ** 3 : 1));
  }
  free(): void { this.x.disc_free(this.d); }
}
