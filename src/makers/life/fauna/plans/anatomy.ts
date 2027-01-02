import { broken } from '../../../../core/result';
import { skinOf } from '../flesh/core';
import { hideOf } from '../../creatures/hide/core';
import { TAU, hash4, type Vector3, add, clamp, cross, dot, held, len, mad, mix, rot, scale, sub, unit } from './kit';

type Metres = number;
type Degrees = number;
type UnitShare = number;
type KilogramsPerM3 = number;
type CubicMetres = number;
export type Piece = [L: Metres, pitchDeg: Degrees, yawDeg?: Degrees];
export type Task = 'trunk' | 'bear' | 'head' | 'neck' | 'reach' | 'steer' | 'sail' | 'hold' | 'feel' | 'filter' | 'none';
export interface Axis {
  id: string;
  does: Task;
  on?: string;
  at?: number;
  out?: [number, number];
  root?: Vector3;
  pieces: Piece[];
  soft?: number;
  w: Metres[];
  d?: Metres[];
  n?: number;
  k?: Metres;
  join?: Metres;
  pair?: boolean;
  ring?: number;
  ringAt?: Degrees;
  row?: { n: number; to: number; L?: number[]; w?: number[]; pitch?: Degrees[]; yaw?: Degrees[]; out?: number[]; wild?: number };
  socket?: [number, number];
  rings?: { n: number; deep: number; from?: number; to?: number; sharp?: number };
  touch?: number;
  sole?: Metres;
  carve?: boolean;
  hidden?: boolean;
  thread?: boolean;
  apart?: boolean;
  hide?: string;
  loose?: Degrees;
}
export interface Flesh {
  from: [string, number, number, number];
  to: [string, number, number, number];
  w: Metres;
  d?: Metres;
  belly?: UnitShare;
  full?: number;
  k?: Metres;
  hide?: string;
  pair?: boolean;
}
export interface Sheet {
  id: string;
  over?: string[];
  row?: string;
  from?: number;
  to?: number;
  sag?: number;
  hollow?: number;
  on?: string;
  h?: Metres[];
  lean?: Degrees;
  pleats?: number;
  pleat?: number;
  sweep?: number;
  rag?: number;
  curl?: number;
  wave?: number;
  pair?: boolean;
  square?: Vector3;
  thick: Metres;
  hide: string;
  close?: boolean;
}
export interface Eye {
  on: string;
  at: number;
  round: Degrees;
  r: Metres;
  out?: number;
  open?: number;
  wide?: number;
  tilt?: Degrees;
  lid?: number;
  brow?: number;
  iris: Vector3;
  iris2: Vector3;
  pupil: number;
  pair?: boolean;
  ahead?: Degrees;
  up?: Degrees;
}
export interface Plan {
  name: string;
  axes: Axis[];
  flesh: Flesh[];
  sheets?: Sheet[];
  eyes?: Eye[];
  density: KilogramsPerM3;
  cell: Metres;
  fine?: { on: string; at: number; r: Metres; k: number }[];
}

export interface Station { p: Vector3; s: Vector3; u: Vector3; t: Vector3; w: number; d: number; square?: number; b: [number, number]; bw: number }
export interface Limb { a: Axis; key: string; side: 1 | -1; i: number; spin: number; st: Station[]; joints: Vector3[]; bone0: number; parent?: Limb; at: number; limb: number; strand: number }
export interface Bone { a: Vector3; b: Vector3; up: Vector3; parent: number; limb: Limb }
export const list = (l: number[], t: number): number => { const x = clamp(t, 0, 1) * (l.length - 1), i = Math.min(l.length - 2, Math.floor(x)); if (l.length < 2) return l[0]!; const f = x - i, q = (k: number) => l[clamp(k, 0, l.length - 1)]!, a = q(i), b = q(i + 1), m0 = (b - q(i - 1)) / 2, m1 = (q(i + 2) - a) / 2, f2 = f * f, f3 = f2 * f; return Math.max(Math.min(a, b) * 0.6, (2 * f3 - 3 * f2 + 1) * a + (f3 - 2 * f2 + f) * m0 + (3 * f2 - 2 * f3) * b + (f3 - f2) * m1); };
const line = (l: number[], t: number): number => { const x = clamp(t, 0, 1) * (l.length - 1), i = Math.min(Math.max(0, l.length - 2), Math.floor(x)); return l.length < 2 ? l[0]! : mix(l[i]!, l[i + 1]!, x - i); };
const aim = (pitch: number, yaw: number): Vector3 => { const a = pitch * Math.PI / 180, b = yaw * Math.PI / 180; return [Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a)]; };
const Z: Vector3 = [0, 0, 1];
export function where(l: Limb, t: number): Station { const x = clamp(t, 0, 1) * (l.st.length - 1), i = Math.min(l.st.length - 2, Math.floor(x)), f = x - i, a = l.st[i]!, b = l.st[i + 1]!, m = (p: Vector3, q: Vector3): Vector3 => [mix(p[0], q[0], f), mix(p[1], q[1], f), mix(p[2], q[2], f)]; return { p: m(a.p, b.p), s: unit(m(a.s, b.s)), u: unit(m(a.u, b.u)), t: unit(m(a.t, b.t)), w: mix(a.w, b.w, f), d: mix(a.d, b.d, f), b: f < 0.5 ? a.b : b.b, bw: f < 0.5 ? a.bw : b.bw }; }
export const beside = (l: Limb, t: number, side: number, up: number, mirror: 1 | -1 = 1): Vector3 => { const q = where(l, t); return mad(mad(q.p, q.s, side * mirror * q.w), q.u, up * q.d); };
export interface Pose { (key: string, joints: Vector3[], limb: Limb): Vector3[] | undefined }
export function limbs(P: Plan, pose?: Pose, rest?: Limb[]): Limb[] {
  const was = new Map((rest ?? []).map(l => [l.key, l] as const));
  const out: Limb[] = [], by = new Map<string, Limb[]>(); let bones = 0, nl = 1;
  for (const a of P.axes) { const mine: Limb[] = [], parents: (Limb | undefined)[] = a.on ? by.get(a.on) ?? (() => { broken(`${a.id} grows on ${a.on}, which is not there`); })() : [undefined], n = a.row?.n ?? 1, rings = a.ring ?? 1;
    for (const par of parents) for (let i = 0; i < n; i++) for (let r = 0; r < rings; r++) for (const s of (a.pair && !(par && par.side === -1 && par.a.pair) && !par?.key.includes('*') ? [1, -1] : [par?.side ?? 1]) as (1 | -1)[]) {
      const f = n > 1 ? i / (n - 1) : 0, R = a.row, wild = R?.wild ?? 0, luck = (k: number): number => wild ? (hash4(i, k, a.id.length * 7 + a.id.charCodeAt(0), s === 1 ? 1 : 2) / 4294967296 - 0.5) * 2 : 0, broken = wild >= 0.5 && hash4(i, 9, a.id.charCodeAt(0), s === 1 ? 3 : 4) / 4294967296 < 0.16 * wild ? 0.45 + 0.4 * Math.abs(luck(5)) : 1, at = R ? mix(a.at ?? 0, R.to, f) + 0.42 * wild * luck(1) * (R.to - (a.at ?? 0)) / Math.max(1, n - 1) : a.at ?? 0, spin = (par?.spin ?? 0) + TAU * r / rings + (rings > 1 ? (a.ringAt ?? 0) * Math.PI / 180 : 0), q = par ? where(par, at) : undefined, kL = (R?.L ? line(R.L, f) : 1) * (1 + 0.26 * wild * luck(2)) * broken, kw = (R?.w ? line(R.w, f) : 1) * (1 + 0.3 * wild * luck(3)), dp = (R?.pitch ? line(R.pitch, f) : 0) + (a.does === 'filter' ? 2 : 11) * wild * luck(4), dy = (R?.yaw ? line(R.yaw, f) : 0) + (a.does === 'filter' ? 25 : 9) * wild * luck(6), ox = (a.out?.[0] ?? 0) * (R?.out ? line(R.out, f) : 1);
      let o: Vector3 = a.root ?? [0, 0, 0]; if (q) { const side = a.pair || (par!.side === -1) ? s : 1; if (rings > 1) { const d: Vector3 = [Math.cos(spin), Math.sin(spin), 0]; o = mad(mad(q.p, d, ox * q.w), q.u, (a.out?.[1] ?? 0) * q.d); } else o = mad(mad(q.p, q.s, ox * side * q.w), q.u, (a.out?.[1] ?? 0) * q.d); }
      let J: Vector3[] = [o]; for (const [L, pitch, yaw = 0] of a.pieces) { let d = aim(pitch + dp, yaw + dy); if (s === -1) d = [d[0], -d[1], d[2]]; if (spin) d = rot(d, Z, spin); J.push(mad(J[J.length - 1]!, d, L * kL)); }
      const key = `${a.id}${par && par.key !== par.a.id ? '<' + par.key : ''}${n > 1 ? '.' + i : ''}${rings > 1 ? '~' + r : ''}${a.pair ? (s === 1 ? '+' : '-') : ''}`, limb: Limb = { a, key, side: s, i: rings > 1 ? r : i, spin, st: [], joints: J, bone0: bones, parent: par, at, limb: 0, strand: -1 }; const z = was.get(key); let up: Vector3 | undefined; if (z) { const R = par ? turnOf(where(was.get(par.key)!, at), where(par, at)) : (v: Vector3) => v, o0 = z.joints[0]!; J = z.joints.map(p => add(o, R(sub(p, o0)))); up = R(z.st[0]!.u); limb.joints = J; } J = pose?.(key, J, limb) ?? J; limb.joints = J;
      bones += a.pieces.length; limb.limb = !par ? 0 : par.limb && !a.apart ? par.limb : a.does === 'trunk' || a.carve || a.hidden || a.thread || a.k !== undefined && a.join === undefined && !par.limb && a.apart === false ? 0 : nl++; limb.st = stations(limb, kw, up); mine.push(limb); out.push(limb); }
    by.set(a.id, mine); }
  return out;
}
export const turnOf = (a: Station, b: Station) => (v: Vector3): Vector3 => { const x = dot(v, a.t), y = dot(v, a.s), z = dot(v, a.u); return add(add(scale(b.t, x), scale(b.s, y)), scale(b.u, z)); };
function stations(l: Limb, kw: number, up?: Vector3): Station[] {
  const a = l.a, J = l.joints, n = J.length - 1, L = J.slice(1).map((p, i) => len(sub(p, J[i]!))), all = L.reduce((s, v) => s + v, 0), soft = a.soft ?? 0.35, ring = a.rings, M = Math.max(16, n * 22, ring ? Math.ceil(ring.n * 9 / Math.max(0.05, (ring.to ?? 1) - (ring.from ?? 0))) : 0), cum = [0]; L.forEach(v => cum.push(cum[cum.length - 1]! + v)); const P: Vector3[] = [];
  const raw = (s: number): Vector3 => { let i = 0; while (i < n - 1 && cum[i + 1]! < s) i++; const f = L[i]! > 0 ? (s - cum[i]!) / L[i]! : 0; return [0, 1, 2].map(k => mix(J[i]![k]!, J[i + 1]![k]!, f)) as Vector3; };
  const at = (s: number): Vector3 => { for (let j = 1; j < n; j++) { const r = Math.min(L[j - 1]!, L[j]!) * (0.10 + 0.40 * soft); if (Math.abs(s - cum[j]!) < r) { const x = (s - cum[j]! + r) / (2 * r), p0 = raw(cum[j]! - r), p2 = raw(cum[j]! + r), p1 = J[j]!; return [0, 1, 2].map(k => (1 - x) ** 2 * p0[k]! + 2 * x * (1 - x) * p1[k]! + x * x * p2[k]!) as Vector3; } } return raw(s); };
  for (let i = 0; i <= M; i++) P.push(at(all * i / M)); const out: Station[] = []; let u: Vector3 = Z;
  for (let i = 0; i <= M; i++) { const t = unit(sub(P[Math.min(M, i + 1)]!, P[Math.max(0, i - 1)]!)); if (i === 0 && up) u = up; else if (i === 0) { const back: Vector3 = l.spin ? rot([-1, 0, 0], Z, l.spin) : [-1, 0, 0]; u = Math.abs(t[2]) > 0.80 ? (t[2] > 0 ? back : scale(back, -1)) : Z; } u = unit(mad(u, t, -dot(u, t))); const s = cross(u, t), f = i / M; let w = list(a.w, f) * kw, d = list(a.d ?? a.w, f) * kw;
    if (ring) { const r0 = ring.from ?? 0, r1 = ring.to ?? 1, x = (f - r0) / (r1 - r0); if (x > 0 && x < 1) { const c = 0.5 + 0.5 * Math.cos(TAU * x * ring.n), e = Math.min(1, x * ring.n, (1 - x) * ring.n), cut = 1 - ring.deep * e * (c ** (1 + 4 * (ring.sharp ?? 0.3))); w *= cut; d *= cut; } }
    let k = 0; while (k < n - 1 && cum[k + 1]! < f * all) k++; const x = (f * all - cum[k]!) / Math.max(1e-9, L[k]!), wide = 0.10 + 0.40 * soft; let b: [number, number] = [k, k], bw = 0; if (x < wide && k > 0) { b = [k, k - 1]; bw = 0.5 * (1 - x / wide); } else if (x > 1 - wide && k < n - 1) { b = [k, k + 1]; bw = 0.5 * (1 - (1 - x) / wide); }
    out.push({ p: P[i]!, s, u, t, w: Math.max(w, 1e-4), d: Math.max(d, 1e-4), b: [l.bone0 + b[0], l.bone0 + b[1]], bw }); }
  return out;
}
export const bonesOf = (L: Limb[]): Bone[] => L.flatMap(l => l.a.pieces.map((_, i): Bone => { const q = where(l, (i + 0.5) / l.a.pieces.length); return { a: l.joints[i]!, b: l.joints[i + 1]!, up: q.u, limb: l, parent: i ? l.bone0 + i - 1 : l.parent ? where(l.parent, l.at).b[0] : -1 }; }));

export interface Skin { n: number; nt: number; rec: Float32Array; tri: Uint32Array; strands: { hide: string; limb?: Limb; flesh?: number }[]; limbs: Limb[] }
export const REC = 32;
export interface GrownStrand { hide: string; k: number; slack: number; carve: boolean; n: number; st: Station[] }
export function grow(P: Plan, o: { cell?: number; limbs?: Limb[]; plain?: boolean; flesh?: readonly GrownStrand[] } = {}): Skin {
  const L = o.limbs ?? limbs(P), cell = o.cell ?? P.cell, out: number[] = [], strands: Skin['strands'] = [], nl = Math.max(...L.map(l => l.limb)) + 1, join = new Array(nl).fill(0) as number[]; for (const l of L) if (l.limb && !join[l.limb]) join[l.limb] = l.a.join ?? 0.9 * l.st[0]!.w; let count = 0;
  const put = (limb: number, k: number, carve: boolean, st: Station[], n: number, hide: string, l?: Limb, flesh?: number, slack?: number) => { out.push(limb, k, (carve ? 1 : 0) + (slack === undefined ? 0 : 2), st.length, ...o.flesh ? [slack ?? 0] : []); for (const s of st) out.push(...s.p, ...s.s, ...s.u, s.w, s.d, s.square ?? n, ...s.b, s.bw); strands.push({ hide, limb: l, flesh }); count++; };
  for (const l of L) { if (l.a.hidden || l.a.thread) continue; l.strand = count; put(l.a.carve ? 0 : l.limb, l.a.k ?? 0.5 * Math.min(...l.st.filter((_, i) => i % 5 === 0).map(s => Math.max(s.w, cell))), !!l.a.carve, l.st, l.a.n ?? 2, l.a.hide ?? l.parent?.a.hide ?? 'body', l); }
  for (const l of L) if (l.a.sole !== undefined && !l.a.hidden) { const e = l.joints[l.joints.length - 1]!, r = 2.2 * Math.max(...l.st.slice(-20).map(s => s.w)), z = e[2] - l.a.sole - r, b = l.st[l.st.length - 1]!.b; put(0, 0.12 * r, true, [-1, 1].map(x => ({ p: [e[0] + x * r, e[1], z] as Vector3, s: [0, 1, 0] as Vector3, u: Z, t: [1, 0, 0] as Vector3, w: r, d: r, b, bw: 0 })), 12, 'sole', undefined, -2); }
  for (const l of L) if (l.a.socket && l.parent && !l.a.hidden) { const q = l.st[0]!, w = Math.max(q.w, q.d), [r, h] = l.a.socket, pq = where(l.parent, l.at), e = w * h, st = [-0.6, 0, 0.35, 0.7, 1].map((x): Station => ({ ...q, p: mad(q.p, q.t, x * e), w: r * w * (1 - 0.72 * Math.max(0, x)) , d: r * w * (1 - 0.72 * Math.max(0, x)), b: [pq.b[0], pq.b[1]], bw: pq.bw })); put(l.parent.limb, 0.8 * r * w, false, st, 2, l.parent.a.hide ?? 'body', undefined, -3); }
  for (const f of o.flesh ?? []) put(0, f.k, f.carve, f.st, f.n, f.hide, undefined, undefined, f.slack);
  P.flesh.forEach((f, fi) => { const A = L.filter(l => l.a.id === f.from[0]), B = L.filter(l => l.a.id === f.to[0]); if (!A.length || !B.length) broken(`flesh ${f.from[0]} to ${f.to[0]}: no such axis`);
    const kin = (x: Limb, y: Limb): boolean => { for (let q: Limb | undefined = y; q; q = q.parent) if (q === x) return true; for (let q: Limb | undefined = x; q; q = q.parent) if (q === y) return true; const px = x.parent, py = y.parent; return px === py && x.side === y.side && x.spin === y.spin && (x.i === y.i || !x.a.row || !y.a.row); };
    for (const a of A) for (const b of B) { if (!kin(a, b)) continue; const host = a.limb ? a : b, sides = (host.limb && (host.a.pair || host.side === -1) ? [host.side] : f.pair ? [1, -1] : [host.side]) as (1 | -1)[]; for (const s of sides) { const p = beside(a, f.from[1], f.from[2], f.from[3], s), q = beside(b, f.to[1], f.to[2], f.to[3], s), ba = where(a, f.from[1]).b[0], bb = where(b, f.to[1]).b[0], t = unit(sub(q, p)), up0 = where(a, f.from[1]).u, u = unit(mad(up0, t, -dot(up0, t))), sd = cross(u, t), N = 10, belly = f.belly ?? 0.42, full = f.full ?? 0.75; const st: Station[] = []; for (let i = 0; i <= N; i++) { const x = i / N, y = x < belly ? x / belly / 2 : 0.5 + (x - belly) / (1 - belly) / 2, r = 0.10 + 0.90 * Math.sin(Math.PI * y) ** full; st.push({ p: mad(p, sub(q, p), x), s: sd, u, t, w: Math.max(f.w * r, 1e-4), d: Math.max((f.d ?? f.w) * r, 1e-4), b: [ba, bb], bw: x }); } put(host.limb, f.k ?? 0.8 * Math.min(f.w, f.d ?? f.w), false, st, 2, f.hide ?? host.a.hide ?? 'body', undefined, fi); } } });
  for (const e of eyes(P, L)) { const r = e.r * (1 + (e.e.lid ?? 0.16)), b = where(e.l, e.e.at).b, S = (p: Vector3, w: number, d: number): Station => ({ p, s: e.side, u: e.up, t: e.look, w, d, b, bw: 0 }); put(e.l.limb, 0.55 * e.r, false, [S(mad(e.c, e.look, -0.05 * r), r, r), S(mad(e.c, e.look, 0.05 * r), r, r)], 2, e.e.on === e.l.a.id ? 'lid' : 'lid', undefined, -1); if (e.e.brow) { const p = (x: number): Vector3 => mad(mad(mad(e.c, e.side, x * e.r), e.up, e.r * (0.95 - 0.35 * x * x)), e.look, 0.25 * e.r), q = [-1.3, -0.6, 0, 0.6, 1.3]; put(e.l.limb, 0.5 * e.r, false, q.map((x, i) => ({ ...S(p(x), 0.40 * e.e.brow! * e.r * (1 - 0.35 * Math.abs(x)), 0.30 * e.e.brow! * e.r * (1 - 0.35 * Math.abs(x))), s: e.look, u: e.up, t: e.side, i })), 2, 'lid', undefined, -1); }
    const h = (e.e.open ?? 0.6) * e.r, w = (e.e.wide ?? 0.95) * e.r, c = Math.cos((e.e.tilt ?? 0) * Math.PI / 180), z = Math.sin((e.e.tilt ?? 0) * Math.PI / 180), ax = add(scale(e.side, c), scale(e.up, z)), uy = add(scale(e.up, c), scale(e.side, -z)), st = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].map((x): Station => ({ p: mad(mad(e.c, ax, x * w), e.look, e.r * 0.80), s: e.look, u: uy, t: ax, w: e.r * 0.80, d: h * Math.sqrt(Math.max(0.02, 1 - x * x * 0.97)), b, bw: 0 })); put(0, 0.10 * e.r, true, st, 2, 'lid', undefined, -1); }
  const balls = o.plain ? [] : (P.fine ?? []).flatMap(f => L.filter(l => l.a.id === f.on).map(l => ({ c: where(l, f.at).p, r: f.r, k: f.k })));
  const one = (cell: number, net: 0 | 1 | 2, B: typeof balls) => {
    const buf = (o.flesh ? hideOf : skinOf)([cell, net, B.length, ...B.flatMap(b => [...b.c, b.r]), nl, ...join, count, ...out]);
    const head = new Uint32Array(buf, 0, 2);
    const n = head[0]!, nt = head[1]!;
    return { n, nt, rec: new Float32Array(buf, 8, n * REC), tri: new Uint32Array(buf, 8 + 4 * n * REC, 3 * nt) };
  };
  // source: ESTIMATE, one net for body and face costs no more when its small cells are .42 of the body's own and the body takes twice those
  const WHOLE = 0.415;
  const G = o.flesh && balls.length ? [one(WHOLE * cell, 2, balls)] : [one(cell, 0, balls), ...[...new Set(balls.map(b => b.k))].map(k => one(cell / k, 1, balls.filter(b => b.k === k)))];
  const n = G.reduce((s, g) => s + g.n, 0), nt = G.reduce((s, g) => s + g.nt, 0);
  const rec = new Float32Array(n * REC), tri = new Uint32Array(3 * nt);
  let a = 0, t = 0;
  for (const g of G) {
    rec.set(g.rec, a * REC);
    for (let i = 0; i < g.tri.length; i++) tri[t++] = g.tri[i]! + a;
    a += g.n;
  }
  return { n, nt, rec, tri, strands, limbs: L };
}
export function eyes(P: Plan, L: Limb[]): { e: Eye; l: Limb; c: Vector3; look: Vector3; side: Vector3; up: Vector3; r: number; sd: 1 | -1 }[] { return (P.eyes ?? []).flatMap(e => L.filter(l => l.a.id === e.on).flatMap(l => ((e.pair ?? true) && !l.a.pair && l.side === 1 ? [1, -1] : [l.side]).map(sd0 => { const sd = sd0 as 1 | -1, q = where(l, e.at), a = e.round * Math.PI / 180, o = add(scale(q.s, Math.sin(a) * sd), scale(q.u, Math.cos(a))), R = 1 / Math.hypot(Math.sin(a) / q.w, Math.cos(a) / q.d), h = (e.ahead ?? 0) * Math.PI / 180, v = (e.up ?? 0) * Math.PI / 180; let look = unit(add(scale(o, Math.cos(h)), scale(q.t, Math.sin(h)))); look = unit(mad(look, q.u, Math.tan(v))); let up = unit(mad(q.u, look, -dot(q.u, look))); if (Math.abs(dot(q.u, look)) > 0.93) up = unit(mad(scale(q.t, -1), look, dot(q.t, look))); return { e, l, look, up, side: cross(up, look), r: e.r, sd, c: mad(q.p, o, R + e.r * ((e.out ?? 0.2) - 0.5)) }; }))); }
const bears = (q: Station): number[] => [q.b[0], 1 - q.bw, q.b[1], q.bw];
export interface Cloth { sheet: Sheet; p: Vector3[]; n: Vector3[]; uv: [number, number][]; b: [number, number, number, number][];   hold: number[]; tri: number[] }
export function cloths(P: Plan, L: Limb[], fine = 1): Cloth[] {
  const out: Cloth[] = []; for (const s of P.sheets ?? []) {
    if (s.on) { for (const l of L.filter(q => q.a.id === s.on)) for (const sd of (s.pair ? [1, -1] : [1]) as (1 | -1)[]) { const a0 = s.from ?? 0, a1 = s.to ?? 1, all = l.joints.slice(1).reduce((q, p, i) => q + len(sub(p, l.joints[i]!)), 0) * (a1 - a0), nu = Math.round(clamp((s.pleats ?? 6) * 8, 32, 400) * fine), nv = Math.round(14 * fine), c: Cloth = { sheet: s, p: [], n: [], uv: [], b: [], hold: [], tri: [] }, lean = (s.lean ?? 0) * Math.PI / 180 * sd;
      for (let i = 0; i <= nu; i++) { const f = i / nu, q = where(l, mix(a0, a1, f)), h = list(s.h!, f), sq = s.square ? unit(cross(q.t, s.square)) : undefined, up = sq ? scale(sq, sd) : add(scale(q.u, Math.cos(lean)), scale(q.s, Math.sin(lean))), flat = sq ? scale(s.square!, sd) : add(scale(q.s, Math.cos(lean)), scale(q.u, -Math.sin(lean))), R = 1 / Math.hypot(Math.sin(lean) / q.w, Math.cos(lean) / q.d), pl = Math.sin(TAU * f * (s.pleats ?? 0)), saw = s.rag ? 1 - s.rag * (0.5 + 0.5 * Math.cos(TAU * f * (s.pleats ?? 6))) : 1; for (let j = 0; j <= nv; j++) { const v = j / nv, g = v * h * (1 - (1 - saw) * v * v), curl = (s.curl ?? 0) * v * v, side = (s.pleat ?? 0) * h * 0.25 * pl * v + (s.wave ?? 0) * h * v * v * Math.sin(5 * f * TAU / 3 + 1); c.p.push(mad(mad(mad(q.p, up, 0.86 * R + g * (1 - 0.3 * curl * curl)), q.t, -(s.sweep ?? 0) * g * v ** 0.5), flat, side + curl * g * sd)); c.uv.push([f * all / Math.max(1e-6, h), v]); c.b.push([q.b[0], q.b[1], q.bw, 0]); c.hold.push(...held([[bears(q), 1]])); } }
      mesh(c, nu, nv); out.push(c); } continue; }
    const groups: Limb[][] = s.row ? [...new Map(L.filter(l => l.a.id === s.row).map(l => [`${l.side}/${l.parent?.key}`, l] as const)).keys()].map(k => L.filter(l => l.a.id === s.row && `${l.side}/${l.parent?.key}` === k)) : ([1, -1] as const).map(sd => s.over!.map(id => L.find(l => l.a.id === id && (l.side === sd || !L.some(o => o.a.id === id && o.side === -1)))!)).filter((g, i) => i === 0 || g.some(l => l.side === -1));
    for (const g of groups) { if (s.close) g.push(g[0]!); for (let k = 0; k + 1 < g.length; k++) { const A = g[k]!, B = g[k + 1]!, nu = Math.round(10 * fine), nv = Math.round(26 * fine), c: Cloth = { sheet: s, p: [], n: [], uv: [], b: [], hold: [], tri: [] }, f0 = s.from ?? 0, f1 = s.to ?? 1; for (let i = 0; i <= nu; i++) { const u = i / nu, bow = 4 * u * (1 - u); for (let j = 0; j <= nv; j++) { const v = j / nv, h = f0 + (f1 - f0) * v * (1 - (s.hollow ?? 0) * bow * v), a = where(A, h), b = where(B, h), m: Vector3 = [mix(a.p[0], b.p[0], u), mix(a.p[1], b.p[1], u), mix(a.p[2], b.p[2], u)], gap = sub(b.p, a.p), nn = unit(cross(gap, add(a.t, b.t))), sg = (s.sag ?? 0) * bow * len(gap) * Math.sin(Math.PI * Math.min(1, 0.15 + v * 0.85)); c.p.push(mad(m, nn, sg * A.side)); c.uv.push([k + u, v]); c.hold.push(...held([[bears(a), 1 - u], [bears(b), u]])); c.b.push(u < 0.5 ? [a.b[0], b.b[0], u, 0] : [a.b[0], b.b[0], u, 0]); } } mesh(c, nu, nv); out.push(c); } } }
  return out;
}
function mesh(c: Cloth, nu: number, nv: number): void { const w = nv + 1; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const q = (a: number, b: number) => c.p[clamp(a, 0, nu) * w + clamp(b, 0, nv)]!, n = cross(sub(q(i + 1, j), q(i - 1, j)), sub(q(i, j + 1), q(i, j - 1))); c.n.push(len(n) > 1e-14 ? unit(n) : [0, 0, 1]); if (i < nu && j < nv) { const o = i * w + j; c.tri.push(o, o + w, o + w + 1, o, o + w + 1, o + 1); } } }
export function bulk(S: Skin): { V: CubicMetres; c: Vector3; lo: Vector3; hi: Vector3 } { let V = 0; const c: Vector3 = [0, 0, 0], lo: Vector3 = [9e9, 9e9, 9e9], hi: Vector3 = [-9e9, -9e9, -9e9], at = (i: number): Vector3 => [S.rec[REC * i]!, S.rec[REC * i + 1]!, S.rec[REC * i + 2]!]; for (let i = 0; i < S.nt; i++) { const a = at(S.tri[3 * i]!), b = at(S.tri[3 * i + 1]!), d = at(S.tri[3 * i + 2]!), v = dot(a, cross(b, d)) / 6; V += v; for (let k = 0; k < 3; k++) c[k]! += v * (a[k]! + b[k]! + d[k]!) / 4; } for (let i = 0; i < S.n; i++) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, S.rec[REC * i + k]!); hi[k] = Math.max(hi[k]!, S.rec[REC * i + k]!); } return { V, c: scale(c, 1 / V), lo, hi }; }
export function soup(S: Skin, C: Cloth[]): Float32Array { const W = wires(S.limbs, 4, 6); let n = S.nt + W.tri.length / 3; for (const c of C) n += c.tri.length / 3; const o = new Float32Array(9 * n); let k = 0; for (let i = 0; i < 3 * S.nt; i++) { const j = REC * S.tri[i]!; o[k++] = S.rec[j]!; o[k++] = S.rec[j + 1]!; o[k++] = S.rec[j + 2]!; } for (const c of C) for (const i of c.tri) { const p = c.p[i]!; o[k++] = p[0]; o[k++] = p[1]; o[k++] = p[2]; } for (const i of W.tri) { const p = W.p[i]!; o[k++] = p[0]; o[k++] = p[1]; o[k++] = p[2]; } return o; }
export const threads = (L: Limb[]): Limb[] => L.filter(l => l.a.thread);
export function wires(L: Limb[], sides = 5, every = 3): { p: Vector3[]; n: Vector3[]; l: Limb[]; t: number[]; tri: number[] } { const o = { p: [] as Vector3[], n: [] as Vector3[], l: [] as Limb[], t: [] as number[], tri: [] as number[] }; for (const l of threads(L)) { const idx: number[] = []; for (let i = 0; i < l.st.length; i += every) idx.push(i); if (idx[idx.length - 1] !== l.st.length - 1) idx.push(l.st.length - 1); idx.forEach((i, j) => { const q = l.st[i]!, b = o.p.length; for (let a = 0; a < sides; a++) { const x = Math.cos(TAU * a / sides), y = Math.sin(TAU * a / sides); o.p.push(mad(mad(q.p, q.s, x * q.w), q.u, y * q.d)); o.n.push(unit(add(scale(q.s, x / q.w), scale(q.u, y / q.d)))); o.l.push(l); o.t.push(i / (l.st.length - 1)); } if (j) for (let a = 0; a < sides; a++) { const c = (a + 1) % sides, e = b - sides; o.tri.push(e + a, e + c, b + c, e + a, b + c, b + a); } }); } return o; }
export function reach(J: Vector3[], to: Vector3, o: { hold?: boolean; steps?: number } = {}): Vector3[] { const L = J.slice(1).map((p, i) => len(sub(p, J[i]!))), n = J.length - 1, last = o.hold && n > 2 ? sub(J[n]!, J[n - 1]!) : undefined, m = last ? n - 1 : n, goal = last ? sub(to, last) : to, all = L.slice(0, m).reduce((s, v) => s + v, 0), root = J[0]!; let P = J.map(p => [...p] as Vector3); const d = sub(goal, root), D = len(d); if (D > all * 0.999) { let q = root; for (let i = 1; i <= m; i++) { q = mad(q, scale(d, 1 / D), L[i - 1]!); P[i] = q; } } else { const e0 = sub(J[m]!, root), k = cross(e0, d), s = len(k), c = dot(e0, d), ang = Math.atan2(s, c), ax: Vector3 = s > 1e-12 ? scale(k, 1 / s) : [0, 1, 0], z = D / Math.max(1e-9, len(e0));   const u = scale(d, 1 / D); P = P.map((p, i) => { if (i > m) return p; const r = rot(sub(p, root), ax, ang), along = dot(r, u); return add(root, add(scale(u, along * z), mad(r, u, -along))); }); for (let q = 0; q < (o.steps ?? 24); q++) { P[m] = goal; for (let i = m - 1; i >= 0; i--) P[i] = mad(P[i + 1]!, unit(sub(P[i]!, P[i + 1]!)), L[i]!); P[0] = root; for (let i = 1; i <= m; i++) P[i] = mad(P[i - 1]!, unit(sub(P[i]!, P[i - 1]!)), L[i - 1]!); } } if (last) P[n] = add(P[m]!, last); return P; }
