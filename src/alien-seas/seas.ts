/**
 * What lives in the seas of other worlds (cloud/alien-seas-2, planet-ocean/src/alien whole, in Rust: core/), as its pictures had it. The generator of its swimmers is the makers' own sea.ts
 * (src/alien/old/life-core): the core says what a place offers, it answers with a line for each kind, and the core grows them and all that stands, hangs and glows there. Its floor and rock are in rock.ts, its water is the engine's (photometric/body/living/water.ts) by what places.ts says of it.
 */
import { asked, type Sea } from '../alien/old/life-core/sea.ts';
import type { LaidCopy, LaidMaker, LaidMaterial, LaidMesh, LaidScene, V3 } from '../craft/laid/scene';
import type { Lamp } from '../engine/surface/lamps';
import { wasmCore } from '../engine/wasm';
import { type Swimming, swimmingOf } from './swim';
import { SEA_PLACES, type SeaPlace, type SeaView, lampStands, seaSeen } from './places';

interface Core { memory: WebAssembly.Memory; room(n: number): number; at(): number; conditions(n: number): number; life(n: number, err: number): number; /** The same with those that swim told apart (swim.ts). */ life_swims(n: number, err: number): number; /** Of islands (isles.ts). */ isle_conditions(n: number, err: number): number; isle_life(n: number, err: number): number; /** Of the all-sea world (all-sea.ts). */ all_sea_life(n: number, err: number): number; isle_land(n: number): void; isle_high(x: number, y: number): number; /** What a sea says of itself, its loose floor, and all that is hard in it (rock.ts). */ sea_facts(n: number): number; sea_land(n: number): void; sea_high(x: number, y: number): number; sea_tone(x: number, y: number, z: number, gx: number, gy: number, fp: number): void; sea_rock(n: number): number; all_sea_facts(n: number): number }
export const seasCore = wasmCore<Core>('alien seas', () => new URL('./alien-seas.wasm', import.meta.url), '649e01300a8e');
export const SEAS = SEA_PLACES;
export type { SeaPlace };
/** A skin as life.rs has it; colours at 610, 550 and 465 nm, `glow` over starlight on a white card. */
export interface Skin { a: V3; b: V3; thru: V3; glow: V3; turf: V3; /** 0 mottle, 1 bands, 2 spots, 3 ribs, 4 lines, 5 eye; built in layers: 6 more. */ marks: number; /** size, much, grain, deep, shine, width, clear, dust, cups, under, scar, soft. */ more: readonly number[] }
export interface SeaShape { nv: number; nt: number; p: Float32Array; n: Float32Array; /** Along, around, how thin, how much of the skin's own light. */ q: Float32Array; /** Where each point is while the body rests. */ rest: Float32Array; f: Uint32Array; h: Uint32Array }
export interface SeaCopy { mesh: number; luck: number; tone: number; glow: number; m: number[] }
export interface SeaLife { eye: V3; azimuthDeg: number; pitchDeg: number; /** Of its width. */ fovDeg: number; /** Of its stars, over that of the Earth. */ light: number; hides: Skin[]; meshes: SeaShape[]; copies: SeaCopy[]; embers: { p: V3; r: number; i: V3 }[] }

export const put = (c: Core, text: string): number => { const b = new TextEncoder().encode(text), to = c.room(b.length); new Uint8Array(c.memory.buffer, to, b.length).set(b); return b.length; };
/** `err`: pixels of the old picture, 1920 wide, that a shape may be off by; the makers' 0.35. Its coordinates: x where the bearing 0 looks, z up from the mean sea, m. */
export const seaLife = (name: SeaPlace, err = 0.35): SeaLife => grown(name, err, 'life').life;
/** The same, but those that swim stand by themselves: each with the shapes of its stroke and its way. */
export const seaSwims = (name: SeaPlace, err = 0.35): { life: SeaLife; swims: Swimming } => { const { life, r } = grown(name, err, 'life_swims'); return { life, swims: swimmingOf(r) }; };
function grown(name: SeaPlace, err: number, how: 'life' | 'life_swims'): { life: SeaLife; r: Reader } {
  // The makers drew one view a run, and keep grown reefs and bodies by seed and size alone: what an earlier sea left there would come up in this one. Each begins with an empty core.
  seasCore.drop();
  const [json, tries] = seasCore.ask(c => { const n = c.conditions(put(c, name)); return new TextDecoder().decode(new Uint8Array(c.memory.buffer, c.at(), n).slice()); }).split('\n') as [string, string];
  const lines = asked(JSON.parse(json) as Sea, Number(tries)), w = seasCore.ask(c => { const n = c[how](put(c, `${name}\n${lines}`), err); return new Uint32Array(c.memory.buffer, c.at(), n).slice(); });
  const r = reader(w), head = { eye: r.three(), azimuthDeg: r.one(), pitchDeg: r.one(), fovDeg: r.one(), light: r.one() };
  return { life: { ...head, ...livesOf(r) }, r };
}
/** Goes through the words of an answer one after the other. */
export interface Reader { word(): number; one(): number; three(): V3; floats(n: number): Float32Array; ints(n: number): Uint32Array; list<T>(make: () => T): T[] }
export function reader(w: Uint32Array<ArrayBuffer>): Reader {
  const f = new Float32Array(w.buffer); let i = 0; const one = () => f[i++]!;
  return { word: () => w[i++]!, one, three: () => [one(), one(), one()], floats: n => f.slice(i, i += n), ints: n => w.slice(i, i += n), list: make => { const n = w[i++]!, o: ReturnType<typeof make>[] = []; for (let k = 0; k < n; k++) o.push(make()); return o; } };
}
/** Skins, shapes, copies and small lamps, as the core lays them (core/src/lib.rs `living`). */
export function livesOf(r: Reader): Pick<SeaLife, 'hides' | 'meshes' | 'copies' | 'embers'> {
  const hides = r.list((): Skin => ({ a: r.three(), b: r.three(), thru: r.three(), glow: r.three(), turf: r.three(), marks: r.one(), more: Array.from({ length: 12 }, r.one) }));
  const meshes = r.list((): SeaShape => { const nv = r.word(), nt = r.word(); return { nv, nt, p: r.floats(3 * nv), n: r.floats(3 * nv), q: r.floats(4 * nv), rest: r.floats(3 * nv), f: r.ints(3 * nt), h: r.ints(nt) }; });
  const copies = r.list((): SeaCopy => ({ mesh: r.word(), luck: r.word(), tone: r.one(), glow: r.one(), m: Array.from({ length: 12 }, r.one) }));
  return { hides, meshes, copies, embers: r.list(() => ({ p: r.three(), r: r.one(), i: r.three() })) };
}

/** Light on a card in full sun, in the makers' units of light (scene.ts). */
export const SUN = 19.6;
/** Two numbers in one, twelve bits each, finer near nought: v = most (k / 4095)^2. */
const two = (a: number, most: number, b: number, most2: number): number => { const k = (v: number, m: number) => Math.round(4095 * Math.sqrt(Math.min(Math.max(v, 0), m) / m)); return 4096 * k(a, most) + k(b, most2); };
/** Law 71 in dress.wgsl reads them: colours as they are, the rest by twos. What is built in layers does not shine: its turf stands where its light would. */
const skin = (h: Skin, light: number): LaidMaterial => {
  const [size, much, grain, deep, shine, width, clear, dust, cups, under, scar, soft] = h.more as [number, number, number, number, number, number, number, number, number, number, number, number], built = h.marks >= 6;
  return { kind: 71, refl: h.a, raw: [h.marks, ...h.a, ...h.b, ...h.thru, ...built ? h.turf : h.glow.map(v => v * SUN * light), two(size, 2, much, 1), two(grain, 0.5, deep, 1), two(shine, 0.5, width, 1), two(clear, 1, dust, 1), two(cups, 0.1, under, 1), two(scar, 1, soft, 1)] };
};
const made = new Map<string, Grown>();
/** Its shapes by the words of laid scenes: uv along and around, openness is how thin, brightness how much of the skin's own light. A copy's tint: red over green its tone, blue over green its luck, green half its light. */
/** `swims`: those that swim, not among its copies. */
interface Grown extends LaidScene { life: SeaLife; swims: Swimming }
export function seaScene(name: SeaPlace): Grown {
  const had = made.get(name); if (had) return had;
  const { life, swims } = seaSwims(name), s = { life, swims, ...dressed(life) }; if (made.size > 1) made.delete(made.keys().next().value!); made.set(name, s); return s;
}
/** A copy's tint: red over green its tone, blue over green its luck, green half its light. */
export const tintOf = (tone: number, glow: number, luck: number): V3 => { const G = 0.5 * Math.min(Math.max(glow, 0.2), 1.9); return [G * 2 * Math.min(Math.max((tone - 0.4) / 1.2, 0), 1), G, G * 2 * ((luck % 61) / 63)]; };
/** Shapes and copies as the engine takes them; `alone`: shapes that are wanted without a copy. */
export function dressed(life: SeaLife, alone: ReadonlySet<number> = new Set()): LaidScene & { /** Which shape of the maker's each is a part of. */ of: number[] } {
  const of: number[] = [];
  const meshes: LaidMesh[] = [], copies: LaidCopy[] = [];
  life.meshes.forEach((M, k) => {
    // A thing has six materials at most.
    const all = [...new Set(M.h)], stand = life.copies.filter(c => c.mesh === k); if (!stand.length && !alone.has(k)) return;
    for (let g = 0; g < all.length; g += 6) {
      const mine = new Set(all.slice(g, g + 6)), whole = all.length <= 6, tris = Array.from({ length: M.nt }, (_, t) => t).filter(t => whole || mine.has(M.h[t]!)); if (!tris.length) continue;
      const t = new Float32Array(3 * M.nv), c = new Float32Array(3 * M.nv);
      for (let v = 0; v < M.nv; v++) { t[3 * v] = M.q[4 * v]!; t[3 * v + 1] = M.q[4 * v + 1]!; t[3 * v + 2] = M.q[4 * v + 2]!; c.fill(DARK + (1 - DARK) * Math.min(Math.max(M.q[4 * v + 3]!, 0), 1), 3 * v, 3 * v + 3); }
      const mesh = meshes.push({ corners: M.nv, triangles: tris.length, p: M.p, n: M.n, t, c, f: whole ? M.f : Uint32Array.from(tris.flatMap(q => [M.f[3 * q]!, M.f[3 * q + 1]!, M.f[3 * q + 2]!])), m: whole ? M.h : Uint32Array.from(tris, q => M.h[q]!) }) - 1;
      of.push(k);
      for (const s of stand) { copies.push({ mesh, m: s.m, tint: tintOf(s.tone, s.glow, s.luck) }); }
    }
  });
  return { meshes, copies, of, materials: life.hides.map(h => skin(h, life.light)) };
}
/** The least light in a corner, so that the other two hold still. */
const DARK = 0.03;
/** The lamps that hung about the eye of the old picture, where they hung. */
export const eyeLamps = (v: SeaView): Lamp[] => { const { lamps, world } = seaSeen(v), light = world.flux / 1361; return lamps.map((l): Lamp => { const { at, to } = lampStands(v, l); return { p: at, r: l.edge ? 0.03 : 0.2, i: [610, 550, 465].map(nm => l.power * SUN * light * Math.max(1 + (1 - l.warm) * (nm - 550) / 180, 0.1)) as unknown as V3, casts: true, ...l.edge && { cone: { to, hot: l.hot, edge: l.edge } } }; }); };
/** Its living lights as small lamps of the engine. */
export const seaLamps = ({ embers, light }: SeaLife): Lamp[] => embers.map(e => ({ p: e.p, r: e.r, i: e.i.map(v => v * SUN * light) as unknown as V3 }));
export const seaMaker: LaidMaker<{ sea: SeaPlace }> = { version: `seas-${seasCore.version}`, scene: a => seaScene(a.sea) };
