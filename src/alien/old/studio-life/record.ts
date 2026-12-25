// The old maker's own text (cloud/studio-life d31d98f8d, photoreal/tools/objects/studio-life/record.ts): its records stand together in things.json. Do not edit; ask it from outside.
// The record of a living thing as plain JSON: a tree of parts, the substances they are made of, and how each number varies with the seed and moves with the clock. No kind of creature is named in the makers.
import things from './things.json';
import { cos, draw, hash, sin, PI } from './num.ts';
export type V3 = [number, number, number];
/** A number of a record. Plain; or v with `by`, the share it may vary from seed to seed; and `wave`: [swing added, seconds of one turn, turns later for each next one of its kind, turns later from root to tip]. `sharp` 1 is a sine, more makes it dwell at rest and beat quickly. */
export type Num = number | { v: number; by?: number; wave?: [number, number, number, number]; sharp?: number };
/** A curve along a length: values at even steps from root to tip, joined smoothly. */
export type Curve = Num | number[];
/** Light sent back, let through or lost, by wavelength in micrometres. */
export type LawRec = number | [number, number][] | { brown: [number, number] } | { mist: [number, number] } | { dip: [number, number, number] } | { sum: LawRec[] };
export interface StuffRec { skin: 'dull' | 'clear' | 'metal' | 'cloud' | 'film'; /** What makes the colour, in words. */ why?: string; [k: string]: unknown }
/** The line a part grows along, from its place, in m at size 1 of the thing. */
export interface Path { L: Num; /** Whole bend toward the front of its place, rad; `up` toward the sky (+) or the ground (-). */ bend?: Curve; up?: Num; /** Bend to the side. */ side?: Curve; /** Wander. */ crook?: Num; /** Turns and radius of a winding, share of L. */ turns?: Num; loop?: Curve; /** Points of the line. */ n?: number }
export type How = 'one' | 'ring' | 'disc' | 'hex' | 'patch' | 'ball' | 'along' | 'tip' | 'skin' | 'row';
/** Where copies of a part stand on its parent. */
export interface At { how: How; n?: Num; /** Radius of a ring, disc, patch or ball; step of a hex or row. */ r?: Num; /** Angle away from the parent's own direction, rad. */ tilt?: Num; /** Turn of the first one, and extra turn from each to the next, in turns. */ turn?: Num; twist?: number; from?: Num; to?: Num; /** Scatter of place, angle and size. */ stray?: number; /** Size of the first and last. */ size?: [number, number]; /** Up or down the parent's direction, m. */ lift?: Num; /** Share left out, by lot. */ gaps?: number; squash?: number; /** On a ball: a bare round patch, its direction and the cosine of its half width. */ bare?: [number, number, number, number] }
export interface PartRec {
  name: string; make: 'tube' | 'sheet' | 'turn' | 'drop' | 'flesh' | 'limb' | 'string' | 'foam' | 'none'; stuff?: string; at?: At; path?: Path;
  /** Half width along the length, m. */ w?: Curve;
  tube?: { flat?: number; sides?: number; rings?: number; ring?: Num; point?: number; round?: number; hollow?: number };
  sheet?: { /** Roll across, rad at the edge (+ cups forward). */ cup?: Curve; ruffle?: Num; waves?: number; /** Teeth or lobes of the edge. */ lobes?: number; lobe?: number; ribs?: number; rib?: number; /** Thickness, m: 0 is a skin with no inside. */ thick?: number; /** Holes, share. */ torn?: number; /** Threads along the lines of the sheet, of this half width in m, in place of a skin. */ net?: number; n?: number };
  /** Outline as [radius, height] points, turned round the axis. Closed if `wall` is 0; else a skin that thick. */
  turn?: { line: [Num, Num][]; wall?: number; ribs?: number; rib?: Num; ripple?: number; twist?: Num; /** Share of the full round. */ arc?: number; bump?: number; bumps?: number; n?: number; squash?: Num };
  drop?: { r: Num; long?: Num; bump?: number };
  /** Bodies of lines that melt together; relief: folds along the pull, plates, warts. */
  flesh?: { lines: { from: V3; to: V3; w: [number, number]; bow?: number; deep?: number; mirror?: boolean; ring?: number }[]; blend?: number; cell?: number; fold?: [number, number]; wart?: [number, number]; plate?: [number, number]; breath?: Num; lean?: Num };
  /** A leg from its place to a foot that is planted while it bears weight. */
  limb?: { reach: number; knee: number; joints?: number; stride: number; time: number; duty: number; lift: number; order: number; foot?: number };
  /** Rooms of a foam: walls that meet by threes at 120 degrees, edges by fours (cells of fourteen faces, bent by lot). `shape` heap stands on the ground, ball floats. Edges take `stuff`, walls take `film`. */
  foam?: { cell: number; r: V3; shape: 'heap' | 'ball'; stray?: number; edge: number; walls?: string; /** Share of walls that are left. */ left?: number };
  string?: { to: string; sag: Num; beads?: number; bead?: number };
  tone?: { along?: [number, V3][]; across?: [number, V3][]; spots?: { size: number; share: number; to: V3 }; bands?: { n: number; share: number; to: V3 } };
  /** Kelvin and film thickness in nm, root and tip. */ T?: [number, number]; film?: [number, number]; kids?: PartRec[]; /** Leave out when far away. */ fine?: boolean;
}
export interface Thing {
  v: 1; id: string; /** Its words (cause, energy, life, honesty) are in life.json under the same id. */ name: string; web: string; base: string; option: 'imaginedLife';
  seed: number; /** Metres of one unit of its parts. */ size: Num; stuffs: Record<string, StuffRec>; parts: PartRec[]; /** Metres a second it travels. */ go?: Num; /** Kelvin of its skin, where parts do not say their own; without it, that of the air. */ warm?: number; view?: { az?: number; el?: number; fit?: number };
}
export const read = (id: string): Thing => (things as unknown as Record<string, Thing>)[id]!;
export const all = (): Thing[] => Object.keys(things).map(read);

/** Everything a number needs to become a value: which member it is, when, and how far from the pattern it may stray. */
export interface Ask { seed: number; t: number; stray: number; i?: number; u?: number }
const TAU = 2 * PI;
export function num(x: Num | undefined, a: Ask, key: string, or = 0): number {
  if (x === undefined) return or; if (typeof x === 'number') return x; let v = x.v; if (x.by) v *= 1 + x.by * a.stray * (2 * draw(a.seed ^ hash(key), 1) - 1);
  if (x.wave) { const [amp, sec, li, lu] = x.wave, s = sin(TAU * (a.t / sec - li * (a.i ?? 0) - lu * (a.u ?? 0) + draw(a.seed, 77))), k = x.sharp ?? 1; let q = s; if (k > 1) { const p = (1 + s) / 2; q = 1; for (let n = 0; n < k; n++) q *= p; } v += amp * q; } return v;
}
export function curve(c: Curve | undefined, u: number, a: Ask, key: string, or = 0): number {
  if (c === undefined) return or; if (!Array.isArray(c)) return num(c, { ...a, u }, key, or); const n = c.length - 1; if (n < 1) return c[0] ?? or;
  const x = Math.min(0.999999, Math.max(0, u)) * n, i = Math.floor(x), f = x - i, p = c[i]!, q = c[i + 1]!, m0 = i > 0 ? (q - c[i - 1]!) / 2 : q - p, m1 = i + 2 <= n ? (c[i + 2]! - p) / 2 : q - p, f2 = f * f, f3 = f2 * f; return p * (2 * f3 - 3 * f2 + 1) + m0 * (f3 - 2 * f2 + f) + q * (3 * f2 - 2 * f3) + m1 * (f3 - f2);
}
/** Mixes two records of like build: numbers slide, words are taken from the nearer one, parts only one has keep to it. */
export function blend<T>(a: T, b: T, k: number): T {
  if (typeof a === 'number' && typeof b === 'number') return (Number.isInteger(a) && Number.isInteger(b) && Math.abs(a) > 2 ? Math.round(a + (b - a) * k) : a + (b - a) * k) as T;
  if (Array.isArray(a) && Array.isArray(b)) { if (a.length && typeof a[0] === 'object' && !Array.isArray(a[0]) && 'name' in a[0]) { const A = a as unknown as PartRec[], B = b as unknown as PartRec[]; return [...A.map(p => { const q = B.find(x => x.name === p.name); return q ? blend(p, q, k) : p; }), ...(k > 0.5 ? B.filter(q => !A.some(p => p.name === q.name)) : [])] as T; } if (a.length === b.length) return a.map((x, i) => blend(x, b[i], k)) as T; return k < 0.5 ? a : b; }
  if (a && b && typeof a === 'object' && typeof b === 'object') { const o: Record<string, unknown> = {}; for (const q of new Set([...Object.keys(a), ...Object.keys(b)])) { const x = (a as Record<string, unknown>)[q], y = (b as Record<string, unknown>)[q]; o[q] = x === undefined ? y : y === undefined ? x : blend(x, y, k); } return o as T; }
  return k < 0.5 ? a : b;
}
type Obj = Record<string, unknown>;
/** Numbers that may move without a part coming off its joint: counts, girths, bends, frills, ribs, colours. Places and the lines of a skeleton are not among them. */
const FREE: Record<string, number> = { n: 0.9, ribs: 0.8, rib: 0.9, rings: 0.8, ring: 0.8, cup: 0.7, ruffle: 1, lobes: 0.9, lobe: 0.9, bend: 0.55, side: 0.55, crook: 0.9, twist: 0.5, bump: 0.7, knee: 0.4 }, WHOLE = new Set(['n', 'ribs', 'rings', 'lobes']);
const scaled = (v: unknown, k: number): unknown => typeof v === 'number' ? v * k : Array.isArray(v) ? v.map(x => scaled(x, k)) : v && typeof v === 'object' ? { ...(v as Obj), v: (v as { v: number }).v * k } : v;
/** Another kind of the same line: `step` .15 a race, .5 another species, 1 another family. Every free number slides by its own lot; the outline of turned parts swells and narrows smoothly; substances shift as a whole. */
export function kin(th: Thing, seed: number, step: number): Thing {
  const t = structuredClone(th), lot = (key: string, k = 0) => 2 * draw(hash(th.id + key) ^ Math.imul(seed + 1, 2654435761), k) - 1, f = (key: string, how: number) => 1 + step * how * lot(key) * (lot(key) > 0 ? 1.15 : 0.62);
  const go = (p: PartRec, key: string, inner: boolean): void => { const k = key + '/' + p.name, at = p.at as unknown as Obj | undefined; if (at && at.n !== undefined && (typeof at.n === 'number' ? at.n : (at.n as { v: number }).v) >= 3 && at.how !== 'one' && at.how !== 'row') { const v = scaled(at.n, f(k + 'n', FREE.n!)); at.n = typeof v === 'number' ? Math.max(3, Math.round(v)) : v; }
    if (p.w) p.w = scaled(p.w, f(k + 'w', 0.5)) as Curve; if (p.path) { const q = p.path as unknown as Obj; for (const c of ['bend', 'side', 'crook']) if (q[c] !== undefined && p.make !== 'limb') q[c] = scaled(q[c], f(k + c, FREE[c]! * (inner || !p.kids ? 1 : 0.25))); if (inner && !p.kids?.length && p.make !== 'limb') q.L = scaled(q.L, f(k + 'L', 0.55)); }
    for (const g of ['tube', 'sheet', 'turn', 'limb'] as const) { const o = p[g] as unknown as Obj | undefined; if (o) for (const c of Object.keys(FREE)) if (c !== 'n' && o[c] !== undefined) { const v = scaled(o[c], f(k + g + c, FREE[c]!)); o[c] = WHOLE.has(c) && typeof v === 'number' ? Math.max(2, Math.round(v)) : v; } }
    if (p.turn) { const L = p.turn.line, n = L.length - 1, o = inner ? k : ''; p.turn.line = L.map(([r, z], i) => { const u = i / n, m = 1 + step * 0.32 * (lot(o + 'a') + lot(o + 'b') * cos(PI * u) + lot(o + 'c') * cos(2 * PI * u)) * (inner ? 1 : 0.9); return [scaled(r, Math.max(0.45, m)) as Num, z]; }); }
    if (p.flesh) p.flesh.lines = p.flesh.lines.map((l, i) => { const m = f(k + 'fl' + i, 0.42); return { ...l, w: [l.w[0] * m, l.w[1] * m * (1 + 0.2 * step * lot(k + 'fw' + i))] as [number, number] }; }); if (p.drop) p.drop.r = scaled(p.drop.r, f(k + 'dr', 0.3)) as Num; for (const q of p.kids ?? []) go(q, k, true); };
  for (const p of t.parts) go(p, th.id, false); for (const [n, s] of Object.entries(t.stuffs)) for (const c of ['refl', 'refl2', 'tran']) if (Array.isArray(s[c])) { const a = 1 + 0.5 * step * lot(n + 'light'), w = 0.7 * step * lot(n + 'warm'); s[c] = (s[c] as [number, number][]).map(([um, v]) => [um, Math.min(0.88, Math.max(0.01, v * a * (1 + w * (um - 0.55) / 0.09 * (um < 0.7 ? 1 : 0))))]); } t.id = `${th.id}.${seed}`; return t;
}
/** Child of two: the frame of `a`, with the free numbers and the colours of the part of `b` that is most like each of its own. Places stay those of `a`, so nothing comes apart. To give it a limb or an organ of `b` use `lend`. */
export function cross(a: Thing, b: Thing, k: number): Thing {
  const t = structuredClone(a), flat = (L: PartRec[]): PartRec[] => L.flatMap(p => [p, ...flat(p.kids ?? [])]), B = flat(b.parts), mid = (x: unknown, y: unknown): unknown => x === undefined || y === undefined ? x : blend(x, y, k), mean = (c: Curve | undefined): number => c === undefined ? 0 : Array.isArray(c) ? Math.max(...c.map(Math.abs)) : typeof c === 'number' ? Math.abs(c) : Math.abs(c.v);
  const go = (p: PartRec): void => { const q = B.find(x => x.name === p.name && x.make === p.make) ?? B.find(x => x.make === p.make); if (q) { const m = (x: Obj | undefined, y: Obj | undefined) => { if (x && y) for (const c of Object.keys(FREE)) if (x[c] !== undefined && y[c] !== undefined) { const v = mid(x[c], y[c]); x[c] = WHOLE.has(c) && typeof v === 'number' ? Math.round(v) : v; } }; for (const g of ['tube', 'sheet', 'turn'] as const) m(p[g] as unknown as Obj, q[g] as unknown as Obj); m(p.path as unknown as Obj, q.path as unknown as Obj); if (p.at && q.at && p.at.how === q.at.how && p.at.how !== 'one') m(p.at as unknown as Obj, q.at as unknown as Obj);
      if (Array.isArray(p.w) && Array.isArray(q.w)) { const s = mean(p.w) / Math.max(1e-9, mean(q.w)), n = p.w.length - 1; p.w = p.w.map((v, i) => v * (1 - k) + k * s * curve(q.w, i / n, { seed: 0, t: 0, stray: 0 }, '')); }
      if (p.turn && q.turn) { const R = (L: [Num, Num][]) => Math.max(...L.map(l => mean(l[0]))), s = R(p.turn.line) / R(q.turn.line), n = p.turn.line.length - 1, qr = q.turn.line.map(l => mean(l[0])); p.turn.line = p.turn.line.map(([r, z], i) => [typeof r === 'number' && r > 0.02 * R(p.turn!.line) ? r * (1 - 0.7 * k) + 0.7 * k * s * curve(qr, i / n, { seed: 0, t: 0, stray: 0 }, '') : r, z]); }
      const sa = p.stuff ? t.stuffs[p.stuff] : undefined, sb = q.stuff ? b.stuffs[q.stuff] : undefined; if (p.stuff && sa && sb && sa.skin === sb.skin) t.stuffs[p.stuff] = { ...sa, ...Object.fromEntries(['refl', 'refl2', 'tran'].filter(c => sa[c] !== undefined && sb[c] !== undefined).map(c => [c, blend(sa[c], sb[c], k)])) }; } for (const x of p.kids ?? []) go(x); }; for (const p of t.parts) go(p); t.id = `${a.id}~${b.id}`; return t;
}
/** Puts a part of one thing, by name, in the place of a part of another; substances come along under the lender's name. */
export function lend(to: Thing, from: Thing, part: string, inPlaceOf: string, scale = 1): Thing {
  const find = (L: PartRec[]): PartRec | undefined => { for (const p of L) { if (p.name === part) return p; const q = find(p.kids ?? []); if (q) return q; } return undefined; }, got = find(from.parts); if (!got) throw new Error(`${from.id} has no part ${part}`); const r = structuredClone(to), pre = from.id + '.', used = new Set<string>();
  const re = (p: PartRec): PartRec => { if (p.stuff) { used.add(p.stuff); p.stuff = pre + p.stuff; } p.kids = p.kids?.map(re); return p; }, piece = re(structuredClone(got)); let done = false;
  const swap = (L: PartRec[]): PartRec[] => L.map(p => { if (p.name !== inPlaceOf) return { ...p, ...(p.kids ? { kids: swap(p.kids) } : {}) }; done = true; const at = p.at ?? { how: 'one' as How }, s = at.size ?? [1, 1]; return { ...piece, at: { ...at, size: [s[0] * scale, s[1] * scale] } }; }); r.parts = swap(r.parts); if (!done) throw new Error(`${to.id} has no part ${inPlaceOf}`);
  for (const s of used) r.stuffs[pre + s] = from.stuffs[s]!; r.id = `${to.id}+${from.id}.${part}`; return r;
}
export { cos, sin, draw, hash, PI, TAU };
