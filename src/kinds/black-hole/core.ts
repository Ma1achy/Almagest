/** The disc's core (core/, Rust) as WebAssembly: 116 kB, no imports, one thread. Same bits on every machine, since it brings its own exp and log. */
import type { Moment as Time } from '../../universe/time/clock';
import type { Bands } from '../../core/light/bands';

interface Exports {
  memory: WebAssembly.Memory;
  room(n: number): number; free_room(p: number, n: number): void; out_len(d: number): number;
  disc_make(p: number): number; disc_free(d: number): void; disc_unit(d: number): number;
  disc_rows(d: number): number; disc_law(d: number): number; disc_clocks(d: number, hi: bigint, lo: bigint): number; disc_bands(d: number, p: number, n0: number, n1: number, n2: number, scale: number): number;
  disc_gas(d: number, p: number, n: number): number; disc_look(d: number, p: number, n: number, step: number, dtau: number, frozen: number, pixel: number): number; disc_far(d: number, above: number, n: number, rays: number, time: number): number;
}
/** W m-2 Hz-1 sr-1 for each erg s-1 cm-2 Hz-1 sr-1. */
const SI = 1e-3;

export class DiscTables {
  private constructor(private readonly x: Exports, private readonly d: number) {}
  /** `numbers`: the thirteen of `disc_make` (kinds/black-hole/core/src/ffi.rs). */
  static async make(wasm: BufferSource, numbers: readonly number[]): Promise<DiscTables> {
    const { instance } = await WebAssembly.instantiate(wasm), x = instance.exports as unknown as Exports;
    const p = x.room(13); new Float64Array(x.memory.buffer, p, 13).set(numbers);
    const d = x.disc_make(p); x.free_room(p, 13);
    return new DiscTables(x, d);
  }
  private take(p: number): Float32Array { return new Float32Array(this.x.memory.buffer, p, this.x.out_len(this.d)).slice(); }
  private with(v: ArrayLike<number>, f: (p: number) => number): Float32Array {
    const n = Math.max(v.length, 1), p = this.x.room(n); new Float64Array(this.x.memory.buffer, p, n).set(v);
    const o = this.take(f(p)); this.x.free_room(p, n); return o;
  }
  /** Seconds in one GM/c^3. */
  get unitS(): number { return this.x.disc_unit(this.d); }
  rows(): Float32Array { return this.take(this.x.disc_rows(this.d)); }
  /** The skin's law on its grid, four numbers each. */
  law(): Float32Array { return this.take(this.x.disc_law(this.d)); }
  clocks(t: Time): Float32Array { return this.take(this.x.disc_clocks(this.d, t >> 64n, BigInt.asUintN(64, t))); }
  /** Colours for the twin only, the shader reads the engine's `planck`: ln light by ln temperature, W m-2 Hz-1 sr-1; `null`: the eye, cd m-2. The wavelengths are as seen here, so a far disc's own are shorter by 1 + z. */
  bands(b: Bands | null): Float32Array {
    const c = b ? [0, 1, 2].map(k => b.channels[k]!) : [[], [], []];
    return this.with(c.flat().flatMap(([um, w]) => [um / (1 + b!.z), w]), p => this.x.disc_bands(this.d, p, c[0]!.length, c[1]!.length, c[2]!.length, b ? SI / (1 + b.z) ** 3 : 1));
  }
  /** Twin of the store: (ln r, azimuth, z, time) in fours, opacity times density and depth above in twos. */
  gas(places: ArrayLike<number>): Float32Array { return this.with(places, p => this.x.disc_gas(this.d, p, places.length / 4)); }
  /** Twin of the march: (eye, direction, time) in sevens, light and share let through in fours. Ask for `bands` first. `frozen`: one moment for all gas, as in the store. `pixel`: its angle, to leave out strands finer than it. */
  look(rays: ArrayLike<number>, step = 0.5, depth = 0.3, frozen = false, pixel = 0): Float32Array { return this.with(rays, p => this.x.disc_look(this.d, p, rays.length / 7, step, depth, +frozen, pixel)); }
  /** Twin of the far light: three channels for each angle above the plane (degrees), over pi r_out^2 / distance^2. */
  far(above: ArrayLike<number>, rays: number, time: number): Float32Array { return this.with(above, p => this.x.disc_far(this.d, p, above.length, rays, time)); }
  free(): void { this.x.disc_free(this.d); }
}
