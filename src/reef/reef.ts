/**
 * Living reefs (cloud/reef-life): their maker's own text (old/) says which coral, weed, fish and grass stands where, and in which form; here his places become laid scenes. A place only orders its corals and soft ones.
 * Each order is a shape of its own, which a job of the engine grows; how large it will be and of what it is made is known before (shapes.json, made by tools/reef/shapes.ts).
 * Their water is the engine's: metres, z up, 0 the level of the sea.
 */
import type { LaidCopy, LaidMaterial, LaidMesh, LaidScene, V3 } from '../craft/laid/scene';
import { laidMesh, times } from '../craft/laid/kit';
import { type Copy, type Laid, shapesOf } from '../craft/laid/kind';
import { matsOf } from '../craft/laid/mesh';
import { packOld } from '../craft/laid/dress';
import type { Lamp } from '../engine/surface/lamps';
import type { Mist } from '../engine/surface/mist';
import { type Mesh, type Part, Scene, UNIT } from '../alien/old/living-ground/kit.ts';
import { FISH, type Swimmer, type Swum, fish, posed, school, swum } from '../fauna/reef/swim.ts';
import { BASE, FLUO, PIG, type Spec, type Stuff, table } from '../fauna/reef/stuff.ts';
import { type Order, growOne, ordered } from './old/nursery.ts';
import { VIEWS, type View } from './old/views.ts';
import { BANK, KELP, seagrass, shoal, sways } from './old/scenes.ts';
import { shift } from './old/surge.ts';
import { grass, kelp } from './old/weed.ts';
import type { ReefView } from './places';
import known from './shapes.json';

const KEEP = 2, made = new Map<string, View>();
/** `t`: a moment of his two clips, sea grass in the surge and the school, s. */
export function reefView(id: ReefView, t = 0): View {
  const key = `${id} ${t}`; let v = made.get(key); if (v) return v;
  v = !t ? VIEWS[id]!() : id === 'seagrass-bank' ? seagrass(t) : id === 'fish-school' ? shoal(t) : VIEWS[id]!();
  if (made.size >= KEEP) made.delete(made.keys().next().value!);
  made.set(key, v); return v;
}

/** Sixteen bands from 400 nm, 20 nm each, at the makers' three colours: 610, 550 and 465 nm. */
const three = (s: Spec): V3 => [610, 550, 465].map(l => { const x = (l - 400) / 20, i = Math.floor(x), f = x - i; return s[i]! * (1 - f) + s[i + 1]! * f; }) as unknown as V3;
/** Numbers of a stuff as `reef_matter` reads them (craft/laid/reef.wgsl). */
function stuffRow(s: Stuff): LaidMaterial {
  // What gives light of its own, by the amount that goes as its third: on the laid scale, where the Sun on a card is 19.6; there it was 1.
  if (s.glow) return { kind: 4, refl: three(s.base ?? BASE.tissue), rough: s.rough ?? 0.8, f0: s.f0 ?? 0.001, emit: three(s.glow).map(v => 19.6 * v) as unknown as V3 };
  const f = s.fluo ?? FLUO.none, taken = f.ex.reduce((a, b) => a + b, 0);
  return { kind: 73, refl: [0, 0, 0], raw: [...three(s.base ?? BASE.tissue), ...three(s.p1 ?? PIG.none), ...three(s.p2 ?? PIG.none), ...three(f.em).map(v => v * taken), s.thin ?? 0, s.mirror ?? 0, s.rough ?? 0.8, s.f0 ?? 0.001, s.bump ?? 0.15, s.fine ?? 300, s.skin ?? 0] };
}
/** Amounts of the two pigments and of the glow travel as a colour: the first, all with a little, the glow, each over this. */
export const AMOUNT = 2, LITTLE = 0.01;
const amounts = (c: ArrayLike<number>, n: number): Float32Array => { const o = new Float32Array(3 * n); for (let i = 0; i < 3 * n; i += 3) { const a = Math.max(c[i]!, 0) / AMOUNT, b = Math.max(c[i + 1]!, 0) / AMOUNT; o[i] = a; o[i + 1] = a + b + LITTLE; o[i + 2] = Math.max(c[i + 2]!, 0) / AMOUNT; } return o; };
const meshOf = (M: Mesh, sc: Scene): LaidMesh => {
  const l = laidMesh(M), all = table(sc), m = Array.from(l.m, i => sc.mat[i]!.nv ?? 0), c = amounts(l.c, l.corners);
  m.forEach((i, t) => { if (all[i]!.s.glow) for (let k = 0; k < 3; k++) { const v = 3 * l.f[3 * t + k]!; c.fill(l.c[v + 2]!, v, v + 3); } });
  return { ...l, c, m };
};
/** A tint of pigments, first and second, for amounts as they travel: both as the first. */
const tintOf = (t: V3): V3 => [t[0], t[0], t[2]];

/** Shapes that are asked for by themselves: an order of the nursery, a tuft of sea grass, a kelp, a fish; `beat`: how far round its beat, 0 to 1, for those that have one. */
export type ShapeAsk = { order: Order } | { tuft: [v: number, thin: number] } | { kelp: [v: number, fine: number] } | { fish: string; face: number; fine: number };
export type ReefAsk = (ShapeAsk | { reef: ReefView; t?: number }) & { beat?: number };
/** Moments in a round of each, by its maker: his orders had four, all else eight; a kelp is so large that it has four here. */
const beatsOf = (a: ShapeAsk): number => 'order' in a ? a.order.swell ? 4 : 1 : 'kelp' in a ? 4 : 8;
/** More triangles than this in all moments of its beat: his instances of one cup are instances here too, and what is so large stands still. */
const HEAVY = 2e6;
const lone = (sc: Scene, M: Mesh): Part[] => [{ mesh: sc.add(M), m: UNIT }];
function partsOf(sc: Scene, a: ShapeAsk, beat: number): Part[] {
  if ('order' in a) return growOne(sc, a.order.swell ? { ...a.order, phase: beat } : a.order).parts;
  if ('fish' in a) return lone(sc, fish(sc, FISH[a.fish]!, a.face, beat, a.fine));
  if ('kelp' in a) { const [v, fine] = a.kelp; return kelp(sc, v + 1, 9.1, 5 + 3 * v, fine, q => { const [x, y] = shift(KELP.swell, v * 9, v * 5, q[2] - 9.2, beat * KELP.swell.T); return [0.95 * x + 0.9, 0.95 * y + 0.2]; }).parts; }
  // Word for word as `seagrass` of scenes.ts bends them.
  const [v, thin] = a.tuft; return lone(sc, grass(sc, v + 1, 0.42, thin === 2 ? 13 : 20, thin, p => { const s = BANK.swell, [x, y] = shift(s, -beat * 22 * Math.cos(0.2), 0, -3 + p[2], 0), q = Math.max(0, p[2] / 0.42), l = Math.hypot(x, y) + 1e-9, r = 0.55 * 0.42 * Math.tanh(l / 0.18), c = q ** 1.4; return [p[0] + (x / l * r + 0.07) * c, p[1] + y / l * r * c, p[2] * (1 - 0.30 * (r / 0.42) ** 2 * q - 0.05 * q)]; }, 0.10));
}
/** One shape, its parts as a mesh each. */
function shapeScene(a: ShapeAsk, beat: number): LaidScene {
  const sc = new Scene(), parts = partsOf(sc, a, beat);
  return { meshes: sc.mesh.map(M => meshOf(M, sc)), materials: table(sc).map(x => stuffRow(x.s)), copies: parts.flatMap((p): LaidCopy[] => p.mesh === undefined ? [] : [{ mesh: p.mesh, m: p.m, tint: tintOf((p.tint ?? [1, 1, 1]) as V3) }]) };
}
/** What each object of a place is that is a shape by itself, and how far in its beat it stands there. */
export function shapesIn(s: Scene): Map<number, { ask: ShapeAsk; beat: number; roundS: number }> {
  const out = new Map<number, { ask: ShapeAsk; beat: number; roundS: number }>(), waits = ordered.get(s);
  s.obj.forEach((parts, o) => { const w = parts.length === 1 && parts[0]!.mesh !== undefined ? waits?.get(parts[0]!.mesh) : undefined; if (!w) return; const { phase, ...order } = w; out.set(o, { ask: { order: phase === undefined ? w : order }, beat: phase ?? 0, roundS: w.swell?.T ?? 0 }); });
  for (const [o, q] of sways.get(s) ?? []) { const { beat, ...ask } = q; out.set(o, { ask, beat, roundS: 'kelp' in q ? KELP.swell.T : BANK.swell.T }); }
  for (const [o, { beat, ...ask }] of posed.get(s)?.objects ?? []) out.set(o, { ask, beat, roundS: 0.62 });
  return out;
}
/** What a place itself made: its bed, broken bits, ray, whale, turtle; shapes that are asked for by themselves are not here. */
const placeScene = (id: ReefView, t = 0): LaidScene => {
  const { scene: s } = reefView(id, t), copies: LaidCopy[] = [], own = shapesIn(s);
  s.copies((obj, m, tint) => { if (!own.has(obj)) for (const p of s.obj[obj]!) if (p.mesh !== undefined) copies.push({ mesh: p.mesh, m: times(m, p.m), tint: tintOf([tint[0] * (p.tint?.[0] ?? 1), tint[1] * (p.tint?.[1] ?? 1), tint[2] * (p.tint?.[2] ?? 1)]) }); });
  // A thing has six materials at most, his bed has more: the rest of it is a mesh of its own.
  const meshes = s.mesh.map(M => meshOf(M, s));
  for (const c of [...copies]) {
    const M = meshes[c.mesh]!, first = matsOf([M]), all = new Set(Array.from(M.m)); if (all.size <= first.length) continue;
    const part = (own: boolean): LaidMesh => { const f: number[] = [], m: number[] = []; for (let i = 0; i < M.triangles; i++) if (first.includes(M.m[i]!) === own) { f.push(M.f[3 * i]!, M.f[3 * i + 1]!, M.f[3 * i + 2]!); m.push(M.m[i]!); } return { ...M, triangles: m.length, f, m }; };
    copies.push({ ...c, mesh: meshes.push(part(false)) - 1 }); meshes[c.mesh] = part(true);
  }
  return { meshes, materials: table(s).map(x => stuffRow(x.s)), copies };
};
const kept = new Map<string, LaidScene>();
/** The last few, for a job at each level asks for the same one. */
export function reefScene(a: ReefAsk): LaidScene {
  const key = JSON.stringify(a); let s = kept.get(key); if (s) return s;
  const { beat = 0, ...ask } = a; s = 'reef' in ask ? placeScene(ask.reef, ask.t) : shapeScene(ask, beat);
  if (kept.size >= KEEP) kept.delete(kept.keys().next().value!);
  kept.set(key, s); return s;
}

/** Of every shape asked for by itself: its middle and half its sides, m, through its whole beat; which stuffs (rows of `stuffs`); its triangles. */
export interface Known { stuffs: readonly (readonly number[])[]; shapes: Readonly<Record<string, readonly [mid: V3, half: V3, stuffs: readonly number[], triangles: number]>> }
const K = known as unknown as Known;
export const shapeKey = (a: ShapeAsk): string => { let x = 0x811c9dc5, b = 5381; for (const c of JSON.stringify('order' in a ? a.order : a)) { const v = c.charCodeAt(0); x = Math.imul(x ^ v, 0x01000193) >>> 0; b = (Math.imul(b, 33) + v) >>> 0; } return `${'order' in a ? a.order.kind : 'fish' in a ? a.fish : 'kelp' in a ? 'kelp' : 'grass'} ${x.toString(36)}${b.toString(36)}`; };
/** All shapes that a place asks for by themselves. */
export const asksOf = (id: ReefView): ShapeAsk[] => [...new Map([...shapesIn(reefView(id).scene).values()].map(q => [shapeKey(q.ask), q.ask])).values()];
/** Measures one through its beat; its materials as rows. */
export function measured(a: ShapeAsk): { mid: V3; half: V3; stuffs: number[][]; triangles: number } {
  const lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9], n = beatsOf(a); let first: LaidScene | undefined;
  for (let i = 0; i < n; i++) { const s = shapeScene(a, i / n); first ??= s; for (const c of s.copies) { const M = s.meshes[c.mesh]!, m = c.m; for (let v = 0; v < 3 * M.corners; v += 3) for (let k = 0; k < 3; k++) { const x = m[4 * k]! * M.p[v]! + m[4 * k + 1]! * M.p[v + 1]! + m[4 * k + 2]! * M.p[v + 2]! + m[4 * k + 3]!; lo[k] = Math.min(lo[k]!, x); hi[k] = Math.max(hi[k]!, x); } } if (n * [...s.copies].reduce((q, c) => q + s.meshes[c.mesh]!.triangles, 0) > HEAVY) break; }
  const s = first!, used = [...s.copies].map(c => s.meshes[c.mesh]!);
  return { mid: lo.map((v, k) => (v + hi[k]!) / 2) as unknown as V3, half: lo.map((v, k) => (hi[k]! - v) / 2) as unknown as V3, stuffs: matsOf(used).map(i => packOld(s.materials[i]!)), triangles: used.reduce((q, M) => q + M.triangles, 0) };
}

/** Seconds and moments of the way of a fish: his own rules for a school, run on from his picture. */
const MOMENTS = 72, runs = new WeakMap<Swum['o'], Swimmer[][]>();
function wayOf(s: Swimmer, g: number): { m: number[][]; secs: number; roundS: number } {
  const { n, L, o, i } = swum.get(s)!, dt = o.dt ?? 0.12; let run = runs.get(o); if (!run) runs.set(o, run = school(n, L, { ...o, frames: MOMENTS }));
  return { secs: MOMENTS * dt, roundS: 0.62 / ((o.speed ?? 1.8) * (0.85 + 0.3 * ((i * 0.618) % 1))), m: run.map(f => { const { p, d } = f[i]!, c = Math.hypot(d[0], d[1]), y = [-d[1] / c, d[0] / c, 0], z = [d[1] * y[2]! - d[2] * y[1]!, d[2] * y[0]! - d[0] * y[2]!, d[0] * y[1]! - d[1] * y[0]!]; return [0, 1, 2].flatMap(k => [d[k]! * g, y[k]! * g, z[k]! * g, p[k]!]); }) };
}
/** Copies of a shape; `beatS`: seconds of its round; `way`: matrices of the one copy at each moment, over `secs`. */
export interface ReefThings { laid: Laid; beatS?: number; way?: { m: readonly (readonly number[])[]; secs: number } }
/** Every shape of a place with its copies: corals, soft ones, grass, kelp; each fish by itself; then what the place itself made. */
export function reefLaid(id: ReefView, t = 0): ReefThings[] {
  const { scene: s } = reefView(id, t), own = shapesIn(s), puts = posed.get(s)?.puts, out: ReefThings[] = [], same = new Map<string, Copy[]>(), heavy = new Map<string, { ask: ReefAsk; copies: Copy[] }>(); let n = 0;
  s.copies((obj, m, tint) => {
    const at = n++, q = own.get(obj); if (!q) return;
    const key = shapeKey(q.ask), k = K.shapes[key], beats = beatsOf(q.ask); if (!k) throw new Error(`The size of '${key}' is not known: tools/reef/shapes.ts`);
    // The coarse forms of a few of his smallest corals have no triangle left.
    if (!k[3]) return;
    if (k[3] * beats > HEAVY && !puts?.has(at)) { const ask = { ...q.ask, ...beats > 1 && { beat: q.beat } }, j = JSON.stringify(ask); (heavy.get(j) ?? heavy.set(j, { ask, copies: [] }).get(j)!).copies.push({ m: [...m], tint: tintOf([...tint] as unknown as V3) }); return; }
    const copy: Copy = { m: [...m], tint: tintOf([...tint] as unknown as V3), ...beats > 1 && { beat: q.beat } }, swims = puts?.get(at), had = same.get(key); if (had && !swims) { had.push(copy); return; }
    const copies = [copy], laid: Laid = { shape: { of: { ask: q.ask, parts: 'all', ...beats > 1 && { beats } }, mid: k[0], half: k[1], mats: k[2].flatMap(i => K.stuffs[i]!) }, copies };
    if (swims) { const w = wayOf(swims.s, swims.g); out.push({ laid, beatS: w.roundS, way: w }); return; }
    same.set(key, copies); out.push({ laid, ...beats > 1 && { beatS: q.roundS } });
  });
  for (const { ask, copies } of heavy.values()) for (const l of shapesOf(ask, reefScene(ask))) out.push({ laid: { shape: l.shape, copies: copies.flatMap(c => l.copies.map((q): Copy => ({ m: times([...c.m], [...q.m]), tint: [c.tint[0] * q.tint[0], c.tint[1] * q.tint[1], c.tint[2] * q.tint[2]] }))) } });
  return [...out, ...shapesOf({ reef: id, ...t && { t } }, placeScene(id, t)).map(laid => ({ laid }))];
}
/** The smoke of his vents: a cloud in cells there, three bodies of mist here, as wide and as thick as it was at three heights (`smoke` of deep.ts). */
export function reefMists(id: ReefView): Mist[] {
  const { scene: s } = reefView(id), out: Mist[] = []; let seed = 60;
  s.copies((obj, m) => { for (const p of s.obj[obj]!) if (p.vol !== undefined) {
    const H = s.vol[p.vol]!.hi[2], w0 = 0.055;
    for (const [z, high] of [[0.14, 0.16], [0.4, 0.2], [0.72, 0.24]] as const) { const w = w0 + 0.13 * z * H; out.push({ is: 'puff', at: [m[3]! + 0.05 * z * H, m[7]! + 0.05 * z * H, m[11]! + z * H], half: [w, w, high * H], loss: 1.5 * (w0 / w) ** 1.3 / w0, lumps: 0.7 * w, seed: seed++, under: 0 }); }
  } });
  return out;
}
/** The lamps a diver holds beside the eye in some of his pictures: right, up and ahead of it, m, and strength, 1 where it throws as much on a card at one metre as the Sun does. They shine to all sides here. */
export function reefLamps(id: ReefView): Lamp[] {
  const { view: v } = reefView(id), l = (v.lamp ?? []) as number[], [eye, look] = [v.eye, v.look] as [number[], number[]], d = look.map((x, k) => x - eye[k]!), n = Math.hypot(...d), f = d.map(x => x / n), h = Math.hypot(f[0]!, f[1]!), r = [f[1]! / h, -f[0]! / h, 0], u = [r[1]! * f[2]! - r[2]! * f[1]!, r[2]! * f[0]! - r[0]! * f[2]!, r[0]! * f[1]! - r[1]! * f[0]!];
  return Array.from({ length: l.length / 4 }, (_, q): Lamp => ({ p: eye.map((x, k) => x + r[k]! * l[4 * q]! + u[k]! * l[4 * q + 1]! + f[k]! * l[4 * q + 2]!) as unknown as V3, r: 0.06, i: [0, 0, 0].map(() => 19.6 * l[4 * q + 3]!) as unknown as V3 }));
}
