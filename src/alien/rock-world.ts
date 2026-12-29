/** The dark world of dense air (cloud/rock-world, rock-draw): its places, as their pictures had them, by their own maker in Rust (old/rock-world/core), as laid scenes. Only where its record allows it and the switch for imagined life is on (old/rock-world/world.ts, `livesHere`). */
import type { LaidCopy, LaidMaker, LaidMaterial, LaidMesh, LaidScene, V3 } from '../craft/laid/scene';
import { wasmCore } from '../engine/wasm';

interface Core { memory: WebAssembly.Memory; room(n: number): number; at(): number; stand(name: number, fine: number): number }
const core = wasmCore<Core>('rock', () => new URL('./rock.wasm', import.meta.url), '7e54e110deeb');
export const ROCK_PLACES = ['basin', 'plain', 'three', 'person', 'build', 'vent', 'cliff', 'hill', 'wake'] as const;
export type RockPlace = typeof ROCK_PLACES[number];
/** Melt that shines: place, the way it faces, half its side, m; light of three colours. */
export interface Glow { at: V3; way: V3; halfM: number; light: V3 }
export interface RockScene extends LaidScene { eye: V3; to: V3; /** Width of the view, degrees. */ fov: number; glows: readonly Glow[] }

/** Roughnesses a corner may have; colours of the two families that hold dark stone in small steps and pale stone at all. */
const ROUGH = [0.22, 0.55, 0.86] as const, TONES = [0.12, 0.35] as const;
/** Kelvins that melt is drawn at. Over the first a corner counts as melt. */
const HOT = [700, 800, 900, 1020, 1150, 1290, 1392] as const, WATTS = 95;
const planck = (um: number, t: number) => 1.19104e8 / um ** 5 / (Math.exp(14387.8 / (um * t)) - 1);
/** By family of relief (0 ground, 1 block, 2 crystal, 3 what grows on walls, 4 the smooth rest): six of stone, then the melt's. */
const materials: LaidMaterial[] = [0, 1, 2, 3, 4].flatMap(tex => TONES.flatMap(c => ROUGH.map((rough): LaidMaterial => ({ kind: tex === 4 ? 4 : 70, tex, refl: [c, c, c], rough: tex === 2 ? 0.25 * rough : rough, f0: tex === 2 ? 0.055 : 0.045 }))));
const MELT = materials.length;
for (const t of HOT.slice(1)) materials.push({ kind: 4, refl: [0.05, 0.05, 0.05], rough: 0.35, held: true, emit: [0.61, 0.55, 0.465].map(um => 0.92 * planck(um, t) / WATTS) as unknown as V3 });

const made = new Map<string, RockScene>();
export function rockScene(name: RockPlace, fine = 0.008): RockScene {
  const key = `${name} ${fine}`, had = made.get(key); if (had) return had;
  const b = new TextEncoder().encode(name), w = core.ask(c => { const to = c.room(b.length); new Uint8Array(c.memory.buffer, to, b.length).set(b); const n = c.stand(b.length, fine); return new Uint32Array(c.memory.buffer, c.at(), n).slice(); }), f = new Float32Array(w.buffer), v3 = (o: number): V3 => [f[o]!, f[o + 1]!, f[o + 2]!];
  const shapes = w[7]!, items = w[8]!; let i = 9; const put: { shape: number; m: number[]; luck: number }[] = [];
  for (let k = 0; k < items; k++, i += 14) put.push({ shape: w[i]!, m: Array.from(f.subarray(i + 1, i + 13)), luck: f[i + 13]! });
  const glows = Array.from({ length: w[i++]! }, (): Glow => { const g = { at: v3(i), way: v3(i + 3), halfM: f[i + 6]!, light: v3(i + 7) }; i += 10; return g; }), meshes: LaidMesh[] = [], copies: LaidCopy[] = [];
  for (let k = 0; k < shapes; k++) {
    const nv = w[i++]!, nt = w[i++]!, at = i, family = w[at + 13 * nv]!, tri = at + 13 * nv + 1; i = tri + 3 * nt;
    // Stone and melt apart, for a thing has six materials at most.
    const parts = [{ p: [] as number[], n: [] as number[], t: [] as number[], c: [] as number[], f: [] as number[], m: [] as number[] }, { p: [] as number[], n: [] as number[], t: [] as number[], c: [] as number[], f: [] as number[], m: [] as number[] }], seen = new Map<number, number>();
    for (let q = 0; q < nt; q++) {
      const v = [w[tri + 3 * q]!, w[tri + 3 * q + 1]!, w[tri + 3 * q + 2]!], of = (o: number) => (f[at + 13 * v[0]! + o]! + f[at + 13 * v[1]! + o]! + f[at + 13 * v[2]! + o]!) / 3, t = of(12), hot = t > HOT[0], top = Math.max(...v.flatMap(x => [6, 7, 8].map(o => f[at + 13 * x + o]!))), tone = top > 1.95 * TONES[0] ? 1 : 0, rough = of(9), r = ROUGH.reduce((a, x, j) => Math.abs(x - rough) < Math.abs(ROUGH[a]! - rough) ? j : a, 0), M = parts[hot ? 1 : 0]!;
      M.m.push(hot ? MELT + Math.max(0, HOT.slice(1).reduce((a, x, j) => Math.abs(x - t) < Math.abs(HOT[a + 1]! - t) ? j : a, 0)) : 6 * family + 3 * tone + r);
      for (const x of v) {
        const id = x * 3 + (hot ? 2 : tone); let to = seen.get(id);
        if (to === undefined) { const o = at + 13 * x, c = hot ? 1 : TONES[tone]!; to = M.p.length / 3; seen.set(id, to); M.p.push(f[o]!, f[o + 1]!, f[o + 2]!); M.n.push(f[o + 3]!, f[o + 4]!, f[o + 5]!); M.t.push(0, 0, 1); M.c.push(...hot ? [1, 1, 1] : [f[o + 6]! / c, f[o + 7]! / c, f[o + 8]! / c]); }
        M.f.push(to);
      }
    }
    for (const M of parts) { if (!M.m.length) continue; const mesh = meshes.push({ corners: M.p.length / 3, triangles: M.m.length, p: M.p, n: M.n, t: M.t, c: M.c, f: M.f, m: M.m }) - 1; for (const x of put) if (x.shape === k) { const g = family === 1 ? 1 + 0.35 * (x.luck - 0.5) : 1; copies.push({ mesh, m: x.m, tint: [g, g, g] }); } }
  }
  const s: RockScene = { eye: v3(0), to: v3(3), fov: f[6]!, glows, meshes, materials, copies }; made.clear(); made.set(key, s); return s;
}
export const rockMaker: LaidMaker<{ rock: RockPlace }> = { version: `rock-${core.version}`, scene: a => rockScene(a.rock) };
