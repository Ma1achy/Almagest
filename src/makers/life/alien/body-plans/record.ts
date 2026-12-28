import { broken, failed, succeeded, type Result } from '../../../../core/result';
// source: cloud/studio-life d31d98f8d studio-life/record.ts
import things from './things.json';
import { cos, draw, hash, sin, PI } from './num.ts';
type Radians = number;
type Metres = number;
type Seconds = number;
type Kelvin = number;
type Nanometres = number;
type MetresPerS = number;
export type Vector3 = [number, number, number];
export type Num = number | { v: number; by?: number; wave?: [number, Seconds, number, number]; sharp?: number };
export type Curve = Num | number[];
export type LawRec = number | [number, number][] | { brown: [number, number] } | { mist: [number, number] } | { dip: [number, number, number] } | { sum: LawRec[] };
export interface StuffRec { skin: 'dull' | 'clear' | 'metal' | 'cloud' | 'film'; why?: string; [k: string]: unknown }
export interface Path { L: Num; bend?: Curve; up?: Num; side?: Curve; crook?: Num; turns?: Num; loop?: Curve; n?: number }
export type How = 'one' | 'ring' | 'disc' | 'hex' | 'patch' | 'ball' | 'along' | 'tip' | 'skin' | 'row';
export interface Attachment { how: How; n?: Num; r?: Num; tilt?: Radians | Num; turn?: Num; twist?: number; from?: Num; to?: Num; stray?: number; size?: [number, number]; lift?: Metres | Num; gaps?: number; squash?: number; bare?: [number, number, number, number] }
export interface PartRec {
  name: string; make: 'tube' | 'sheet' | 'turn' | 'drop' | 'flesh' | 'limb' | 'string' | 'foam' | 'none'; stuff?: string; at?: Attachment; path?: Path;
  w?: Curve;
  tube?: { flat?: number; sides?: number; rings?: number; ring?: Num; point?: number; round?: number; hollow?: number };
  sheet?: { cup?: Curve; ruffle?: Num; waves?: number; lobes?: number; lobe?: number; ribs?: number; rib?: number; thick?: Metres; torn?: number; net?: number; n?: number };
  turn?: { line: [Num, Num][]; wall?: number; ribs?: number; rib?: Num; ripple?: number; twist?: Num; arc?: number; bump?: number; bumps?: number; n?: number; squash?: Num };
  drop?: { r: Num; long?: Num; bump?: number };
  flesh?: { lines: { from: Vector3; to: Vector3; w: [number, number]; bow?: number; deep?: number; mirror?: boolean; ring?: number }[]; blend?: number; cell?: number; fold?: [number, number]; wart?: [number, number]; plate?: [number, number]; breath?: Num; lean?: Num };
  limb?: { reach: number; knee: number; joints?: number; stride: number; time: number; duty: number; lift: number; order: number; foot?: number };
  foam?: { cell: number; r: Vector3; shape: 'heap' | 'ball'; stray?: number; edge: number; walls?: string; left?: number };
  string?: { to: string; sag: Num; beads?: number; bead?: number };
  tone?: { along?: [number, Vector3][]; across?: [number, Vector3][]; spots?: { size: number; share: number; to: Vector3 }; bands?: { n: number; share: number; to: Vector3 } };
  T?: [Kelvin, Kelvin]; film?: [Nanometres, Nanometres]; kids?: PartRec[]; fine?: boolean;
}
export interface Thing {
  v: 1; id: string; name: string; web: string; base: string; option: 'imaginedLife';
  seed: number; size: Metres | Num; stuffs: Record<string, StuffRec>; parts: PartRec[]; go?: MetresPerS | Num; warm?: Kelvin; view?: { az?: number; el?: number; fit?: number };
}
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null;
const isThing = (v: unknown): v is Thing => isObj(v) && 'id' in v && 'parts' in v && 'stuffs' in v;
const THINGS: Readonly<Record<string, unknown>> = things;
export const read = (id: string): Thing => { const t = THINGS[id]; if (!isThing(t)) broken('No thing ' + id); return t; };
export const all = (): Thing[] => Object.keys(things).map(read);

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
const isPartList = (v: unknown[]): v is PartRec[] => v.length > 0 && isObj(v[0]) && !Array.isArray(v[0]) && 'name' in v[0];
export function blend<T>(a: T, b: T, k: number): T {
  if (typeof a === 'number' && typeof b === 'number') return (Number.isInteger(a) && Number.isInteger(b) && Math.abs(a) > 2 ? Math.round(a + (b - a) * k) : a + (b - a) * k) as T;
  if (Array.isArray(a) && Array.isArray(b)) { if (isPartList(a) && isPartList(b)) { return [...a.map(p => { const q = b.find(x => x.name === p.name); return q ? blend(p, q, k) : p; }), ...(k > 0.5 ? b.filter(q => !a.some(p => p.name === q.name)) : [])] as T; } if (a.length === b.length) return a.map((x, i) => blend(x, b[i], k)) as T; return k < 0.5 ? a : b; }
  if (a && b && typeof a === 'object' && typeof b === 'object') { const o: Record<string, unknown> = {}; for (const q of new Set([...Object.keys(a), ...Object.keys(b)])) { const x = (a as Record<string, unknown>)[q], y = (b as Record<string, unknown>)[q]; o[q] = x === undefined ? y : y === undefined ? x : blend(x, y, k); } return o as T; }
  return k < 0.5 ? a : b;
}
type Obj = Record<string, unknown>;
const FREE: Record<string, number> = { n: 0.9, ribs: 0.8, rib: 0.9, rings: 0.8, ring: 0.8, cup: 0.7, ruffle: 1, lobes: 0.9, lobe: 0.9, bend: 0.55, side: 0.55, crook: 0.9, twist: 0.5, bump: 0.7, knee: 0.4 }, WHOLE = new Set(['n', 'ribs', 'rings', 'lobes']);
const scaled = (v: unknown, k: number): unknown => typeof v === 'number' ? v * k : Array.isArray(v) ? v.map(x => scaled(x, k)) : v && typeof v === 'object' ? { ...(v as Obj), v: (v as { v: number }).v * k } : v;
const scaledNum = (v: Num, k: number): Num => typeof v === 'number' ? v * k : { ...v, v: v.v * k };
export function kin(th: Thing, seed: number, step: number): Thing {
  const t = structuredClone(th), lot = (key: string, k = 0) => 2 * draw(hash(th.id + key) ^ Math.imul(seed + 1, 2654435761), k) - 1, f = (key: string, how: number) => 1 + step * how * lot(key) * (lot(key) > 0 ? 1.15 : 0.62);
  const go = (p: PartRec, key: string, inner: boolean): void => {
    const k = key + '/' + p.name, at = p.at;
    if (at && at.n !== undefined && (typeof at.n === 'number' ? at.n : at.n.v) >= 3 && at.how !== 'one' && at.how !== 'row') {
      const v = scaledNum(at.n, f(k + 'n', FREE.n!));
      at.n = typeof v === 'number' ? Math.max(3, Math.round(v)) : v;
    }
    if (p.w) p.w = scaled(p.w, f(k + 'w', 0.5)) as Curve;
    if (p.path) {
      const q = p.path;
      for (const c of ['bend', 'side', 'crook'] as const) if (q[c] !== undefined && p.make !== 'limb') Reflect.set(q, c, scaled(q[c], f(k + c, FREE[c]! * (inner || !p.kids ? 1 : 0.25))));
      if (inner && !p.kids?.length && p.make !== 'limb') q.L = scaledNum(q.L, f(k + 'L', 0.55));
    }
    for (const g of ['tube', 'sheet', 'turn', 'limb'] as const) {
      const o = p[g];
      if (o) for (const c of Object.keys(FREE)) {
        const cur = Reflect.get(o, c);
        if (c !== 'n' && cur !== undefined) {
          const v = scaled(cur, f(k + g + c, FREE[c]!));
          Reflect.set(o, c, WHOLE.has(c) && typeof v === 'number' ? Math.max(2, Math.round(v)) : v);
        }
      }
    }
    if (p.turn) { const L = p.turn.line, n = L.length - 1, o = inner ? k : ''; p.turn.line = L.map(([r, z], i) => { const u = i / n, m = 1 + step * 0.32 * (lot(o + 'a') + lot(o + 'b') * cos(PI * u) + lot(o + 'c') * cos(2 * PI * u)) * (inner ? 1 : 0.9); return [scaled(r, Math.max(0.45, m)) as Num, z]; }); }
    if (p.flesh) p.flesh.lines = p.flesh.lines.map((l, i) => { const m = f(k + 'fl' + i, 0.42); return { ...l, w: [l.w[0] * m, l.w[1] * m * (1 + 0.2 * step * lot(k + 'fw' + i))] as [number, number] }; }); if (p.drop) p.drop.r = scaled(p.drop.r, f(k + 'dr', 0.3)) as Num; for (const q of p.kids ?? []) go(q, k, true); };
  for (const p of t.parts) go(p, th.id, false); for (const [n, s] of Object.entries(t.stuffs)) for (const c of ['refl', 'refl2', 'tran']) if (Array.isArray(s[c])) { const a = 1 + 0.5 * step * lot(n + 'light'), w = 0.7 * step * lot(n + 'warm'); s[c] = (s[c] as [number, number][]).map(([um, v]) => [um, Math.min(0.88, Math.max(0.01, v * a * (1 + w * (um - 0.55) / 0.09 * (um < 0.7 ? 1 : 0))))]); } t.id = `${th.id}.${seed}`; return t;
}
export function cross(a: Thing, b: Thing, k: number): Thing {
  const t = structuredClone(a), flat = (L: PartRec[]): PartRec[] => L.flatMap(p => [p, ...flat(p.kids ?? [])]), B = flat(b.parts), mid = (x: unknown, y: unknown): unknown => x === undefined || y === undefined ? x : blend(x, y, k), mean = (c: Curve | undefined): number => c === undefined ? 0 : Array.isArray(c) ? Math.max(...c.map(Math.abs)) : typeof c === 'number' ? Math.abs(c) : Math.abs(c.v);
  const go = (p: PartRec): void => { const q = B.find(x => x.name === p.name && x.make === p.make) ?? B.find(x => x.make === p.make); if (q) { const m = (x: unknown, y: unknown) => { if (isObj(x) && isObj(y)) for (const c of Object.keys(FREE)) if (x[c] !== undefined && y[c] !== undefined) { const v = mid(x[c], y[c]); x[c] = WHOLE.has(c) && typeof v === 'number' ? Math.round(v) : v; } }; for (const g of ['tube', 'sheet', 'turn'] as const) m(p[g], q[g]); m(p.path, q.path); if (p.at && q.at && p.at.how === q.at.how && p.at.how !== 'one') m(p.at, q.at);
      if (Array.isArray(p.w) && Array.isArray(q.w)) { const s = mean(p.w) / Math.max(1e-9, mean(q.w)), n = p.w.length - 1; p.w = p.w.map((v, i) => v * (1 - k) + k * s * curve(q.w, i / n, { seed: 0, t: 0, stray: 0 }, '')); }
      if (p.turn && q.turn) { const R = (L: [Num, Num][]) => Math.max(...L.map(l => mean(l[0]))), s = R(p.turn.line) / R(q.turn.line), n = p.turn.line.length - 1, qr = q.turn.line.map(l => mean(l[0])); p.turn.line = p.turn.line.map(([r, z], i) => [typeof r === 'number' && r > 0.02 * R(p.turn!.line) ? r * (1 - 0.7 * k) + 0.7 * k * s * curve(qr, i / n, { seed: 0, t: 0, stray: 0 }, '') : r, z]); }
      const sa = p.stuff ? t.stuffs[p.stuff] : undefined, sb = q.stuff ? b.stuffs[q.stuff] : undefined; if (p.stuff && sa && sb && sa.skin === sb.skin) t.stuffs[p.stuff] = { ...sa, ...Object.fromEntries(['refl', 'refl2', 'tran'].filter(c => sa[c] !== undefined && sb[c] !== undefined).map(c => [c, blend(sa[c], sb[c], k)])) }; } for (const x of p.kids ?? []) go(x); }; for (const p of t.parts) go(p); t.id = `${a.id}~${b.id}`; return t;
}
export function lend(to: Thing, from: Thing, part: string, inPlaceOf: string, scale = 1): Result<Thing, { kind: 'part'; design: string; part: string }> {
  const find = (L: PartRec[]): PartRec | undefined => { for (const p of L) { if (p.name === part) return p; const q = find(p.kids ?? []); if (q) return q; } return undefined; }, got = find(from.parts); if (!got) return failed({ kind: 'part', design: from.id, part }); const r = structuredClone(to), pre = from.id + '.', used = new Set<string>();
  const re = (p: PartRec): PartRec => { if (p.stuff) { used.add(p.stuff); p.stuff = pre + p.stuff; } p.kids = p.kids?.map(re); return p; }, piece = re(structuredClone(got)); let done = false;
  const swap = (L: PartRec[]): PartRec[] => L.map(p => { if (p.name !== inPlaceOf) return { ...p, ...(p.kids ? { kids: swap(p.kids) } : {}) }; done = true; const at = p.at ?? { how: 'one' as How }, s = at.size ?? [1, 1]; return { ...piece, at: { ...at, size: [s[0] * scale, s[1] * scale] } }; }); r.parts = swap(r.parts); if (!done) return failed({ kind: 'part', design: to.id, part: inPlaceOf });
  for (const s of used) r.stuffs[pre + s] = from.stuffs[s]!; r.id = `${to.id}+${from.id}.${part}`; return succeeded(r);
}
export { cos, sin, draw, hash, PI, TAU };
