/**
 * What has grown of a region (grown.ts) in few bytes, both ways by one text. Every value goes through a coder that learns, for each field of each record apart, how large its numbers are;
 * most are told as what differs from what is expected: a corner of a plot from that of the plot before it, a point of a line from the way the line runs. Lengths in millimetres.
 */
import type { P2 } from '../settlements/land/geo.ts';
import { area, centre } from '../settlements/land/geo.ts';
import type { Grown } from './grown';

const TOP = 2 ** 24, ONE = 4096, CLASSES = 42;
type Step = (p: Uint16Array | null, i: number, bit: number) => number;
/** A field that is written or read: its value goes in and comes out; when reading what goes in is not looked at. */
type Field<T> = (step: Step, v: T) => T;
const fresh = (n: number) => new Uint16Array(n).fill(ONE / 2);
/** Whole numbers, small ones in few bits; `last`: how large the one before was. */
function whole(): Field<number> {
  const size = fresh(5 * CLASSES), sign = fresh(3), high = fresh(CLASSES * 4), room = [0, 1, 2, 2, 3, 3, 3, 3, 3, 4]; let last = 0, was = 0;
  return (step, v) => {
    const a = Math.abs(v), row = room[Math.min(last, 9)]!, c = a ? Math.floor(Math.log2(a)) + 1 : 0; let k = 0;
    while (k < CLASSES - 1 && step(size, row * CLASSES + k, c > k ? 1 : 0)) k++;
    last = k; if (!k) return 0;
    let r = 1; for (let b = k - 2; b >= 0; b--) { const deep = k - 2 - b; r = 2 * r + step(deep < 2 ? high : null, 4 * k + (deep ? 1 + (r & 1) : 0), Math.floor(a / 2 ** b) & 1); }
    const s = step(sign, was, v < 0 ? 1 : 0); was = s + 1; return s ? -r : r;
  };
}
/** A number to `per` steps of one, told from the one before it. */
const num = (per = 1): Field<number> => { const f = whole(); let had = 0; return (step, v) => { had += f(step, Math.round((v ?? 0) * per) - had); return had / per; }; };
/** The same without the one before. */
const own = (per = 1): Field<number> => { const f = whole(); return (step, v) => f(step, Math.round((v ?? 0) * per)) / per; };
const yes = (): Field<boolean> => { const f = whole(); return (step, v) => !!f(step, v ? 1 : 0); };
/** Words, each spelt once; most stand near where the last one stood. */
const word = (): Field<string> => {
  const at = whole(), long = whole(), sign = fresh(256), list: string[] = [], of = new Map<string, number>(); let had = 0;
  return (step, v) => {
    const n = at(step, (of.get(v) ?? list.length) - had) + had; had = n; if (n < list.length) return list[n]!;
    const l = long(step, v?.length ?? 0); let s = ''; for (let i = 0; i < l; i++) { let c = 1; for (let b = 7; b >= 0; b--) c = 2 * c + step(sign, c, (v?.charCodeAt(i) ?? 0) >> b & 1); s += String.fromCharCode(c & 255); }
    of.set(s, list.length); list.push(s); return s;
  };
};
const list = <T>(one: Field<T>): Field<T[]> => { const n = whole(); let had = 0; return (step, v) => { had += n(step, (v?.length ?? 0) - had); const o: T[] = []; for (let i = 0; i < had; i++) o.push(one(step, v?.[i] as T)); return o; }; };
const record = <T extends object>(fields: { [K in keyof T]?: Field<T[K]> }): Field<T> => { const all = Object.entries(fields) as [keyof T, Field<unknown>][]; return (step, v) => { const o = {} as T; for (const [k, f] of all) o[k] = f(step, v?.[k]) as T[keyof T]; return o; }; };
const maybe = <T>(one: Field<T>): Field<T | null> => { const f = yes(); return (step, v) => f(step, v != null) ? one(step, v as T) : null; };
/** Points in the plane. `plot`: a ring like the one before it; else a line that runs on. */
function points(per: number, plot: boolean): Field<P2[]> {
  const n = whole(), first = [whole(), whole()], next = [0, 1, 2, 3].map(() => [whole(), whole()]); let had = 0, start: P2 = [0, 0], edge: P2[] = [];
  return (step, v) => {
    had += n(step, (v?.length ?? 0) - had); const q: P2[] = [];
    for (let i = 0; i < had; i++) {
      const p = v?.[i], guess = (c: 0 | 1) => !i ? start[c] : plot ? i === 3 && had === 4 ? q[0]![c] + q[2]![c] - q[1]![c] : q[i - 1]![c] + (edge[i]?.[c] ?? 0) : i > 1 ? 2 * q[i - 1]![c] - q[i - 2]![c] : q[0]![c], f = i ? next[plot ? Math.min(i - 1, 3) : i > 1 ? 1 : 0]! : first;
      q.push(([0, 1] as const).map(c => { const g = guess(c); return g + f[c]!(step, (p ? Math.round(p[c] * per) : 0) - g); }) as unknown as P2);
    }
    if (had) { start = q[0]!; edge = q.map((p, i) => i ? [p[0] - q[i - 1]![0], p[1] - q[i - 1]![1]] : [0, 0]); }
    return q.map(p => [p[0] / per, p[1] / per]);
  };
}
/** Rings that share their borders: from a corner that is known one mostly goes on to where another ring goes from it. All rings of one field of this kind know each other's corners. */
function borders(per: number): Field<P2[]> {
  const n = whole(), way = whole(), first = [whole(), whole()], next = [whole(), whole()], after = new Map<string, P2[]>(), key = (p: P2) => `${p[0]},${p[1]}`; let had = 0, start: P2 = [0, 0];
  const join = (a: P2, b: P2) => { const k = key(a), l = after.get(k); if (!l) after.set(k, [b]); else if (!l.some(q => q[0] === b[0] && q[1] === b[1])) l.push(b); };
  return (step, v) => {
    had += n(step, (v?.length ?? 0) - had); const q: P2[] = [], V = v?.map(p => p.map(x => Math.round(x * per)) as unknown as P2);
    for (let i = 0; i < had; i++) {
      const p = V?.[i], from = q[i - 1], back = q[i - 2], ways = from ? (after.get(key(from)) ?? []).filter(o => !back || o[0] !== back[0] || o[1] !== back[1]) : [];
      if (ways.length) { const at = way(step, p ? ways.findIndex(o => o[0] === p[0] && o[1] === p[1]) + 1 : 0); if (at) { q.push(ways[at - 1]!); continue; } }
      const f = from ? next : first, g: P2 = !from ? start : back ? [2 * from[0] - back[0], 2 * from[1] - back[1]] : from; q.push(([0, 1] as const).map(c => g[c] + f[c]!(step, (p ? p[c] : 0) - g[c])) as unknown as P2);
    }
    if (had) start = q[0]!; q.forEach((p, i) => { const o = q[(i + 1) % had]!; join(p, o); join(o, p); }); return q.map(p => [p[0] / per, p[1] / per]);
  };
}
/** Steps of a metre that the kept files are written in: at a hundred, twigs and edges near an eye fell otherwise than their maker had them. */
export const STEPS = 1000;
/** The same while a region's fields are made. */
let LENGTH = STEPS;
/** Heights or the like along a line, each from the one before, the first by itself. */
const along = (per: number): Field<number[]> => { const n = whole(), first = whole(), next = whole(); let had = 0; return (step, v) => { had += n(step, (v?.length ?? 0) - had); const o: number[] = []; let q = 0; for (let i = 0; i < had; i++) { q += (i ? next : first)(step, Math.round((v?.[i] ?? 0) * per) - q); o.push(q / per); } return o; }; };
const at = (): Field<P2> => { const x = num(LENGTH), y = num(LENGTH); return (step, v) => [x(step, v?.[0] as number), y(step, v?.[1] as number)]; };
/** A line with a height at each point. */
const deck = (): Field<[number, number, number][]> => { const l = points(LENGTH, false), z = along(LENGTH); return (step, v) => { const p = l(step, v?.map(q => [q[0], q[1]]) as P2[]), h = z(step, v?.map(q => q[2]) as number[]); return p.map((q, i) => [q[0], q[1], h[i]!]); }; };
const table = (): Field<Record<string, number>> => { const f = list(record<{ k: string; v: number }>({ k: word(), v: own(1000) })); return (step, v) => Object.fromEntries(f(step, Object.entries(v ?? {}).map(([k, x]) => ({ k, v: x }))).map(e => [e.k, e.v])); };

type Of<K extends keyof Grown> = NonNullable<Grown[K]> extends (infer T)[] ? T : never;
const FINE = 1e4;
function region(per: number): Field<Grown> {
  LENGTH = per;
  const ring_ = borders(LENGTH), about = [own(LENGTH), own(LENGTH)], large = own(FINE);
  const piece = (deep: boolean): Field<Of<'pieces'>> => {
    const f = record<Of<'pieces'>>({ id: num(), parish: num(), kind: word(), slope: own(FINE), dir: num(FINE), h: num(LENGTH), soil: num(FINE), far: num(10), cleared: num(), hedged: num(), planned: yes(), group: num() } as never), in_ = deep ? null : list(piece(true));
    return (step, v) => {
      const ring = ring_(step, v?.ring), m = ring.length > 2 ? centre(ring) : [0, 0] as P2, ha = Math.abs(area(ring)) / 1e4, o = f(step, v); o.ring = ring;
      // Mostly its own middle and its own size.
      o.c = [0, 1].map(c => m[c]! + about[c]!(step, (v?.c[c] ?? 0) - m[c]!)) as unknown as P2; o.ha = ha + large(step, (v?.ha ?? 0) - ha); o.closes = in_ ? in_(step, v?.closes) : []; return o;
    };
  };
  const work = () => record<Of<'works'>>({ id: word(), kind: word(), way: word(), mover: word(), line: deck(), width: num(LENGTH), clear: num(LENGTH), under: along(LENGTH), year: num(), repair: num(FINE), why: word(), need: table() } as never);
  const lot = record<Of<'lots'>>({ ring: points(LENGTH, true), front: list(own()), way: word(), use: word(), year: num(), wealth: num(FINE), storeys: num(FINE), closed: yes(), bodies: num(FINE), price: num(1000), place: num(), plan: word(), id: num(), gone: num() } as never), ring = () => points(LENGTH, true), line = () => points(LENGTH, false);
  return record<Grown>({
    streams: list(record<Of<'streams'>>({ id: word(), pts: line(), w: along(1000), z: along(LENGTH), a: own(1000), size: num() })),
    ways: list(record<Of<'ways'>>({ id: word(), kind: word(), mover: word(), pts: line(), z: along(LENGTH), use: along(1000), width: num(LENGTH), year: num(), from: word(), to: word(), why: word() } as never)),
    works: list(work()), pieces: list(piece(false)),
    places: list(record<Of<'places'>>({ id: word(), at: at(), cell: num(), founded: num(), worth: table(), why: word(), land: own(FINE), rank: num(), port: yes() } as never)), markets: list(num()),
    lots: list((step: Step, v: Of<'lots'>) => { const o = lot(step, v); o.c = centre(o.ring); return o; }),
    streets: list(record<Of<'streets'>>({ line: line(), width: num(LENGTH), year: num(), place: num(), id: word() })), walls: list(record<Of<'walls'>>({ ring: ring(), year: num(), gone: num(), place: num() })), greens: list(record<Of<'greens'>>({ ring: ring(), year: num(), use: word(), place: num() } as never)),
    taken: list((n => (step, v) => [n[0]!(step, v?.[0]), n[1]!(step, v?.[1])])([num(), num()]) as Field<[number, number]>), fill: list(record<Of<'fill'>>({ ring: ring(), year: num() })), yards: list(record<Of<'yards'>>({ ring: ring(), kind: word(), year: num(), place: num() } as never)),
    coast: maybe(record<NonNullable<Grown['coast']>>({ lane: line(), buoys: list(record({ at: at(), side: num(), depth: num(LENGTH), why: word() } as never)), berths: list(record({ at: at(), turn: num(FINE), size: num(LENGTH), year: num(), gone: num(), place: num() } as never)), lights: list(record({ at: at(), ground: num(LENGTH), high: num(LENGTH), range: num(1000), year: num(), why: word() } as never)), arms: list(work()), quays: list(record({ line: line(), year: num(), gone: num(), place: num() } as never)), shore: list(line()) } as never)),
  } as never);
}
const RATE = 5;
/** `per`: steps of a metre that the file was written in. */
export function untold(bytes: Uint8Array, per = STEPS): Grown {
  let at = 0, range = 0xffffffff, code = 0; const next = () => bytes[at++] ?? 0; for (let i = 0; i < 4; i++) code = (code * 256 + next()) >>> 0;
  return region(per)((p, i) => {
    let bit: number;
    if (!p) { range = range >>> 1; bit = code >= range ? 1 : 0; if (bit) code -= range; }
    else { const cut = (range >>> 12) * p[i]!; if (code < cut) { range = cut; p[i]! += (ONE - p[i]!) >> RATE; bit = 0; } else { code -= cut; range -= cut; p[i]! -= p[i]! >> RATE; bit = 1; } }
    while (range < TOP) { range = (range * 256) >>> 0; code = ((code * 256) >>> 0) + next(); }
    return bit;
  }, undefined as never);
}
/** For the tool that writes such files. */
export function told(k: Grown, per = STEPS): Uint8Array {
  let out = new Uint8Array(1 << 20), n = 0, low = 0, range = 0xffffffff, cache = 0, held = 1;
  const put = (b: number) => { if (n === out.length) { const o = new Uint8Array(2 * n); o.set(out); out = o; } out[n++] = b; }, shift = () => { if (low < 0xff000000 || low > 0xffffffff) { const carry = low > 0xffffffff ? 1 : 0; let c = cache; do { put(c + carry & 255); c = 255; } while (--held); cache = Math.floor(low / TOP) & 255; } held++; low = low % TOP * 256; };
  region(per)((p, i, bit) => {
    if (!p) { range = range >>> 1; if (bit) low += range; }
    else { const cut = (range >>> 12) * p[i]!; if (!bit) { range = cut; p[i]! += (ONE - p[i]!) >> RATE; } else { low += cut; range -= cut; p[i]! -= p[i]! >> RATE; } }
    while (range < TOP) { range = (range * 256) >>> 0; shift(); }
    return bit;
  }, k);
  for (let i = 0; i < 5; i++) shift(); return out.slice(1, n);
}
