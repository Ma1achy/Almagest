import type { LocalHour, Seconds, UnitInterval } from '../../../core/units';
// source: cloud/nods (photoreal/tools/objects/nods/nods.ts)
import records from './records.json';
import { broken } from '../../../core/result';
import { nodRecords, type HostKind } from './records';

export const VERSION = 1;
export type When = 'always' | { hour: [number, number]; season?: [number, number] } | { every_s: number; for_s: number } | { once_s: number };
export type Need = [number, number] | string | string[] | boolean;
export interface Nod {
  v: number; id: string; name: string; scale: string; size_m: number;
    on: HostKind[];
    one: boolean;
    rate: number;
  needs: Record<string, Need>; where: string; when: When;
    bands: string[];
  idea: string; parts: string[];
    breaks: string | null;
    guide: string;
    maker: string;
  numbers: Record<string, unknown>;
    vary: Record<string, unknown[]>;
}
export interface Host { address: string; kind: HostKind; facts: Record<string, number | string | boolean> }
export interface Settings { on: boolean; much: number; imaginedLife?: boolean; imaginedPeople?: boolean; people?: boolean }
export const USUAL: Settings = { on: true, much: 1 };

const checked = nodRecords(records);
export const all = (): Nod[] => checked.ok ? checked.value : broken(`Check the host, schedule, needs and variations of '${checked.error.id}'`);

function mix(text: string, seed: number): [number, number] {
  let a = seed | 0, b = (seed ^ 0x5bd1e995) | 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0xcc9e2d51); a = (a << 15) | (a >>> 17); a = (Math.imul(a, 5) + 0xe6546b64) | 0;
    b = Math.imul(b ^ c, 0x1b873593); b = (b << 13) | (b >>> 19); b = (Math.imul(b, 5) + 0x38495ab5) | 0;
  }
  const end = (h: number) => { h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return (h ^ (h >>> 16)) >>> 0; };
  a = end(a ^ text.length); b = end(b ^ a); a = end(a ^ b);
  return [a, b];
}
export function draw(seed: number, ...parts: (string | number)[]): UnitInterval {
  const [a, b] = mix(parts.join('\u0001'), Math.imul(seed, 0x9e3779b1) ^ VERSION);
  return (a * 1048576 + (b >>> 12)) / 4503599627370496;
}

function allowed(n: Nod, s: Settings): boolean {
  if (n.needs.imaginedLife && !s.imaginedLife) return false;
  if (n.needs.imaginedPeople && !(s.imaginedLife && s.imaginedPeople)) return false;
  return !(n.needs.people !== undefined && n.needs.people !== 'any' && !(s.people || s.imaginedPeople));
}
export function fits(n: Nod, h: Host, s: Settings = USUAL): boolean {
  if (!n.on.includes(h.kind) || !allowed(n, s)) return false;
  for (const [k, want] of Object.entries(n.needs)) {
    if (k === 'imaginedLife' || k === 'imaginedPeople') continue;
    const is = h.facts[k];
    if (want === 'any') { if (k === 'life' && (is === undefined || is === 'none')) return false; continue; }
    if (is === undefined) return false;
    if (Array.isArray(want)) {
      if (typeof want[0] === 'number') { if (typeof is !== 'number' || is < want[0] || is > (want[1] as number)) return false; }
      else if (!(want as string[]).includes(String(is))) return false;
    } else if (want === true) { if (!is || is === 'none') return false; }
    else if (is !== want) return false;
  }
  return true;
}

export function nodAt(seed: number, h: Host, list: readonly Nod[], s: Settings = USUAL): Nod | null {
  if (!s.on || !(s.much > 0)) return null;
  let best: Nod | null = null, least = Infinity;
  for (const n of list) {
    if (n.one || !fits(n, h, s)) continue;
    const x = draw(seed, 'nod', n.id, h.address) / n.rate;
    if (x < least || (x === least && best && n.id < best.id)) { best = n; least = x; }
  }
  return least < s.much ? best : null;
}

export const seedOf = (seed: number, n: Nod, address: string): number => Math.floor(draw(seed, 'shape', n.id, address) * 4294967296);

export function home(seed: number, n: Nod, ask: (k: number, r: (what: string) => number) => Host | null, s: Settings = USUAL, tries = 4096): Host | null {
  if (!s.on || !(s.much > 0) || !n.one) return null;
  for (let k = 0; k < tries; k++) { const h = ask(k, w => draw(seed, 'home', n.id, k, w)); if (h && fits(n, h, s)) return h; }
  return null;
}

export function spot(seed: number, n: Nod, address: string, good: (d: readonly [number, number, number]) => boolean, tries = 64): [number, number, number] | null {
  for (let k = 0; k < tries * 8; k++) {
    const d = ['x', 'y', 'z'].map(c => draw(seed, 'spot', n.id, address, k, c) * 2 - 1) as [number, number, number], q = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
    if (q > 1 || q < 0.01) continue;
    const l = Math.sqrt(q), u: [number, number, number] = [d[0] / l, d[1] / l, d[2] / l];
    if (good(u)) return u;
  }
  return null;
}

export interface Moment { t: Seconds; hour?: LocalHour; season?: UnitInterval }
const inside = (x: number, [a, b]: [number, number]) => a <= b ? x >= a && x < b : x >= a || x < b;
const phase = (seed: number, n: Nod, address: string, every: number) => Math.floor(draw(seed, 'phase', n.id, address) * every);
export function open(seed: number, n: Nod, address: string, m: Moment): boolean {
  const w = n.when;
  if (w === 'always') return true;
  if ('hour' in w) return m.hour !== undefined && inside(m.hour, w.hour) && (!w.season || (m.season !== undefined && inside(m.season, w.season)));
  if ('once_s' in w) { const at = onceAt(seed, n, address); return m.t >= at && m.t < at + w.once_s; }
  const x = m.t - phase(seed, n, address, w.every_s), r = x - Math.floor(x / w.every_s) * w.every_s;
  return r < w.for_s;
}
export const onceAt = (seed: number, n: Nod, address: string): number => Math.floor(draw(seed, 'once', n.id, address) * 3155760000);
export function next(seed: number, n: Nod, address: string, t: number): number | null {
  const w = n.when;
  if (w === 'always' || 'hour' in w) return w === 'always' ? t : null;
  if ('once_s' in w) { const at = onceAt(seed, n, address); return t < at + w.once_s ? Math.max(t, at) : null; }
  if (open(seed, n, address, { t })) return t;
  const p = phase(seed, n, address, w.every_s); return p + Math.ceil((t - p) / w.every_s) * w.every_s;
}

export const page = (n: Nod, address: string) => ({ id: `${address}/nod`, name: n.name, truth: 'made' as const, hides: true as const, lines: [{ text: n.guide }], bands: n.bands, size: n.size_m });

export function relative(n: Nod, seed: number): Nod {
  const numbers: Record<string, unknown> = { ...n.numbers };
  for (const [k, v] of Object.entries(n.vary)) {
    const x = draw(seed, 'vary', n.id, k);
    if (v.length === 2 && typeof v[0] === 'number' && typeof v[1] === 'number') {
      const y = v[0] + (v[1] - v[0]) * x;
      numbers[k] = Number.isInteger(v[0]) && Number.isInteger(v[1]) && v[1] - v[0] < 1000 ? Math.round(y) : Number(y.toPrecision(4));
    }
    else numbers[k] = v[Math.floor(x * v.length)];
  }
  return { ...n, id: `${n.id}~${seed}`, numbers };
}
