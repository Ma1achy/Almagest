// source: cloud/small-animals (core/)
import type { LaidCopy, LaidMaker, LaidMaterial, LaidMesh, LaidScene, Vector3 } from '../../../built/craft/laid/scene';
import { madeRecord } from '../../../../core/loading/maker-request';
import { wasmCore } from '../../../../core/loading/wasm';
import { OLD_NAME, type SmallPicture } from './pictures';

interface Core { memory: WebAssembly.Memory; room(n: number): number; at(): number; made(n: number): number }
export const smallCore = wasmCore<Core>('small animals', () => new URL('./small.wasm', import.meta.url), '91bf76ce5545');
const RAW = 19;
export interface SmallView { eye: Vector3; look: Vector3; fovDeg: number;   lensM: number; focusM: number; sun: readonly [azDeg: number, elDeg: number]; haze: number; cloud: number; star: Vector3; gas: number; mist: number; lean: number }
export type SmallScene = LaidScene & { view: SmallView };
export type SmallAsk = { picture: SmallPicture; words?: string } | { alone: string; words?: string };

export function read(w: Uint32Array<ArrayBuffer>): SmallScene {
  const f = new Float32Array(w.buffer); let i = 0; const one = () => f[i++]!, three = (): Vector3 => [one(), one(), one()];
  const view: SmallView = { eye: three(), look: three(), fovDeg: one(), lensM: one(), focusM: one(), sun: [one(), one()], haze: one(), cloud: one(), star: three(), gas: one(), mist: one(), lean: one() };
  const materials = Array.from({ length: w[i++]! }, (): LaidMaterial => { const raw = Array.from(f.subarray(i, i += RAW)); return { kind: 75, refl: [raw[1]!, raw[2]!, raw[3]!], raw }; });
  const meshes = Array.from({ length: w[i++]! }, (): LaidMesh => {
    const corners = w[i++]!, triangles = w[i++]!, own = w[i++]!, p = f.subarray(i, i += 3 * corners), n = f.subarray(i, i += 3 * corners), t = f.subarray(i, i += 3 * corners), code = w.subarray(i, i += corners), c = new Float32Array(3 * corners);
    for (let v = 0; v < corners; v++) for (let k = 0; k < 3; k++) c[3 * v + k] = 2 * (code[v]! >>> 8 * k & 255) / 255;
    return { corners, triangles, p, n, t, c, f: w.subarray(i, i += 3 * triangles), m: w.subarray(i, i += triangles), data: w.subarray(i, i += own) };
  });
  const copies = Array.from({ length: w[i++]! }, (): LaidCopy => ({ mesh: w[i++]!, m: Array.from(f.subarray(i, i += 12)), tint: three() }));
  return { view, materials, meshes, copies };
}
const made = new Map<string, SmallScene>();
export function smallScene(a: SmallAsk): SmallScene {
  const text = 'picture' in a ? `picture ${OLD_NAME[a.picture] ?? a.picture} ${a.words ?? ''}` : `alone ${a.alone} ${a.words ?? ''}`, had = made.get(text); if (had) return had;
  const w = smallCore.ask(c => { const b = new TextEncoder().encode(text), to = c.room(b.length); new Uint8Array(c.memory.buffer, to, b.length).set(b); const n = madeRecord(c.made(b.length), text); return new Uint32Array(c.memory.buffer, c.at(), n).slice(); }), s = read(w);
  if (made.size > 1) made.delete(made.keys().next().value!); made.set(text, s); return s;
}
export const smallMaker: LaidMaker<SmallAsk> = { version: `small-${smallCore.version}`, scene: smallScene };
