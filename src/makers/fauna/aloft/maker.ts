/** From a kind's record to a body record for the shared builder, its skins as numbers, and its pose at any moment. One maker for all kinds: a kind is only its list of parts.
 *  Every part has a name, so it can be lent to another kind (`graft`), and every number may drift by seed (`relative`). Same record, seed and time give the same text. */
import { turn } from '../../../universe/det.ts';
import { mixInk, LAMPS } from './worlds.ts';
export interface Skin { scat: number; ink: Record<string, number>; mark?: Record<string, number>; rib?: number; gloss?: number; rough?: number; film?: number; spot?: [number, number, number]; band?: [number, number]; counter?: number; vein?: [number, number]; fold?: [number, number]; crust?: [number, number, number]; scar?: number; glow?: [string, number]; glows?: 0 | 1 | 2 | 3 }
/** Where a part sits: on which axis part, the share along it, and for rings the radius. */
interface On { on?: string; t?: number }
export type Part =
  /** A gas cell or tube along its own axis. shape: [share along, radius front, radius side, shift]. lean: way of the axis, degrees up from forward; az turns it about the upright. at: metres off the axis it sits on [front, side]. */
  | ({ kind: 'hull'; name: string; len: number; n?: number; el?: number[]; az?: number; at?: [number, number]; shape: number[][]; gores: number; lobe: number; twist?: number; skin: string; nv?: number; per?: number; beat?: number } & On)
  /** Ribs hung in a ring, films between neighbours. flare: how far they stand out at the top, degrees; every: a film each so many gaps. */
  | ({ kind: 'skirt'; name: string; count: number; r: number; len: number; n?: number; flare?: number[]; skin?: string; cord?: string; thick: number[]; beads?: number; scallop?: number; billow?: number; ripple?: number; every?: number; uneven?: number; sway?: number; from?: [number, number] } & On)
  /** Spars standing out in a ring or as pairs, with sails between neighbours. */
  | ({ kind: 'spars'; name: string; az: number[]; el: number[]; len: number[]; bow?: number; n?: number; at?: number; thick: number[]; skin?: string; cord: string; close?: boolean; scallop?: number; billow?: number; sway?: number; along?: number[] } & On)
  /** Lines of the body builder as they stand: flesh, eyes. */
  | { kind: 'flesh'; lines: string };
export interface Kind { name: string; world: string; /** what it is good as a base for */ base: string; way: string; /** metres that one metre of the record stands for */ size: number; /** beats a second and how deep; sway: turns a second, degrees, lag a link */ beat: [number, number]; sway: [number, number, number]; full: number; skins: Record<string, Skin>; parts: Part[]; /** shares by which seeds may move numbers */ vary: number }

const TAU = 0.017453292519943295, sc = { s: 0, c: 0 };
export const sin = (x: number): number => { turn(x, sc); return sc.s; }, cos = (x: number): number => { turn(x, sc); return sc.c; };
/** Seeded number in 0..1 for (seed, place, slot). Whole-number mixing only. */
export function rnd(a: number, b = 0, c = 0): number { let h = Math.imul(a | 0, 0x9E3779B1) ^ Math.imul(b | 0, 0x85EBCA77) ^ Math.imul(c | 0, 0xC2B2AE3D); h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15; return (h >>> 0) / 4294967296; }
const f = (x: number): string => (Math.round(x * 1e4) / 1e4).toString(), L = (a: number[]) => a.map(f).join(',');
const RAD = 57.29577951308232;
/** Way given by bearing and height as the builder's side-view angle and splay. */
export function way(az: number, el: number): [number, number] { const x = Math.cos(el * TAU) * Math.cos(az * TAU), y = Math.cos(el * TAU) * Math.sin(az * TAU), z = Math.sin(el * TAU); return [Math.atan2(z, Math.abs(x) < 1e-9 ? 0 : x) * RAD, Math.asin(Math.max(-1, Math.min(1, y))) * RAD]; }
const tag = (i: number): string => String.fromCharCode(97 + Math.floor(i / 26)) + String.fromCharCode(65 + i % 26);
const RANGE = 'range=-120,120,-120,120,-120,120';
/** The body record. */
export function record(k: Kind): string {
  const o: string[] = [`body ${k.name} cell=.05`, 'bone root - from=0,0,0 len=.01 dir=-90 front=1,0,0']; const links: Record<string, { n: number; len: number }> = {};
  const seat = (p: On): [string, number] => { if (!p.on) return ['root', 0]; const l = links[p.on]!; const x = (p.t ?? 0) * l.n, i = Math.min(l.n - 1, Math.max(0, Math.floor(x))); return [p.on + (l.n > 1 ? i + 1 : ''), x - i]; };
  for (const p of k.parts) {
    if (p.kind === 'flesh') { o.push(p.lines); continue; }
    const [bone, t] = seat(p); const top = bone === 'root';
    if (p.kind === 'hull') {
      const n = p.n ?? 4, el = p.el ?? [-90]; const ds = el.map(e => way(p.az ?? 0, e)); links[p.name] = { n, len: p.len / n }; const at = p.at ?? [0, 0];
      o.push(`chain ${p.name} ${bone} n=${n} len=${f(p.len)} dir=${L(ds.map(d => d[0]))} splay=${L(ds.map(d => d[1]))} from=${f(t)},${f(at[0])},${f(at[1])} front=${Math.abs(el[0]!) > 60 ? '1,0,0' : '0,0,1'} ${RANGE}`);
      o.push(`cell ${p.name}c gores=${p.gores} lobe=${f(p.lobe)} twist=${f(p.twist ?? 0)} skin=${p.skin} n=${p.per ?? 10} nv=${p.nv ?? 72}`); for (const s of p.shape) { const x = s[0]! * n, i = Math.min(n - 1, Math.floor(x)); o.push(`  ${p.name}${n > 1 ? i + 1 : ''} ${f(x - i)} ${L([s[1]!]).padEnd(1)} ${f(s[2] ?? s[1]!)} ${f(s[3] ?? 0)}`); }
    } else if (p.kind === 'skirt') {
      const n = p.n ?? 6, fl = p.flare ?? [0]; for (let i = 0; i < p.count; i++) { const a = 360 * i / p.count + 360 / p.count * .5, c = Math.cos(a * TAU), s = Math.sin(a * TAU); const ds = fl.map(e => way(a, -90 + e)); const len = p.len * (1 + (p.uneven ?? 0) * (2 * rnd(i, p.count, 77) - 1)); const sg = top ? 1 : c >= 0 ? 1 : 1; void sg;
        o.push(`chain ${p.name}${tag(i)} ${bone} n=${n} len=${f(len)} dir=${L(ds.map(d => d[0]))} splay=${L(ds.map(d => d[1]))} from=${f(t)},${f(p.r * c)},${f(p.r * s)} front=${f(c)},${f(s)},.0001 ${RANGE}`); if (p.cord) o.push(`cord ${p.name}${tag(i)}k ${p.name}${tag(i)} r=${L(p.thick)} beads=${p.beads ?? 0} skin=${p.cord} n=${Math.max(14, n * 6)} nu=7`); }
      if (p.skin) for (let i = 0; i < p.count; i += p.every ?? 1) o.push(`film ${p.name}${tag(i)}f ${p.name}${tag(i)} : ${p.name}${tag((i + 1) % p.count)} billow=${f(p.billow ?? .12)} scallop=${f(p.scallop ?? 0)} holds=${1 + i % 3} trim=.14 ripple=${f(p.ripple ?? .02)} from=${L(p.from ?? [0, 1])} skin=${p.skin} n=42,14`);
    } else {
      const n = p.n ?? 6; p.az.forEach((a, i) => { const e = p.el[i % p.el.length]!, len = p.len[i % p.len.length]!, b = p.bow ?? 0; const ds = [e + b, e, e - b * 1.6].map(x => way(a, x)); const c = Math.cos(a * TAU), s = Math.sin(a * TAU); const al = p.along ? p.along[i % p.along.length]! : 0; const [bn, tt] = p.along ? seat({ on: p.on, t: al } as On) : [bone, t];
        o.push(`chain ${p.name}${tag(i)} ${bn} n=${n} len=${f(len)} dir=${L(ds.map(d => d[0]))} splay=${L(ds.map(d => d[1]))} from=${f(tt)}${p.along ? `,0,${f((p.at ?? 0) * Math.sign(s))}` : `,${f((p.at ?? 0) * c)},${f((p.at ?? 0) * s)}`} front=0,.0001,1 ${RANGE}`, `cord ${p.name}${tag(i)}k ${p.name}${tag(i)} r=${L(p.thick)} skin=${p.cord} n=${n * 7} nu=9`); });
      if (p.skin) { const m = p.az.length; for (let i = 0; i < (p.close ? m : m - 1); i++) o.push(`film ${p.name}${tag(i)}f ${p.name}${tag(i)} : ${p.name}${tag((i + 1) % m)} billow=${f(p.billow ?? .06)} scallop=${f(p.scallop ?? 0)} holds=1 trim=.2 ripple=.012 skin=${p.skin} n=44,20`); }
    } }
  return o.join('\n') + '\n';
}
/** How the body stands at time t, seconds: links as `NAME flex abduct twist`, and how full and how squeezed each cell is. wind: way the shear pulls what hangs, bearing degrees and degrees a link; fold: 0 open, 1 closed for a dive; phase from the seed. */
export function pose(k: Kind, t: number, seed: number, wind: [number, number] = [0, 0], fold = 0, gust = 1): { pose: string; puff: string; beat: number } {
  const o: string[] = [], [bf, bd] = k.beat, ph = rnd(seed, 1); const x = bf * t * (0.93 + .14 * rnd(seed, 2)) + ph; const u = x - Math.floor(x); const squeeze = u < .3 ? .5 - .5 * cos(u / .6) : .5 + .5 * cos((u - .3) / 1.4); /* a quick stroke, a slow filling */ const beat = bd * squeeze; const [sf, sd, lag] = k.sway; const wv = (i: number, j: number) => gust * sd * (sin(sf * t * (.9 + .2 * rnd(seed, i, 5)) - lag * j + rnd(seed, i, 6)) + .35 * sin(2.3 * sf * t - 1.6 * lag * j + rnd(seed, i, 7)));
  const puff: string[] = [];
  for (const p of k.parts) {
    if (p.kind === 'hull') { puff.push(`${p.name}c ${f(Math.max(0, Math.min(1, k.full - .10 * (rnd(seed, 9) - .3))))} ${f(p.beat === undefined ? beat : beat * p.beat)}`); const n = p.n ?? 4; if (n > 1) for (let j = 1; j < n; j++) o.push(`${p.name}${j + 1} ${f(.35 * wv(91, j))} ${f(.35 * wv(92, j))} 0`); }
    else if (p.kind === 'skirt') for (let i = 0; i < p.count; i++) { const a = 360 * i / p.count + 180 / p.count; const c = Math.cos(a * TAU), s = Math.sin(a * TAU); const wx = Math.cos(wind[0] * TAU) * wind[1], wy = Math.sin(wind[0] * TAU) * wind[1]; const g = c >= 0 ? 1 : -1; const rad = wx * c + wy * s, tan = g * (-wx * s + wy * c); const n = p.n ?? 6, q = p.sway ?? 1; for (let j = 0; j < n; j++) o.push(`${p.name}${tag(i)}${n > 1 ? j + 1 : ''} ${f(q * (rad * (j ? 1 : .4) + wv(i, j) * (j ? 1 : .3)) - beat * (j ? 6 : 16) - fold * (j ? 2 : 30))} ${f(q * (tan * (j ? 1 : .4) + .7 * wv(i + 40, j)))} 0`); }
    else if (p.kind === 'spars') { const n = p.n ?? 6; p.az.forEach((a, i) => { const q = p.sway ?? 1; const l = Math.sin(a * TAU); for (let j = 0; j < n; j++) o.push(`${p.name}${tag(i)}${n > 1 ? j + 1 : ''} ${f(q * (beat * (j < 2 ? -22 : 7) + .5 * wv(3, j)) - fold * (j < 1 ? 38 : 6))} ${f(fold * (j < 1 ? 1 : .2) * 26 * Math.sign(l || 1) * (Math.cos(a * TAU) > 0 ? -1 : -.4))} 0`); }); }
  }
  return { pose: o.join(';'), puff: puff.join(';'), beat };
}
/** One skin as the numbers draw/src/stuff.rs reads. */
export function skinNumbers(s: Skin, seed = 1): number[] {
  const o = new Array<number>(48).fill(0); const put = (i: number, v: number[]) => v.forEach((x, k) => { o[i + k] = x; }); o[0] = s.scat; put(1, mixInk(s.ink)); put(9, mixInk(s.mark ?? {})); o[17] = s.rib ?? 2; o[18] = s.gloss ?? .5; o[19] = s.rough ?? .35; o[20] = s.film ?? 0; put(21, s.spot ?? [1, 0, .1]); put(24, s.band ?? [0, 0]); o[26] = s.counter ?? 0; put(27, s.vein ?? [1, 0]); put(29, s.fold ?? [1, 0]); put(31, s.crust ?? [1, 0, 0]); o[34] = s.scar ?? 0; if (s.glow) { const g = LAMPS[s.glow[0]]; if (!g) throw Error('no lamp ' + s.glow[0]); put(35, g.map(x => x * s.glow![1])); } o[43] = s.glows ?? 0; o[44] = (seed % 97) * .61; return o;
}
/** A kin of a kind: every number of the parts drifts together by body region, so that it stays one animal. */
export function relative(k: Kind, seed: number, amount = k.vary): Kind {
  if (!seed) return k; const g = (i: number, a = 1) => 1 + a * amount * (rnd(seed, i, 1) + rnd(seed, i, 2) - 1) * 1.6; const tall = g(1), wide = g(2), hang = g(3, 1.6), skinny = g(4);
  const parts = k.parts.map((p, i): Part => { if (p.kind === 'flesh') return p; if (p.kind === 'hull') return { ...p, len: p.len * tall * g(20 + i, .4), shape: p.shape.map((s, j) => [s[0]!, s[1]! * wide * (s[1]! > 0 ? g(100 + 9 * i + (j >> 1), .35) : 1), (s[2] ?? s[1]!) * wide * g(100 + 9 * i + (j >> 1), .35), ...(s.length > 3 ? [s[3]!] : [])]), gores: Math.max(5, Math.round(p.gores * g(40 + i, .8))), lobe: p.lobe * g(50 + i, 1.5) };
    if (p.kind === 'skirt') return { ...p, r: p.r * wide, len: p.len * hang * g(60 + i, .6), count: Math.max(3, Math.min(30, Math.round(p.count * g(70 + i, .7)))), thick: p.thick.map(x => x * skinny) }; return { ...p, len: p.len.map(x => x * hang * g(80 + i, .3)), bow: (p.bow ?? 0) * g(85 + i, 1.5), thick: p.thick.map(x => x * skinny) }; });
  const skins = Object.fromEntries(Object.entries(k.skins).map(([n, s], i) => [n, { ...s, scat: s.scat * g(200 + i), ink: Object.fromEntries(Object.entries(s.ink).map(([p, v], j) => [p, v * g(210 + 7 * i + j, 2)])), ...(s.spot ? { spot: [s.spot[0] * g(300 + i), Math.min(.8, s.spot[1] * g(310 + i, 1.6)), s.spot[2]] as [number, number, number] } : {}) }]));
  return { ...k, name: `${k.name}-${seed}`, size: k.size * g(5, 1.2), parts, skins };
}
/** Lends a named part (with its skins) from one kind to another; `on` says which of the taker's parts it sits on. */
export function graft(to: Kind, from: Kind, part: string, on: string, t: number, scale = 1): Kind {
  const p = from.parts.find(p => p.kind !== 'flesh' && p.name === part); if (!p || p.kind === 'flesh') throw Error('no part ' + part); const q = JSON.parse(JSON.stringify(p)) as Exclude<Part, { kind: 'flesh' }>; q.name = 'x' + q.name; q.on = on; q.t = t; const k = scale; q.kind === 'spars' ? (q.len = q.len.map(x => x * k)) : (q.len *= k); if (q.kind === 'skirt') q.r *= k; if (q.kind === 'spars' && q.at) q.at *= k; if (q.kind === 'hull') q.shape = q.shape.map(s => [s[0]!, ...s.slice(1).map(x => x * k)]); else q.thick = q.thick.map(x => x * k);
  const used = ['skin', 'cord'].map(n => (q as unknown as Record<string, unknown>)[n] as string).filter(Boolean); const skins = { ...to.skins }; for (const u of used) skins['x' + u] = from.skins[u]!; for (const n of ['skin', 'cord'] as const) if ((q as unknown as Record<string, unknown>)[n]) (q as unknown as Record<string, unknown>)[n] = 'x' + (q as unknown as Record<string, unknown>)[n]; return { ...to, name: `${to.name}+${part}`, skins, parts: [...to.parts, q] };
}
