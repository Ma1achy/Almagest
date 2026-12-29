// The old maker's own text (cloud/nods, photoreal/tools/objects/nods/nods.ts): only where the records come from is changed.
/**
 * Which nod is where, and when. No drawing and no engine code: the engine asks with an address and the plain facts of the thing there.
 *
 * - The same address always gives the same answer, for everybody: chance comes from (world seed, record, address), never from a stream or the order of asking.
 * - Every record draws for itself. A new record changes nothing about the old ones except where both would stand; then the one with the better draw stays.
 * - The dial only adds: what is there at .5 is there at 1. Off means that nothing is asked and nothing changes.
 * Only whole numbers and divisions by a power of two decide, so every machine agrees.
 */
import records from './records.json';

export const VERSION = 1;
export type HostKind = 'void' | 'galaxy' | 'cluster' | 'star' | 'neutron star' | 'black hole' | 'supernova remnant' | 'system' | 'world' | 'small';
export type When = 'always' | { hour: [number, number]; season?: [number, number] } | { every_s: number; for_s: number } | { once_s: number };
export type Need = [number, number] | string | string[] | boolean;
export interface Nod {
  v: number; id: string; name: string; scale: string; size_m: number;
  /** What it can belong to. */ on: HostKind[];
  /** One of a kind in the whole universe; then `rate` is 0. */ one: boolean;
  /** Chance for each fitting host with the dial at 1. */ rate: number;
  needs: Record<string, Need>; where: string; when: When;
  /** Where it can be made out. */ bands: string[];
  idea: string; parts: string[];
  /** The law it openly breaks, or null. */ breaks: string | null;
  /** What the field guide says; no source is ever named there. */ guide: string;
  /** The shared maker that builds it. */ maker: string;
  numbers: Record<string, unknown>;
  /** What a remix may change, and how far. */ vary: Record<string, unknown[]>;
}
/** A thing that could carry a nod: its address as text (a catalogue number does), its kind, and plain facts. */
export interface Host { address: string; kind: HostKind; facts: Record<string, number | string | boolean> }
export interface Settings { /** The one switch. */ on: boolean; /** 0 none .. 1 as designed .. 4 many. */ much: number; imaginedLife?: boolean; imaginedPeople?: boolean; people?: boolean }
export const USUAL: Settings = { on: true, much: 1 };

export const all = (): Nod[] => records as unknown as Nod[];

/** Text and seed to 32 even bits, twice: two lanes of murmur3's mixing. */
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
/** 0 <= x < 1, in steps of 2^-52. */
export function draw(seed: number, ...parts: (string | number)[]): number {
  const [a, b] = mix(parts.join('\u0001'), Math.imul(seed, 0x9e3779b1) ^ VERSION);
  return (a * 1048576 + (b >>> 12)) / 4503599627370496;
}

/** Switches first: what is made by others only stands where others are allowed. */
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

/** The nod of this host, or null. At most one, so that they never crowd. Those of a kind are not found here: see `home`. */
export function nodAt(seed: number, h: Host, list: readonly Nod[], s: Settings = USUAL): Nod | null {
  if (!s.on || !(s.much > 0)) return null;
  let best: Nod | null = null, least = Infinity;
  for (const n of list) {
    if (n.one || !fits(n, h, s)) continue;
    const x = draw(seed, 'nod', n.id, h.address) / n.rate;        // under `much`: it is here
    if (x < least || (x === least && best && n.id < best.id)) { best = n; least = x; }
  }
  return least < s.much ? best : null;
}

/** Numbers for the maker: which shape of it stands here. */
export const seedOf = (seed: number, n: Nod, address: string): number => Math.floor(draw(seed, 'shape', n.id, address) * 4294967296);

/**
 * The one place of a one-of-a-kind. `ask(k, r)` gives the k-th candidate address for the draw r, or null if nothing is there. The first that fits is the home.
 * The universe answers with a galaxy near the middle first, then a star in it, then a body. Everybody walks the same row, so all arrive at the same place.
 */
export function home(seed: number, n: Nod, ask: (k: number, r: (what: string) => number) => Host | null, s: Settings = USUAL, tries = 4096): Host | null {
  if (!s.on || !(s.much > 0) || !n.one) return null;
  for (let k = 0; k < tries; k++) { const h = ask(k, w => draw(seed, 'home', n.id, k, w)); if (h && fits(n, h, s)) return h; }
  return null;
}

/** A place on a body: tries directions in a fixed order until the ground agrees. Null: the nod stays away, rather than stand in the sea. */
export function spot(seed: number, n: Nod, address: string, good: (d: readonly [number, number, number]) => boolean, tries = 64): [number, number, number] | null {
  for (let k = 0; k < tries * 8; k++) {
    // whole-number points in a cube, those in the ball kept; only + * / and a square root
    const d = ['x', 'y', 'z'].map(c => draw(seed, 'spot', n.id, address, k, c) * 2 - 1) as [number, number, number], q = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
    if (q > 1 || q < 0.01) continue;
    const l = Math.sqrt(q), u: [number, number, number] = [d[0] / l, d[1] / l, d[2] / l];
    if (good(u)) return u;
  }
  return null;
}

/** World seconds, and the local hour (0..24) and share of the year where it stands. */
export interface Moment { t: number; hour?: number; season?: number }
const inside = (x: number, [a, b]: [number, number]) => a <= b ? x >= a && x < b : x >= a || x < b;
const phase = (seed: number, n: Nod, address: string, every: number) => Math.floor(draw(seed, 'phase', n.id, address) * every);
/** Is it to be seen now? A formula of the clock alone, so waiting, jumping and running backwards agree. */
export function open(seed: number, n: Nod, address: string, m: Moment): boolean {
  const w = n.when;
  if (w === 'always') return true;
  if ('hour' in w) return m.hour !== undefined && inside(m.hour, w.hour) && (!w.season || (m.season !== undefined && inside(m.season, w.season)));
  if ('once_s' in w) { const at = onceAt(seed, n, address); return m.t >= at && m.t < at + w.once_s; }
  const x = m.t - phase(seed, n, address, w.every_s), r = x - Math.floor(x / w.every_s) * w.every_s;
  return r < w.for_s;
}
/** The one moment of what happens once: within a century of the clock's zero. */
export const onceAt = (seed: number, n: Nod, address: string): number => Math.floor(draw(seed, 'once', n.id, address) * 3155760000);
/** Next opening at or after t, for "go to the next". Hours need the world's own clock and are left to it. */
export function next(seed: number, n: Nod, address: string, t: number): number | null {
  const w = n.when;
  if (w === 'always' || 'hour' in w) return w === 'always' ? t : null;
  if ('once_s' in w) { const at = onceAt(seed, n, address); return t < at + w.once_s ? Math.max(t, at) : null; }
  if (open(seed, n, address, { t })) return t;
  const p = phase(seed, n, address, w.every_s); return p + Math.ceil((t - p) / w.every_s) * w.every_s;
}

/** A page for the field guide: one dry sentence. It hides until found: no empty page, no hint, no count. */
export const page = (n: Nod, address: string) => ({ id: `${address}/nod`, name: n.name, truth: 'made' as const, hides: true as const, lines: [{ text: n.guide }], bands: n.bands, size: n.size_m });

/** A relative of a record: the same idea with other numbers inside its own limits. */
export function relative(n: Nod, seed: number): Nod {
  const numbers: Record<string, unknown> = { ...n.numbers };
  for (const [k, v] of Object.entries(n.vary)) {
    const x = draw(seed, 'vary', n.id, k);
    if (v.length === 2 && typeof v[0] === 'number' && typeof v[1] === 'number') { const y = v[0] + (v[1] - v[0]) * x; numbers[k] = Number.isInteger(v[0]) && Number.isInteger(v[1]) && v[1] - v[0] < 1000 ? Math.round(y) : Number(y.toPrecision(4)); }
    else numbers[k] = v[Math.floor(x * v.length)];
  }
  return { ...n, id: `${n.id}~${seed}`, numbers };
}
