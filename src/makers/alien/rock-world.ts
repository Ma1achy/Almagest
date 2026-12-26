/** The dark world of dense air (cloud/rock-world, rock-draw): its places, as their pictures had them, by their own maker in Rust (old/rock-world/core), as laid scenes. Only where its record allows it and the switch for imagined life is on (makers/alien/old/rock-world/world.ts, `livesHere`). */
import type { LaidCopy, LaidMaker, LaidMaterial, LaidMesh, LaidScene, V3 } from '../craft/laid/scene';
import type { Lamp } from '../../engine/surface/lamps';
import { wasmCore } from '../../core/wasm';

interface Core { memory: WebAssembly.Memory; room(n: number): number; at(): number; stand(name: number, fine: number): number; land(name: number): void; high(x: number, y: number, fine: number): number; moves(frames: number, fps: number): number; tone(x: number, y: number, z: number, gx: number, gy: number, fine: number): void }
const core = wasmCore<Core>('rock', () => new URL('./rock.wasm', import.meta.url), 'a79763676c51');
export const ROCK_PLACES = ['basin', 'plain', 'three', 'person', 'build', 'vent', 'cliff', 'hill', 'wake'] as const;
export type RockPlace = typeof ROCK_PLACES[number];
/** The same places as lands of the engine (places.ts), by number. */
export const DARK = ['dark-1', 'dark-2', 'dark-3', 'dark-4', 'dark-5', 'dark-6', 'dark-7', 'dark-8', 'dark-9'] as const;
export type DarkId = typeof DARK[number];
export const isDark = (id: string): id is DarkId => (DARK as readonly string[]).includes(id);
export const rockPlaceOf = (id: DarkId): RockPlace => ROCK_PLACES[DARK.indexOf(id)]!;
export const rockHere = (onHere?: () => void): boolean => core.here(onHere);
export const rockSoon = (): Promise<void> => core.soon();
/** Melt that shines: place, the way it faces, half its side, m; light of three colours. */
export interface Glow { at: V3; way: V3; halfM: number; light: V3 }
export interface RockScene extends LaidScene { eye: V3; to: V3; /** Width of the view, degrees. */ fov: number; glows: readonly Glow[]; /** What moves there, part by part: which of the shapes, and its matrices at each moment of the round. */ goes: readonly { copies: readonly LaidCopy[]; m: readonly (readonly number[])[] }[] }
/** Seconds of that round, and moments in one: the old clip's. */
export const ROUND_S = 11.5; const FPS = 24;

/** Roughnesses a corner may have; colours of the two families that hold dark stone in small steps and pale stone at all. */
const ROUGH = [0.22, 0.55, 0.86] as const, TONES = [0.12, 0.35] as const;
/** Warmer than this, K, a face counts as melt. Every corner says its own warmth, and by that alone it shines, in the light of the eye as in the infrared; beside it, what a sound meets there (engine/camera/senses/sense.ts SKINS, from 1, in eighths). */
const HOT = 700, WATTS = 95;
const planck = (um: number, t: number) => 1.19104e8 / um ** 5 / (Math.exp(14387.8 / (um * t)) - 1);
/** By family of relief (0 ground, 1 block, 2 crystal, 3 what grows on walls, 4 the smooth rest): six of stone, then the melt. */
const materials: LaidMaterial[] = [0, 1, 2, 3, 4].flatMap(tex => TONES.flatMap(c => ROUGH.map((rough): LaidMaterial => ({ kind: tex === 4 ? 4 : 70, tex, refl: [c, c, c], rough: tex === 2 ? 0.25 * rough : rough, f0: tex === 2 ? 0.055 : 0.045 }))));
const MELT = materials.length;
materials.push({ kind: 4, refl: [0.05, 0.05, 0.05], rough: 0.35 });

const made = new Map<string, RockScene>();
export function rockScene(name: RockPlace, fine = 0.008): RockScene {
  const key = `${name} ${fine}`, had = made.get(key); if (had) return had;
  const b = new TextEncoder().encode(name), w = core.ask(c => { const to = c.room(b.length); new Uint8Array(c.memory.buffer, to, b.length).set(b); const n = c.stand(b.length, fine); return new Uint32Array(c.memory.buffer, c.at(), n).slice(); }), f = new Float32Array(w.buffer), v3 = (o: number): V3 => [f[o]!, f[o + 1]!, f[o + 2]!];
  const moments = Math.round(ROUND_S * FPS), going = core.ask(c => { const n = c.moves(moments, FPS); return new Uint32Array(c.memory.buffer, c.at(), n).slice(); }), gone = new Float32Array(going.buffer), first = going[0] ?? Infinity, moved = Array.from({ length: going[1] ?? 0 }, (): LaidCopy[] => []);
  const shapes = w[7]!, items = w[8]!; let i = 9; const put: { shape: number; m: number[]; luck: number }[] = [];
  for (let k = 0; k < items; k++, i += 14) put.push({ shape: w[i]!, m: Array.from(f.subarray(i + 1, i + 13)), luck: f[i + 13]! });
  const glows = Array.from({ length: w[i++]! }, (): Glow => { const g = { at: v3(i), way: v3(i + 3), halfM: f[i + 6]!, light: v3(i + 7) }; i += 10; return g; }), meshes: LaidMesh[] = [], copies: LaidCopy[] = [];
  for (let k = 0; k < shapes; k++) {
    const nv = w[i++]!, nt = w[i++]!, at = i, family = w[at + 13 * nv]!, tri = at + 13 * nv + 1; i = tri + 3 * nt;
    // Stone and melt apart, for a thing has six materials at most.
    const parts = [{ p: [] as number[], n: [] as number[], t: [] as number[], c: [] as number[], f: [] as number[], m: [] as number[] }, { p: [] as number[], n: [] as number[], t: [] as number[], c: [] as number[], f: [] as number[], m: [] as number[] }], seen = new Map<number, number>();
    for (let q = 0; q < nt; q++) {
      const v = [w[tri + 3 * q]!, w[tri + 3 * q + 1]!, w[tri + 3 * q + 2]!], of = (o: number) => (f[at + 13 * v[0]! + o]! + f[at + 13 * v[1]! + o]! + f[at + 13 * v[2]! + o]!) / 3, t = of(12), hot = t > HOT, top = Math.max(...v.flatMap(x => [6, 7, 8].map(o => f[at + 13 * x + o]!))), tone = top > 1.95 * TONES[0] ? 1 : 0, rough = of(9), r = ROUGH.reduce((a, x, j) => Math.abs(x - rough) < Math.abs(ROUGH[a]! - rough) ? j : a, 0), M = parts[hot ? 1 : 0]!;
      M.m.push(hot ? MELT : 6 * family + 3 * tone + r);
      // What a sound meets there is one for the whole face: what two of its corners say, else the first.
      const [s0, s1, s2] = v.map(x => f[at + 13 * x + 10]!), met = s1 === s2 ? s1! : s0!;
      for (const x of v) {
        const id = (x * 3 + (hot ? 2 : tone)) * 6 + met; let to = seen.get(id);
        if (to === undefined) { const o = at + 13 * x, c = hot ? 1 : TONES[tone]!; to = M.p.length / 3; seen.set(id, to); M.p.push(f[o]!, f[o + 1]!, f[o + 2]!); M.n.push(f[o + 3]!, f[o + 4]!, f[o + 5]!); M.t.push(f[o + 12]! / 1000, (met + 1) / 8, 1); M.c.push(...hot ? [1, 1, 1] : [f[o + 6]! / c, f[o + 7]! / c, f[o + 8]! / c]); }
        M.f.push(to);
      }
    }
    for (const M of parts) { if (!M.m.length) continue; const mesh = meshes.push({ corners: M.p.length / 3, triangles: M.m.length, p: M.p, n: M.n, t: M.t, c: M.c, f: M.f, m: M.m }) - 1; for (const [n, x] of put.entries()) if (x.shape === k) { const g = family === 1 ? 1 + 0.35 * (x.luck - 0.5) : 1; (moved[n - first] ?? copies).push({ mesh, m: x.m, tint: [g, g, g] }); } }
  }
  const goes = moved.map((copies, k) => ({ copies, m: Array.from({ length: moments }, (_, i) => Array.from(gone.subarray(2 + 12 * (i * moved.length + k), 14 + 12 * (i * moved.length + k)))) }));
  const s: RockScene = { eye: v3(0), to: v3(3), fov: f[6]!, glows, meshes, materials, copies, goes }; made.clear(); made.set(key, s); return s;
}
/** Its shining melt as small lamps, m on the place's axes: each patch sends to one side, by the cosine; a lamp sends as much on the mean of that side. The makers told their light over that of white at 6500 K. */
export const rockLamps = (s: RockScene): Lamp[] => s.glows.map(g => ({ p: g.at, r: g.halfM, i: [0.61, 0.55, 0.465].map((um, k) => g.light[k]! * 400 * planck(um, 6500) / planck(0.55, 6500) / WATTS * 4 * g.halfM ** 2 / 2) as unknown as V3 }));
export const rockMaker: LaidMaker<{ rock: RockPlace }> = { version: `rock-${core.version}`, scene: a => rockScene(a.rock) };
/** The land of each place alone, asked point by point. A core that broke has forgotten which it held. */
const held = new WeakMap<Core, RockPlace>();
function onLand<T>(name: RockPlace, f: (c: Core) => T): T {
  return core.ask(c => { if (held.get(c) !== name) { const b = new TextEncoder().encode(name), to = c.room(b.length); new Uint8Array(c.memory.buffer, to, b.length).set(b); c.land(b.length); held.set(c, name); } return f(c); });
}
/** Height of ground and melt, m, for samples `fine` m wide. */
export const rockHigh = (name: RockPlace, x: number, y: number, fine: number): number => onLand(name, c => c.high(x, y, fine));
/** Share of light it throws back. */
export const rockTone = (name: RockPlace, x: number, y: number, z: number, gx: number, gy: number, fine: number): V3 => onLand(name, c => { c.tone(x, y, z, gx, gy, fine); return [...new Float32Array(c.memory.buffer, c.at(), 3)] as unknown as V3; });
/** Where its picture was made from. */
export function rockView(name: RockPlace): { eye: V3; look: V3; fov: number } { return core.ask(c => { const b = new TextEncoder().encode(name), to = c.room(b.length); new Uint8Array(c.memory.buffer, to, b.length).set(b); c.land(b.length); held.set(c, name); const f = new Float32Array(c.memory.buffer, c.at(), 7).slice(); return { eye: [f[0]!, f[1]!, f[2]!], look: [f[3]!, f[4]!, f[5]!], fov: f[6]! }; }); }
