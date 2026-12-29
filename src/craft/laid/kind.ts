/**
 * A kind whose things come from laid scenes (scene.ts): each shape is a mesh as its maker gave it, with coarser ones for afar, each thing one of its copies where the maker put it.
 * `laidKind` makes one for a lane's own makers; its `place` says which scene belongs to a cell and how the scene's axes lie there.
 */
import { kind, type Item, type Kind, type PieceGroup, type PlaceContext, type Cell, type Quat, type SettingsSpec, wgslName } from '../../engine/kind';
import { type Moment, phase, rate } from '../../universe/clock';
import { mat3ToQuat } from '../../core/camera';
import type { Faces } from '../../engine/solid/bodies';
import type { Lamp } from '../../engine/surface/lamps';
import type { Mist } from '../../engine/surface/mist';
import { OLD_MAT, oldWgsl, packOld } from './dress';
import { type Part, MOST_MATS, coarser, gather, matsOf, pack, placeOn, spanOf } from './mesh';
import type { LaidCopy, LaidMaker, LaidMaterial, LaidMesh, LaidScene, Rows, V3 } from './scene';
import wgsl from './laid.wgsl?raw';

/** Parts of the scene that `ask` gives, or a body its maker cuts at each level; `cellsM`: of its cells at level 0 to 3, m. A cut may say in which order its materials stand (`mats`). */
export type Source = { ask: unknown; parts: readonly Part[]; /** It beats: so many moments of a round, each the scene of `ask` with `beat` from 0 to 1, all of the same corners. */ beats?: number } | { cut: unknown; cellsM: readonly number[] };
/** `mats`: its materials, as dress.ts packs them. `mid`, `half`: the ball that stands for it from afar. */
export interface Shape { of: Source; mid: V3; half: V3; mats: readonly number[] }
export interface Copy { m: Rows; tint: V3; /** How far it is in its beat when the clock stands at nought, 0 to 1; its beats in one round of the thing's clock, a whole number. */ beat?: number; beats?: number; /** Which of the thing's joints carries it. */ joint?: number }
export interface Laid { shape: Shape; copies: readonly Copy[] }
/** `spanM`: holds all copies; `grow`: how much the largest copy is larger than its shape. */
export interface Thing extends Shape { spanM: number; grow: number; mists?: readonly Mist[]; lamps?: readonly Lamp[]; /** Seconds of a round of its beat. */ beatS?: number; /** What `joints` of its kind go by, a plain record. */ goes?: unknown; /** It moves as one, and begins anew: seconds, and for each moment of the round the eight words of a joint, from where it lies at the first. */ film?: { secs: number; at: readonly number[] } }

/** The film of a thing by its matrices, moment by moment, rows of twelve; `by`: where its axes lie on the item's. */
export function filmBy(secs: number, m: readonly (readonly number[])[], by: V3 = [0, 0, 0]): NonNullable<Thing['film']> {
  const a = m[0]!, at = m.flatMap(b => {
    // Away from where it lies first and to where it lies then: both only turned and moved, and as large as one another.
    const s = (a[0]! ** 2 + a[4]! ** 2 + a[8]! ** 2), r = [0, 1, 2].flatMap(i => [0, 1, 2].map(j => (b[4 * i]! * a[4 * j]! + b[4 * i + 1]! * a[4 * j + 1]! + b[4 * i + 2]! * a[4 * j + 2]!) / s)), p = [0, 1, 2].map(k => a[4 * k + 3]! + by[k]!);
    return [...mat3ToQuat(r), ...[0, 1, 2].map(i => b[4 * i + 3]! + by[i]! - r[3 * i]! * p[0]! - r[3 * i + 1]! * p[1]! - r[3 * i + 2]! * p[2]!), 1];
  });
  return { secs, at };
}
/** An item on film, with room for its whole way. */
export function moving(i: Item<Thing, Copy>, film: NonNullable<Thing['film']>): Item<Thing, Copy> {
  let far = 0; for (let k = 0; k < film.at.length; k += 8) { const q = film.at.slice(k, k + 4); for (const g of i.groups ?? []) { const p = turnedBy(g.at as unknown as V3, q); far = Math.max(far, Math.hypot(...p.map((v, c) => v + film.at[k + 4 + c]! - g.at[c]!))); } }
  return { ...i, data: { ...i.data, spanM: i.data.spanM + far, film }, groups: i.groups?.map(g => ({ ...g, reachM: g.reachM + far })) };
}
const turnedBy = (v: V3, q: readonly number[]): V3 => { const [x, y, z, w] = q as [number, number, number, number], a = 2 * (y * v[2] - z * v[1]), b = 2 * (z * v[0] - x * v[2]), c = 2 * (x * v[1] - y * v[0]); return [v[0] + w * a + y * c - z * b, v[1] + w * b + z * a - x * c, v[2] + w * c + x * b - y * a]; };

/** Copies that are chosen and left out together. */
const RUN = 40;
/** Shapes put once and smaller than this, in triangles, are gathered: all that lie in one square of the land, m. */
const SMALL = 3000, SQUARE = 7;
/** Cells across a shape at each level before the last, which is the maker's own mesh. */
const COARSE = [14, 45, 150] as const;
export const LEVELS = 4;
const UNIT: Rows = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

function shapeOf(ask: unknown, meshes: readonly LaidMesh[], materials: readonly LaidMaterial[], parts: Part[]): Shape {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const q of parts) { const M = meshes[q.mesh]!; for (let i = 0; i < M.corners; i++) { const a = 3 * i, p = q.m ? placeOn(q.m, M.p[a]!, M.p[a + 1]!, M.p[a + 2]!) : [M.p[a]!, M.p[a + 1]!, M.p[a + 2]!]; for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c]!, p[c]!); hi[c] = Math.max(hi[c]!, p[c]!); } } }
  return { of: { ask, parts }, mid: [0, 1, 2].map(c => (lo[c]! + hi[c]!) / 2) as unknown as V3, half: [0, 1, 2].map(c => (hi[c]! - lo[c]!) / 2) as unknown as V3, mats: matsOf(parts.map(q => meshes[q.mesh]!)).flatMap(n => packOld(materials[n]!)) };
}
/** The shapes of a scene, each with its copies. `apart`: small ones are not gathered, each can be moved by itself. */
export function shapesOf(ask: unknown, { meshes, materials, copies }: LaidScene, apart = false): Laid[] {
  const by = new Map<number, Copy[]>(), out: Laid[] = [], squares = new Map<string, Part[]>();
  for (const { mesh, m, tint } of copies) if (meshes[mesh]!.triangles) (by.get(mesh) ?? by.set(mesh, []).get(mesh)!).push({ m, tint });
  for (const [mesh, l] of by) {
    const M = meshes[mesh]!, c = l[0]!;
    if (apart || l.length > 1 || M.triangles >= SMALL || M.data) { out.push({ shape: shapeOf(ask, meshes, materials, [{ mesh }]), copies: l }); continue; }
    const key = `${Math.floor(c.m[3]! / SQUARE)},${Math.floor(c.m[7]! / SQUARE)},${matsOf([M]).join()}`; (squares.get(key) ?? squares.set(key, []).get(key)!).push({ mesh, m: c.m, tint: c.tint });
  }
  for (const l of squares.values()) out.push({ shape: shapeOf(ask, meshes, materials, l), copies: [{ m: UNIT, tint: [1, 1, 1] }] });
  return out;
}
export const cutShape = (cut: unknown, cellsM: readonly number[], mid: V3, half: V3, material: LaidMaterial): Shape => ({ of: { cut, cellsM }, mid, half, mats: packOld(material) });

const stretch = (m: Rows) => Math.max(Math.hypot(m[0]!, m[4]!, m[8]!), Math.hypot(m[1]!, m[5]!, m[9]!), Math.hypot(m[2]!, m[6]!, m[10]!));
/** Neighbours together, halved along the longest side until a run is short. */
function runs(all: readonly Copy[]): (readonly Copy[])[] {
  if (all.length <= RUN) return all.length ? [all] : [];
  const wide = [3, 7, 11].map(i => { let a = Infinity, b = -Infinity; for (const c of all) { a = Math.min(a, c.m[i]!); b = Math.max(b, c.m[i]!); } return b - a; }), i = 3 + 4 * wide.indexOf(Math.max(...wide)), order = [...all].sort((p, q) => p.m[i]! - q.m[i]!), half = all.length >> 1;
  return [...runs(order.slice(0, half)), ...runs(order.slice(half))];
}
/** Copies of one shape as one item. Shapes as wide as a house have a level for each copy. */
export function item(n: number, place: { frame: string; offset: [number, number, number]; turn: Quat }, { shape, copies }: Laid, mists?: readonly Mist[], lamps?: readonly Lamp[]): Item<Thing, Copy> {
  const r = Math.hypot(...shape.half), parts = r * Math.max(...copies.map(c => stretch(c.m))) > 5 ? copies.map(c => [c]) : runs(copies), groups = parts.map((l): PieceGroup => {
    const mids = l.map(c => placeOn(c.m, ...shape.mid)), at = [0, 1, 2].map(k => { const v = mids.map(q => q[k]!); return (Math.min(...v) + Math.max(...v)) / 2; }) as unknown as V3;
    return { count: l.length, at, reachM: Math.max(...l.map((c, i) => 1.01 * r * stretch(c.m) + Math.hypot(mids[i]![0] - at[0], mids[i]![1] - at[1], mids[i]![2] - at[2]))) };
  });
  return { n, place, data: { ...shape, spanM: Math.max(...groups.map(g => Math.hypot(...g.at) + g.reachM), ...(mists ?? []).map(q => Math.hypot(...q.at) + (q.is === 'drop' ? 2 * q.high + q.half + 6 : q.is === 'fall' ? 2 * q.high + 33 * Math.hypot(...q.wind) + 2 * q.half : Math.hypot(...q.half))), ...(lamps ?? []).map(q => Math.hypot(...q.p))), grow: Math.max(...copies.map(c => stretch(c.m))), ...mists?.length && { mists }, ...lamps?.length && { lamps } }, pieces: parts.flat(), groups };
}
/** What a level is off by, m: half a cell. */
const offBy = (t: Thing, l: number) => t.grow * ('cut' in t.of ? 0.3 * t.of.cellsM[l]! : l === LEVELS - 1 ? 1e-5 * Math.max(...t.half) : Math.max(...t.half) / COARSE[l]!);
const keys = new Map<string, Source>(), keyOf = (t: Thing): Source => { const k = JSON.stringify(t.of); return keys.get(k) ?? keys.set(k, t.of).get(k)!; };

export function wordsOf(maker: LaidMaker, q: Source, level: number, skied = false) {
  if ('cut' in q) {
    const all = gather([maker.cut!(q.cut, level)], [{ mesh: 0 }], (q.cut as { mats?: readonly number[] }).mats); let o = all;
    for (let n = 400; o.index.length / 3 > (maker.most ?? Infinity); n *= 0.7) o = coarser(all, spanOf(all) / n);
    return pack(o, skied);
  }
  const at = (ask: unknown) => gather(maker.scene(ask).meshes, q.parts), many = q.beats ?? 1, whole = at(many > 1 ? { ...q.ask as object, beat: 0 } : q.ask);
  if (many > 1) whole.later = Array.from({ length: many - 1 }, (_, k) => { const c = at({ ...q.ask as object, beat: (k + 1) / many }); if (c.mat.length !== whole.mat.length) throw new Error('A shape that beats keeps its corners'); return { p: c.p, n: c.n }; });
  return pack(level === LEVELS - 1 ? whole : coarser(whole, spanOf(whole) / COARSE[level]!), skied);
}

/** Where a corner is by the clock, and which way it looks. */
const STANDS = 'fn KIND_gone(it: Head, own: u32, p: vec3f) -> vec3f { return p; }\nfn KIND_faced(it: Head, own: u32, n: vec3f) -> vec3f { return n; }', MOVES = 'fn KIND_gone(it: Head, own: u32, p: vec3f) -> vec3f { return jointed(joint(it, own), p); }\nfn KIND_faced(it: Head, own: u32, n: vec3f) -> vec3f { return turned(n, joint(it, own).turn); }';
const FACE = (at: string) => `select(unfolded(unpack2x16snorm(pool[${at} + 3u])), short_way(pool[${at} + 3u]), LAID_SKIED)`, STILL = `    let o = it.made + v * 6u;\n    p = old_v(o);\n    n = ${FACE('o')};\n`;
/** Between two moments of its beat; what does not beat has one. */
const BEATS = `    let one = KIND_read(it.row);
    let many = u32(one.beats);
    let o = it.made + v * (2u + 4u * many);
    p = old_v(o);
    n = ${FACE('o')};
    if (many > 1u) {
      let at = fract(one.now * k.beats + k.beat) * one.beats;
      let i = min(u32(at), many - 1u);
      let j = (i + 1u) % many;
      let a = select(o, o + 2u + 4u * i, i > 0u);
      let b = select(o, o + 2u + 4u * j, j > 0u);
      p = mix(old_v(a), old_v(b), at - f32(i));
      n = normalize(mix(unfolded(unpack2x16snorm(pool[a + 3u])), unfolded(unpack2x16snorm(pool[b + 3u])), at - f32(i)) + vec3f(0.0, 0.0, 1e-6));
    }
`;
/** Materials one goes through: leaves and cloud (scene.ts `kind`). */
const GIVES = new Set([0, 13]);
/** The triangles of a shape that stop a body: the maker's own, but for leaves. */
function firm(maker: LaidMaker, q: Source): Faces {
  const p: number[] = [], f: number[] = [];
  const lay = (M: LaidMesh, m: Rows | undefined, gives: (material: number) => boolean) => {
    const to = new Map<number, number>();
    for (let i = 0; i < M.triangles; i++) if (!gives(M.m[i]!)) for (let c = 0; c < 3; c++) { const v = M.f[3 * i + c]!; let w = to.get(v); if (w === undefined) { to.set(v, w = p.length / 3); const [x, y, z] = [M.p[3 * v]!, M.p[3 * v + 1]!, M.p[3 * v + 2]!]; p.push(...m ? placeOn(m, x, y, z) : [x, y, z]); } f.push(w); }
  };
  if ('cut' in q) lay(maker.cut!(q.cut, LEVELS - 2), undefined, () => false);
  else { const { meshes, materials } = maker.scene(q.ask), gives = (m: number) => GIVES.has(materials[m]?.kind ?? 4); for (const { mesh, m } of q.parts) lay(meshes[mesh]!, m, gives); }
  return { p: Float32Array.from(p), f: Uint32Array.from(f) };
}

const NAMES = Array.from({ length: MOST_MATS * OLD_MAT }, (_, i) => `m${i}`);
export function laidKind<T extends SettingsSpec = Record<never, never>>(id: string, maker: LaidMaker, o: Pick<Kind, 'under'> & Partial<Pick<Kind, 'imagined' | 'fields' | 'wanted' | 'with'>> & { /** Its meshes say how much of the sky each corner sees, and one looks through its panes. */ skied?: boolean; settings?: T; layers: NonNullable<Kind['place']>['layers']; items(ctx: PlaceContext<any>, cell: Cell): Iterable<Item<Thing, Copy>>; /** What stops nobody, by what its maker was asked: animals, what floats. */ soft?: true | ((ask: any) => boolean); /** The first job of a worker makes the whole scene: how long that takes. */ sceneMs?: number; /** Things of it may have a `film`. */ moving?: true; /** Shapes of it may beat. */ beats?: true; /** Its copies go each their own way (`Copy.joint`, `Thing.goes`); its lamps may go with them. */ joints?: NonNullable<Kind<any, Thing>['joints']>; /** Its lamps now, where they do not hang where the thing says. */ lampsNow?: (t: Thing, m: Moment) => readonly Lamp[]; /** Its corners say how warm they are: thousands of K, in place of their first uv. */ heat?: true }) {
  const still = [0, 0, 0, 1, 0, 0, 0, 1];
  return kind({
    id, under: o.under, ...o.with && { with: o.with }, ...o.joints && { joints: o.joints }, ...o.moving && { joints: { count: () => 1, at: (t: Thing, m: Moment, out: Float32Array) => { const f = t.film, n = f ? f.at.length / 8 : 0, i = f ? 8 * Math.min(n - 1, Math.floor(phase(m, rate(f.secs)) * n)) : 0; out.set(f ? f.at.slice(i, i + 8) : still); } } }, ...o.imagined && { imagined: true as const }, ...o.settings && { settings: o.settings }, ...o.fields && { fields: o.fields }, ...o.wanted && { wanted: o.wanted as never },
    place: { layers: o.layers, items: o.items },
    reachM: (i: Item<Thing, Copy>) => i.data.spanM,
    mist: (t: Thing) => t.mists ?? [],
    lamps: (t: Thing, m?: Moment) => o.lampsNow && m !== undefined ? o.lampsNow(t, m) : t.lamps ?? [],
    levels: [
      // A ball as large as the thing: seen for a moment, and from very far.
      { error: (t: Thing) => ({ lengthM: 0.5 * t.grow * Math.max(...t.half), light: 0.2 }), corners: 60, bytes: () => 0 },
      ...Array.from({ length: LEVELS }, (_, l) => ({ error: (t: Thing) => ({ lengthM: offBy(t, l), light: 0.01 }), needs: { job: `cut${l}` }, bytes: () => 1e5 * 4 ** l })),
    ],
    row: { fixed: { mid: 'vec3f', half: 'vec3f', ...Object.fromEntries(NAMES.map(n => [n, 'f32' as const])), ...o.beats && { beats: 'f32' as const } }, ...o.beats && { time: { now: 'f32' as const } } },
    ...o.beats && { time: (t: Thing, m: Moment) => ({ now: t.beatS ? phase(m, rate(t.beatS)) : 0 }) as never },
    fixed: (t: Thing) => ({ mid: t.mid, half: t.half, ...Object.fromEntries(NAMES.map((n, i) => [n, t.mats[i] ?? 0])), ...o.beats && { beats: 'beats' in t.of ? t.of.beats ?? 1 : 1 } }) as never,
    piece: { row: { fixed: { a: 'vec4f', b: 'vec4f', c: 'vec4f', tint: 'vec3f', ...o.beats && { beat: 'f32' as const, beats: 'f32' as const }, ...o.joints && { joint: 'f32' as const } } }, values: (c: Copy) => ({ ...o.beats && { beat: c.beat ?? 0, beats: c.beats ?? 1 }, ...o.joints && { joint: c.joint ?? 0 }, a: c.m.slice(0, 4), b: c.m.slice(4, 8), c: c.m.slice(8, 12), tint: c.tint }) },
    ...o.soft !== true && { solid: { estimateMs: o.sceneMs ?? 8000, keep: maker.version, of: (t: Thing) => 'ask' in t.of && typeof o.soft === 'function' && o.soft(t.of.ask) ? null : keyOf(t), at: (c: Copy) => ({ rows: c.m }), faces: (q: Source) => firm(maker, q) } },
    jobs: Object.fromEntries(Array.from({ length: LEVELS }, (_, l) => [`cut${l}`, { estimateMs: o.sceneMs ?? 8000, keep: `${maker.version}|laid-${o.skied ? 2 : 1}`, of: keyOf, run: (q: Source) => wordsOf(maker, q, l, o.skied) }])),
    gpu: { gloss: true, ...o.skied && { sky: true as const, panes: true as const }, wgsl: `${oldWgsl}\nconst LAID_SKIED = ${!!o.skied};\nconst LAID_MATS = 6u;\nconst OLD_MAT_WORDS = ${OLD_MAT}u;\n${wgsl.replace('KIND_MOVING', o.moving || o.joints ? MOVES : STANDS).replace('  KIND_BEATS\n', o.beats ? BEATS : STILL).replaceAll('KIND_OWN', o.joints ? 'u32(k.joint)' : '0u').replace('  KIND_HEAT\n', o.heat ? '  made.kelvin = 1000.0 * h.uv.x;\n  heard_as = u32(8.0 * h.uv.y + 0.5);\n' : '').replaceAll('KIND_', `${wgslName(id)}_`)}` },
  });
}
export type { LaidCopy };
