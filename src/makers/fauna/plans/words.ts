/** From a dressed body to the words that being.wgsl draws from: skin with eyes, webs and quills; hair; scales. Each part has the movement of its bones in front of it. */
import type { Made } from '../../../engine/kind';
import { OLD_MAT, packOld } from '../../craft/laid/dress/pass';
import { substance } from '../../../engine/matter/surface/substances';
import { packNormal } from '../../../engine/surface/ball';
import { type Form, formed } from '../beasts/form';
import { stagedBeast } from '../../alien/beasts/stages';
import type { Home } from '../../alien/life-core/genome';
import { living, show } from '../beasts/cast';
import { swims, type Swims } from '../reef/index';
import { aloftOn, type Aloft } from '../aloft/index';
import { CASTS } from '../cast/casts';
import { bred, grown as castGrown, seaBody, sizeOf, type Bred, type InCast, type OfSea, type Cousin, cousinBody } from '../cast/index';
import { bonesOf, limbs, type Bone, type Limb, type Plan } from './anatomy';
import { body, design } from './bodies';
import { wear, type Plate, type Rest, type Wear } from './cover';
import { Scene, UNIT, cross, dot, mad, sub, unit, type Affine, type Hold, type V3 } from './kit';
import { type Stance, strike } from './stance';
import { CLIPS, FPS } from './records/clips';
import { CLIPS as VESPER_CLIPS } from './records/vesper/clips';
import { vary, type Who } from './records/vesper/vary';
import { dye, stray } from './stray';

/** Which body, how it stands or moves, and how it was grown and dressed. The same record is the same body, always. */
export interface Being {
  design: string;
  /** Instead of a design (`design` is then only a name): an animal of the first makers (src/makers/fauna/beasts). Either the one that this seed gives on this world, at a moment of its own way of moving, s; or number `n` of a picture of theirs (src/makers/alien/beasts/stages.ts). */
  beast?: { home: Home; seed: number; size?: number; t?: number } | { stage: string; words: Readonly<Record<string, string>>; n: number };
  /** Instead of a design: an animal of a cast (src/makers/fauna/cast), grown from a record of bones and flesh. */ cast?: InCast;
  /** Instead of a design: what a world of the creature generator has for a seed. */ bred?: Bred;
  /** Instead of a design: life of the air (src/makers/fauna/aloft). */ aloft?: Aloft;
  /** Instead of a design: a swimmer of the reef (src/makers/fauna/reef). */ swims?: Swims;
  /** Instead of a design: a herring of a school, a great whale or a turtle (cloud/earth-animals). */ sea?: OfSea;
  /** Instead of a design: a grazer of a world near to Earth (cloud/earth-cousins). */ cousin?: Cousin;
  /** Its stance in numbers, over the pose's; and how high the ground lies under each foot, m. */ stance?: Omit<Stance, 'ground' | 'joints'>; heights?: Readonly<Record<string, number>>;
  /** Of chance in its coat: which scale, which hair; `seed` when left out. */ coatSeed?: number;
  /** One of the design's poses; `clip`: its movement instead, over and over, by the clock. */ pose: string;
  /** Neighbours of the design: how far, 0 the design itself, and which. The ten of Vesper vary by growth, age, food and sex instead. */ far?: number; seed?: number; who?: Who;
  wet?: number; dust?: number; soil?: V3;
}
/** Skin cells so many times as wide as the design's own; share of the hairs, which are then as much wider as covers the same. `plain`: without its finer skin of face and hands, and without scales. */
export interface Fine { cell: number; hairs: number; plain?: boolean; /** 0 coarsest to 3. */ level?: number }
export const HEAD = 16, CORNER = 17, ROW = OLD_MAT, STRAND = 9, PLATE = 17, /** Triangles a scale is drawn out to. */ PLATE_TRIANGLES = 60;
export const COLOURS = [1, 2, 3].map(k => substance(`maker colour ${k}`)).concat(substance('maker dark'));

/** Its record: the design, or one near it. */
export const planOf = (b: Being): Plan => { const d = design(b.design); return b.who ? vary(d.plan, b.who) : b.far ? stray(d.plan, b.seed ?? 1, b.far) : d.plan; };
/** Seconds of its movement, and the eye of its film at a moment; the bodies' own frame, m. */
export const filmOf = (id: string) => { const make = CLIPS[id] ?? VESPER_CLIPS[id]; return make?.(); };

const i16 = (a: number, b: number) => ((Math.round(b * 32767) & 0xffff) << 16 | Math.round(a * 32767) & 0xffff) >>> 0, u16 = (a: number, b: number) => ((Math.round(b * 65535) & 0xffff) << 16 | Math.round(a * 65535) & 0xffff) >>> 0;
const u8 = (v: number) => Math.round(Math.min(Math.max(v, 0), 1) * 255), bytes = (a: ArrayLike<number>, i: number) => (a[i]! | a[i + 1]! << 8 | a[i + 2]! << 16 | a[i + 3]! << 24) >>> 0;
const half = new Uint16Array(1), whole = new Float32Array(1), bits = new Uint32Array(whole.buffer);
/** A number in 16 bits, nearest. */
function f16(x: number): number {
  whole[0] = x; const b = bits[0]!, s = b >>> 16 & 0x8000, e = (b >>> 23 & 255) - 112, m = b & 0x7fffff;
  half[0] = e >= 31 ? s | 0x7bff : e <= 0 ? e < -10 ? s : s | (m | 0x800000) + (1 << (13 - e)) >> (14 - e) : (s | e << 10 | m >> 13) + (m >> 12 & 1); return half[0]!;
}
const bones8 = (h: Hold) => { for (let j = 0; j < 4; j++) if (h[2 * j]! > 255) throw new Error('More than 256 bones'); return (h[0]! | h[2]! << 8 | h[4]! << 16 | h[6]! << 24) >>> 0; };
/** Shares in whole numbers whose sum is all of it. */
function parts(h: Hold, all: number): [number, number, number, number] { const s = [1, 3, 5, 7].map(j => Math.round(h[j]! * all)); s[0]! += all - s[0]! - s[1]! - s[2]! - s[3]!; return s as [number, number, number, number]; }

/** Where each bone goes, from rest: a turn as four halves and a shift. */
type Axes = Pick<Bone, 'a' | 'b' | 'up'>;
export function movement(rest: readonly Axes[], now: readonly Axes[], to: Affine = UNIT): number[] {
  const f = new Float32Array(1), u = new Uint32Array(f.buffer), F = (x: number) => { f[0] = x; return u[0]!; };
  return rest.flatMap((r, i) => {
    const q = now[i]!, axes = (b: Axes): [V3, V3, V3] => { const t = unit(sub(b.b, b.a)), up = unit(mad(b.up, t, -dot(b.up, t))); return [t, cross(up, t), up]; }, x = axes(r), y = axes(q).map(v => [0, 1, 2].map(k => to[4 * k]! * v[0] + to[4 * k + 1]! * v[1] + to[4 * k + 2]! * v[2]) as V3);
    const m = (a: number, b: number) => y[0]![a]! * x[0][b]! + y[1]![a]! * x[1][b]! + y[2]![a]! * x[2][b]!, o = [0, 1, 2].map(k => to[4 * k]! * q.a[0] + to[4 * k + 1]! * q.a[1] + to[4 * k + 2]! * q.a[2] + to[4 * k + 3]! - m(k, 0) * r.a[0] - m(k, 1) * r.a[1] - m(k, 2) * r.a[2]);
    const t = m(0, 0) + m(1, 1) + m(2, 2); let v: number[];
    if (t > 0) { const s = 2 * Math.sqrt(t + 1); v = [(m(2, 1) - m(1, 2)) / s, (m(0, 2) - m(2, 0)) / s, (m(1, 0) - m(0, 1)) / s, s / 4]; }
    else { const k = m(0, 0) > m(1, 1) && m(0, 0) > m(2, 2) ? 0 : m(1, 1) > m(2, 2) ? 1 : 2, a = (k + 1) % 3, b = (k + 2) % 3, s = 2 * Math.sqrt(Math.max(1e-12, 1 + m(k, k) - m(a, a) - m(b, b))); v = [0, 0, 0, (m(b, a) - m(a, b)) / s]; v[k] = s / 4; v[a] = (m(k, a) + m(a, k)) / s; v[b] = (m(k, b) + m(b, k)) / s; }
    const l = Math.hypot(...v); v = v.map(c => c / l); return [i16(v[0]!, v[1]!), i16(v[2]!, v[3]!), F(o[0]!), F(o[1]!), F(o[2]!)];
  });
}
interface Dressed { scene: Scene; plates: Plate[]; clip: Uint32Array; frames: number; bones: number }
const kept = new Map<string, Dressed>();
type OwnBeast = NonNullable<Being['beast']>;
export interface Standing { f: Form; seed: number; size: number; ask: Parameters<typeof show>[2] }
const formOf = new Map<string, Standing>();
/** Its form, size and stance. */
export function beastOf(b: OwnBeast): Standing {
  const key = JSON.stringify(b); let g = formOf.get(key);
  if (!g) { if ('stage' in b) g = stagedBeast(b); else { const k = formed(b.home, b.seed, b.size); g = { f: k.form, seed: b.seed, size: k.size, ask: living(k.form, k.size, k.mass, b.seed, b.home, b.t) }; } formOf.set(key, g); }
  return g;
}
/** Finest skin of a beast, over its length, and its most hairs: what the makers gave one that is 900 pixels long. */
export const BEAST_CELL = 1 / 250, BEAST_HAIRS = 420000, BEAST_PX = 1100;
/** Dressed by its own makers, in metres; it stands as it does at its moment, so no bones go with it. */
function dressedBeast(b: OwnBeast, f: Fine): Dressed {
  const g = beastOf(b), scene = new Scene(), still = [0, 1, 0, 0, 0, 0, 0, 0]; show(scene, g, g.ask, { cell: BEAST_CELL * f.cell, hairs: Math.round(BEAST_HAIRS * f.hairs), wide: 0.32 / BEAST_PX / Math.sqrt(f.hairs) });
  for (const m of scene.mesh) { for (let i = 0; i < 3 * m.nv; i++) m.p.a[i]! *= g.size; for (let i = 0; i < m.nv; i++) m.hold.push(...still); }
  for (const r of scene.rods) { r.p = r.p.map(x => x * g.size); r.w = r.w.map(x => x * g.size); r.hold = Float32Array.from({ length: 8 * r.n }, (_, i) => still[i % 8]!); }
  return { scene, plates: [], clip: new Uint32Array(0), frames: 0, bones: 1 };
}
/** A cell of the skins of animals-2 at `fine=1`, m, about. */
const PELT_CELL = 0.008;
/** As its makers grew, coated and bent it for this moment. `cell`: times its finest cut. */
function dressedCast(b: InCast, f: Fine): Dressed {
  const { scene, film } = castGrown(b, CASTS[b.file]?.pelts ? { px: 1e-5, fine: Math.max(1, sizeOf(b).px * f.cell / PELT_CELL), hairs: f.hairs } : { px: sizeOf(b).px * f.cell }), still = [0, 1, 0, 0, 0, 0, 0, 0];
  if (!film) { for (const m of scene.mesh) for (let i = 0; i < m.nv; i++) m.hold.push(...still); return { scene, plates: [], clip: new Uint32Array(0), frames: 0, bones: 1 }; }
  return filmOfCast(scene, film);
}
/** Bones by moment, from where the first has them. */
function filmOfCast(scene: Scene, film: NonNullable<ReturnType<typeof bred>['film']>): Dressed {
  const v3 = (o: number): V3 => [film.at[o]!, film.at[o + 1]!, film.at[o + 2]!], at = (i: number) => Array.from({ length: film.bones }, (_, k) => { const o = 12 * (i * film.bones + k), a = v3(o), t = v3(o + 3); return { a, b: [a[0] + t[0], a[1] + t[1], a[2] + t[2]] as V3, up: v3(o + 6) }; }), first = at(0);
  return { scene, plates: [], clip: Uint32Array.from(Array.from({ length: film.frames }, (_, i) => movement(first, at(i))).flat()), frames: film.frames, bones: film.bones };
}
/** The generator's most hairs. Its finest skin is that of `fine=1`. */
const BRED_HAIRS = 60000;
function dressedBred(b: Bred, f: Fine): Dressed {
  const { scene, film } = bred(b, { fine: f.cell, hair: f.plain ? 0 : Math.round(BRED_HAIRS * f.hairs) }), still = [0, 1, 0, 0, 0, 0, 0, 0]; if (film) return filmOfCast(scene, film);
  for (const m of scene.mesh) for (let i = 0; i < m.nv; i++) m.hold.push(...still);
  return { scene, plates: [], clip: new Uint32Array(0), frames: 0, bones: 1 };
}
/** Its limbs as it stands: each foot is lifted by the ground that lay under it. */
export function standing(b: Being, P: Plan): Limb[] {
  const s: Stance = { ...design(b.design).poses[b.pose], ...b.stance }, h = b.heights; let key = '';
  return strike(P, limbs(P), h ? { ...s, joints: (k, J, l) => { key = k; return s.joints?.(k, J, l); }, ground: () => h[key] ?? 0 } : s);
}
/** The ground about it as its feet knew it: under each place as high as under the nearest foot. */
function under(h: Readonly<Record<string, number>>, L: Limb[]): (x: number, y: number) => number {
  const feet = L.filter(l => h[l.key] !== undefined).map(l => [l.joints[l.joints.length - 1]!, h[l.key]!] as const);
  return (x, y) => { let best = Infinity, z = 0; for (const [p, v] of feet) { const d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < best) { best = d; z = v; } } return z; };
}
/** The makers' own dressing of it. A still body is dressed as it stands; one that moves at rest, and its bones carry all that it wears. */
export function dressed(b: Being, f: Fine): Dressed {
  const key = JSON.stringify([b, f]), had = kept.get(key); if (had) return had;
  if (b.beast) { const made = dressedBeast(b.beast, f); kept.clear(); kept.set(key, made); return made; }
  if (b.cast) { const made = dressedCast(b.cast, f); kept.clear(); kept.set(key, made); return made; }
  if (b.aloft) { const g = aloftOn(b.aloft, f.cell); let made: Dressed; if (g.film) made = filmOfCast(g.scene, g.film); else { for (const m of g.scene.mesh) for (let i = 0; i < m.nv; i++) m.hold.push(0, 1, 0, 0, 0, 0, 0, 0); made = { scene: g.scene, plates: [], clip: new Uint32Array(0), frames: 0, bones: 1 }; } kept.clear(); kept.set(key, made); return made; }
  if (b.swims || b.sea || b.cousin) { const scene = b.cousin ? cousinBody(b.cousin, f.cell, f.plain ? 0 : f.hairs) : b.sea ? seaBody(b.sea) : swims(b.swims!, f.level ?? 3); for (const m of scene.mesh) for (let i = 0; i < m.nv; i++) m.hold.push(0, 1, 0, 0, 0, 0, 0, 0); const made = { scene, plates: [], clip: new Uint32Array(0), frames: 0, bones: 1 }; kept.clear(); kept.set(key, made); return made; }
  if (b.bred) { const made = dressedBred(b.bred, f); kept.clear(); kept.set(key, made); return made; }
  const d = design(b.design), P0 = planOf(b), P: Plan = { ...P0, cell: P0.cell * f.cell, fine: f.plain ? [] : P0.fine }, R: Rest = body(JSON.stringify([b.design, b.far, b.seed, b.who, f.cell, !!f.plain]), undefined, P), moves = b.pose === 'clip';
  const coat = b.far && d.coat ? dye(d.coat, b.seed ?? 1, b.far) : d.coat ?? {}, scene = new Scene(), plates: Plate[] = [], o: Wear = { seed: b.coatSeed ?? b.seed ?? 1, wet: b.wet ?? 0, dust: b.dust ?? 0, soil: b.soil ?? d.soil, hairs: f.hairs, glow: d.glow, plates };
  if (!moves && !d.poses[b.pose]) throw new Error(`'${b.design}' has no pose '${b.pose}'`);
  const still = moves ? undefined : standing(b, P); if (still && b.heights) o.ground = under(b.heights, still); wear(scene, R, coat, still, o);
  let clip = new Uint32Array(0), frames = 0;
  if (moves) {
    const film = filmOf(b.design); if (!film) throw new Error(`'${b.design}' has no movement`);
    const rest = limbs(P), all: number[] = []; frames = Math.round(film.secs * FPS);
    for (let i = 0; i < frames; i++) { const q = film.pose(i / FPS) as { s: Parameters<typeof strike>[2]; at?: Affine }; all.push(...movement(R.B, bonesOf(strike(P, rest, q.s)), q.at)); }
    clip = Uint32Array.from(all);
  }
  const made: Dressed = { scene, plates: f.plain ? [] : plates, clip, frames, bones: R.B.length }; kept.set(key, made); if (kept.size > 1) kept.delete(kept.keys().next().value!);
  return made;
}
/** Words with their head and movement in front. `each`: triangles to a piece of the thing, of which it has `pieces`. */
function begun(d: Dressed, count: number, pieces: number, each: number, lists: readonly number[]): { words: Uint32Array<ArrayBuffer>; f: Float32Array; at: number[]; corners: number } {
  const chunk = Math.max(1, Math.ceil(count / pieces)), at: number[] = []; let o = HEAD + d.clip.length; for (const n of lists) { at.push(o); o += n; }
  const words = new Uint32Array(o); words.set([d.frames, d.bones, 0, 0, 0, 0, count, chunk]); words.set(d.clip, HEAD);
  return { words, f: new Float32Array(words.buffer), at, corners: 3 * each * chunk };
}
const none = () => new Uint32Array(0);

/** Skin, eyes, webs, quills and mirror plates: all that is triangles. */
export function skinWords(b: Being, f: Fine, pieces: number): Made {
  const d = dressed(b, f), S = d.scene, nv = S.mesh.reduce((s, m) => s + m.nv, 0), nt = S.mesh.reduce((s, m) => s + m.nt, 0), { words, f: F, at, corners } = begun(d, nt, pieces, 1, [CORNER * nv, 3 * nt, ROW * S.mat.length]); words.set(at, 2);
  let v = 0, t = at[1]!;
  for (const m of S.mesh) {
    for (let i = 0; i < m.nv; i++) {
      const o = at[0]! + CORNER * (v + i), h = m.hold.slice(8 * i, 8 * i + 8), s = parts(h, 65535), R = m.rest ?? m.p.a;
      F.set([m.p.a[3 * i]!, m.p.a[3 * i + 1]!, m.p.a[3 * i + 2]!], o); words[o + 3] = packNormal(unit([m.q.a[3 * i]!, m.q.a[3 * i + 1]!, m.q.a[3 * i + 2]!])); words[o + 4] = bones8(h); words[o + 5] = (s[1] << 16 | s[0]) >>> 0; words[o + 6] = (s[3] << 16 | s[2]) >>> 0;
      F.set([R[3 * i]!, R[3 * i + 1]!, R[3 * i + 2]!], o + 7); if (m.aux) for (let k = 0; k < 4; k++) words[o + 10 + k] = bytes(m.aux, 16 * i + 4 * k); /* in full: a pattern counts its cells by them */ F.set([m.t.a[3 * i]!, m.t.a[3 * i + 1]!], o + 14);
      words[o + 16] = bytes([0, 1, 2].map(k => Math.min(255, Math.max(0, m.c.a[3 * i + k]! * 128)) | 0).concat(m.t.a[3 * i + 2]! * 128 | 0), 0);
    }
    for (let i = 0; i < m.nt; i++) { words[t++] = (m.f.a[3 * i]! + v | m.m[i]! << 24) >>> 0; words[t++] = m.f.a[3 * i + 1]! + v; words[t++] = m.f.a[3 * i + 2]! + v; }
    v += m.nv;
  }
  S.mat.forEach((m, i) => F.set(m.raw ?? packOld(m), at[2]! + ROW * i));
  return { index: none(), words, corners };
}
const packed3 = (v: V3, step: number) => { const q = v.map(x => Math.round(Math.min(Math.max(x / step, -1), 1) * 511) & 1023); return (q[0]! | q[1]! << 10 | q[2]! << 20) >>> 0; };
/** Fur and bristles. */
export function hairWords(b: Being, f: Fine, pieces: number): Made {
  const d = dressed(b, f), r = d.scene.rods, n = r.reduce((s, x) => s + x.n, 0), { words, f: F, at, corners } = begun(d, n, pieces, 6, [STRAND * n, ROW * (r.some(x => x.tip) ? d.scene.mat.length : 0)]); words[5] = at[0]!; const pelt = r.some(x => x.tip); if (pelt) { words[4] = at[1]!; d.scene.mat.forEach((m, i) => F.set(packOld(m), at[1]! + ROW * i)); }
  const lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9]; let step = 1e-9, wide = 1e-9;
  for (const x of r) for (let i = 0; i < x.n; i++) { wide = Math.max(wide, x.w[i]!); for (let k = 0; k < 3; k++) { const p = x.p[12 * i + k]!; lo[k] = Math.min(lo[k]!, p); hi[k] = Math.max(hi[k]!, p); for (let j = 0; j < 3; j++) step = Math.max(step, Math.abs(x.p[12 * i + 3 * j + 3 + k]! - x.p[12 * i + 3 * j + k]!)); } }
  const span = n ? Math.max(1e-6, hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!) : 1; F.set(n ? [...lo, span, step, wide] : [0, 0, 0, 1, 1, 1], 8); let o = at[0]!;
  for (const x of r) for (let i = 0; i < x.n; i++, o += STRAND) {
    const p = (j: number): V3 => [x.p[12 * i + 3 * j]!, x.p[12 * i + 3 * j + 1]!, x.p[12 * i + 3 * j + 2]!], a = p(0), h = Array.from(x.hold.subarray(8 * i, 8 * i + 8)), s = parts(h, 255), e = a.map((v, k) => (v - lo[k]!) / span), c = x.c;
    words[o] = u16(e[0]!, e[1]!); words[o + 1] = (Math.round(e[2]! * 65535) | u8(x.w[i]! / wide) << 16 | s[0] << 24) >>> 0;
    for (let j = 0; j < 3; j++) words[o + 2 + j] = packed3(sub(p(j + 1), p(j)), step);
    words[o + 5] = (c[8 * i]! | c[8 * i + 1]! << 8 | c[8 * i + 2]! << 16 | s[1] << 24) >>> 0; words[o + 6] = (c[8 * i + 4]! | c[8 * i + 5]! << 8 | c[8 * i + 6]! << 16 | s[2] << 24) >>> 0; words[o + 7] = bones8(h);
    // A pelt's hairs keep what is in them at four points, and their tip's width; they stand as they are.
    if (x.tip) { words[o + 5] = bytes(c, 8 * i); words[o + 6] = bytes(c, 8 * i + 4); words[o + 8] = u8(x.tip[i]! / Math.max(x.w[i]!, 1e-12)) | x.mat << 8; }
  }
  return { index: none(), words, corners: n ? corners : 3 };
}
/** Scales: each as the few numbers it is drawn out from. */
export function plateWords(b: Being, f: Fine, pieces: number): Made {
  const d = dressed(b, f), n = d.plates.length, { words, f: F, at, corners } = begun(d, n, pieces, PLATE_TRIANGLES, [PLATE * n, ROW]); words[5] = at[0]!; words[4] = at[1]!; /* scales keep their wet here, where strands have their box */ F[8] = b.wet ?? 0;
  F.set(packOld(d.scene.mat.find(m => m.kind === 13) ?? { kind: 13, refl: [0, 0, 0] }), at[1]!);
  d.plates.forEach((p, i) => {
    const o = at[0]! + PLATE * i, s = parts(p.hold, 65535), rag = p.rags.map(r => u8((r - 0.5))), base = p.base.map(v => u8(Math.sqrt(Math.max(v, 0))));
    F.set(p.p, o); F.set(p.q, o + 3); words[o + 6] = packNormal(p.n); words[o + 7] = packNormal(p.d); words[o + 8] = (f16(p.long) << 16 | f16(p.w)) >>> 0; words[o + 9] = (f16(p.radius) << 16 | f16(p.lift)) >>> 0;
    words[o + 10] = bytes(rag, 0); words[o + 11] = (rag[4]! | rag[5]! << 8 | p.dust << 16 | u8(p.gloss) << 24) >>> 0; words[o + 12] = (base[0]! | base[1]! << 8 | base[2]! << 16 | u8(p.silver) << 24) >>> 0; words[o + 13] = u8(p.clear);
    words[o + 14] = bones8(p.hold); words[o + 15] = (s[1] << 16 | s[0]) >>> 0; words[o + 16] = (s[3] << 16 | s[2]) >>> 0;
  });
  return { index: none(), words, corners: n ? corners : 3 };
}
