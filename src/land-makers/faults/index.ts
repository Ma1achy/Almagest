/** The maker of cloud/faults-and-fire, whole, in Rust (core/): the ground that moving plates and rising melt make, from 10 km down to 1 cm. It runs as wasm in the workers that make pages and things. Build: zsh tools/land-makers/build-core.sh faults. */
import { wasmCore, type Exports } from '../../engine/wasm.ts';

/** Its places, in the order of core/src/door.rs, SCENES; the last word of a ladder is which of its five cameras. */
export const FAULTS = ['ridge-air', 'ridge-stand', 'ridge-down', 'columns', 'rope', 'rope-close', 'lake', 'rift-air', 'scarp', 'slip', 'slip-stand', 'cone', 'ash', 'neck', 'folds', 'shield-rim', 'shield-space', 'ice', 'io', 'mud', 'maar', 'skylight', 'wrinkle', 'ladder-0', 'ladder-1', 'ladder-2', 'ladder-3', 'ladder-4', 'ridge-high', 'ice-air'] as const;
export type Fault = (typeof FAULTS)[number];
export interface FaultCore extends Exports {
  at(): number; size(): number; make(which: number): void; ground(x: number, y: number, fp: number): number; water(x: number, y: number, fp: number): number; top(x: number, y: number, fp: number): number;
  gap(x: number, y: number, z: number, fp: number): number; low(x: number, y: number): number; high(x: number, y: number): number; paint(x: number, y: number, z: number, nx: number, ny: number, nz: number, fp: number): void; ray(u: number, v: number): void; gas(): void; grid(k: number): number; about(x: number, y: number, z: number, fp: number): void;
}
const core = wasmCore<FaultCore>('faults', () => new URL('./faults.wasm', import.meta.url), '6188dcef90c6');
export const told = (c: FaultCore): Float64Array => new Float64Array(c.memory.buffer.slice(c.at(), c.at() + 8 * c.size()));
type V = [number, number, number];
/** Of a scene, on the plane that touches its world at its middle: x and y along it, z out. `half`: half the picture's width over the way to it. */
export interface FaultScene { R: number; eye: V; fwd: V; right: V; up: V; half: number; sun: V; water: boolean; hot: boolean; lowest: number }
let of = '', is: FaultScene | null = null;
/** One scene is held: it takes a minute or more, and some hundreds of MB. All five cameras of a ladder stand on one. */
export function askFault<T>(id: Fault, f: (c: FaultCore) => T): T {
  const ground = id.replace(/-\d$/, ''); if (of && of !== ground) core.drop(); const had = of === ground; of = '';
  const made = core.ask(c => { if (!had) { c.make(FAULTS.indexOf(id)); is = read(told(c)); } return f(c); }); of = ground; return made;
}
/** Its steam or ash (core/src/door.rs, gas). */
export interface FaultGas { lo: V; size: V; n: V; white: V; fire: V; loss: Float32Array; sun: Float32Array; sky: Float32Array }
export const faultGas = (id: Fault): FaultGas => askFault(id, c => { c.gas(); const v = told(c), at = (i: number): V => [v[i]!, v[i + 1]!, v[i + 2]!], n = at(6), all = n[0] * n[1] * n[2], [loss, sun, sky] = [0, 1, 2].map(k => new Float32Array(c.memory.buffer.slice(c.grid(k), c.grid(k) + 4 * all))) as [Float32Array, Float32Array, Float32Array]; return { lo: at(0), size: at(3), n, white: at(9), fire: at(12), loss, sun, sky }; });
export function faultScene(id: Fault): FaultScene { askFault(id, () => 0); return is!; }
function read(v: Float64Array): FaultScene { const at = (i: number): V => [v[i]!, v[i + 1]!, v[i + 2]!]; return { R: v[0]!, eye: at(1), fwd: at(4), right: at(7), up: at(10), half: v[13]!, sun: at(14), water: !!v[17], hot: !!v[18], lowest: v[19]! }; }
