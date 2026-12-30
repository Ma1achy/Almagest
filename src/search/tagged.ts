import { succeeded } from '../core/result';
import type { Answer, AnswerFault } from '../universe/address/faces';
import type { DatedCraft } from './catalogue/craft';
import { noteFault } from '../core/workers/spawn';
import type { Galaxy } from '../universe/census/galaxy';
import { whiteOf } from '../engine/simulate/worlds/light/reflect';
import type { LandName } from '../makers/life/alien/vegetation/needs';
import { galaxyKey, starKey, type StarAt, type Where } from '../names/place/where';
import { NONE, type Common } from '../universe/common';
import type { Address } from '../universe/interface';
import { lifeOn } from './catalogue/lives';
import { EARTH_M } from '../universe/systems/record';
import { groupOf, measureOf, openIn, tagOf, SHIP_TAGS, TAGS, tagsOf, thingsIn, type ThingKind, type Tag, type Thing } from './catalogue/tags';
import type { Finder, Look } from './find/match';
import { vtCellSize } from '../universe/web/lattice';

type Bounds = readonly [least: number, most: number];
type EarthRadii = number;
type Kelvin = number;
type Parsec = number;
type Megaparsec = number;
type WhiteReflectanceRgb = readonly [number, number, number];

export interface Asked {
  tags: readonly { id: string; not?: boolean }[];
  ranges?: Readonly<Record<string, Bounds>>;
}
type Marks = readonly { id: string; may?: true }[];
export interface Facts {
  moons?: number;
  planets?: number;
  suns?: number;
  size?: EarthRadii;
  warmth?: Kelvin;
  land?: LandName;
  colour?: WhiteReflectanceRgb;
}
export interface Found {
  id: string;
  of: ThingKind;
  name: string;
  kind: string;
  distance: Parsec | null;
  where?: Where;
  sight?: string;
  craft?: { kind: 'space-station' | 'space-ship'; seed: number };
  tags: Marks;
  may?: readonly string[];
  facts: Facts;
}
export interface Reach {
  stars: number;
  pc: Parsec;
  whole: Parsec;
  galaxies: number;
  mpc: Megaparsec;
  done: boolean;
}
export interface Open {
  total: number;
  tags: { id: string; count: number }[];
  without: { id: string; count: number }[];
  more: boolean;
}

function sorted(q: Asked): { on: Map<string, string[]>; off: string[] } {
  const on = new Map<string, string[]>(), off: string[] = [];
  for (const { id, not } of q.tags) { const t = tagOf(id); if (!t) continue; if (not) off.push(id); else on.set(groupOf(t), [...on.get(groupOf(t)) ?? [], id]); } return { on, off };
}
const passing = (s: ReturnType<typeof sorted>, has: ReadonlySet<string>) => !s.off.some(id => has.has(id)) && [...s.on.values()].every(l => l.some(id => has.has(id)));
const measured = (q: Asked, x: Thing) => Object.entries(q.ranges ?? {}).every(([id, [least, most]]) => { if (id === 'distance') return true; const v = measureOf(id)?.read(x) ?? null; return v !== null && v >= least && v <= most; });
export const answers = (q: Asked, x: Thing, marks: Marks = tagsOf(x)): boolean => passing(sorted(q), new Set(marks.map(m => m.id))) && measured(q, x);
export function sortsFor(q: Asked): ReadonlySet<ThingKind> {
  const { on } = sorted(q), all: ThingKind[] = ['galaxy', 'nebula', 'system', 'star', 'world', 'comet', 'craft'], numbers = Object.keys(q.ranges ?? {}).flatMap(id => measureOf(id) ?? []);
  return new Set(all.filter(of => [...on.values()].every(l => l.some(id => tagOf(id)!.of.includes(of))) && numbers.every(m => m.of.includes(of))));
}

const many = (w: string) => w === 'galaxy' || w.endsWith(' galaxy') ? `${w.slice(0, -1)}(?:y|ies)` : w.endsWith('dwarf') ? `${w.slice(0, -1)}(?:f|fs|ves)` : w.endsWith('s') ? w : `${w}s?`;
const said: readonly (readonly [RegExp, string])[] = [...TAGS, ...SHIP_TAGS].flatMap(t => [t.word.toLowerCase(), ...t.also ?? []].map(w => [w.replace(/-/g, ' '), t.id] as const)).sort((a, b) => b[0].length - a[0].length).map(([w, id]) => [new RegExp(` (not |no |without )?${many(w)} `), id]);
const places: readonly (readonly [RegExp, string])[] = ['ground', 'town', 'species', 'people', 'sea', 'storm'].map(word => [new RegExp(` (not |no |without )?${many(word)} `), word]);
export const TAG_WORDS: ReadonlySet<string> = new Set(TAGS.flatMap(t => [t.word, ...t.also ?? []]).flatMap(w => w.toLowerCase().split(/[ -]/)));
export function readTags(text: string, local = false): { tags: { id: string; not?: true }[]; rest: string } {
  let t = ` ${text.slice(0, 200).toLowerCase().replace(/[°,;?!-]/g, ' ').replace(/\s+/g, ' ')} `; const found: { id: string; not?: true; at: number }[] = [];
  for (const [r, id] of local ? [...places, ...said] : said) { const m = r.exec(t); if (!m || found.some(f => f.id === id)) continue; found.push({ id, ...m[1] && { not: true as const }, at: m.index }); t = `${t.slice(0, m.index)} ${' '.repeat(Math.max(0, m[0].length - 2))} ${t.slice(m.index + m[0].length)}`; }
  t = t.replace(/\s+/g, ' '); if (found.length) for (let i = 0; i < 8; i++) { const was = t; t = t.replace(/ (?:the|a|an|find|show|me|any|all|with|to|my|of|here|in|is|are|and|that|which|has|have) /, ' '); if (was === t) break; }
  return { tags: found.sort((a, b) => a.at - b.at).map(({ id, not }) => ({ id, ...not && { not } })), rest: t.trim() };
}

export type Rings = (l: Look, k: number) => Promise<StarAt[] | null>;
const RING = vtCellSize(15), SYSTEM: readonly ThingKind[] = ['system', 'star', 'world', 'comet', 'craft'];
const STARS = 40, GALAXIES = 10, NEAR_STARS = 300, NEAR_GALAXIES = 120, FARTHEST = 64;
interface Seen { x: Thing; marks: Marks; has: ReadonlySet<string> }
const seen = (x: Thing): Seen => { const marks = tagsOf(x); return { x, marks, has: new Set(marks.map(m => m.id)) }; };
export type ReadCraft = (look: Look, star: StarAt) => Promise<Answer<DatedCraft>>;
export type MissingCraft = { readonly fault: AnswerFault };
type SearchStep = Found | Reach | MissingCraft | null;
const readsCraft = (q: Asked) => q.tags.some(({ id }) => tagOf(id)?.need === 'peoples');
export const asksForShips = (id: string): boolean => id === 'ships' || SHIP_TAGS.some(tag => tag.id === id);

export class Tagged {
  constructor(private readonly f: Finder, private readonly readCraft?: ReadCraft) {}
  private get how(): Common { return this.f.look?.how ?? NONE; }
  private *nebulae(): Generator<{ s: Seen; pc: number }> {
    const l = this.f.look, all = (l?.sights ?? []).map(sight => ({ sight, pc: Math.hypot(...sight.at.map((x, i) => x - l!.at[i]!)) * l!.unitPc })).sort((a, b) => a.pc - b.pc || (a.sight.id < b.sight.id ? -1 : 1));
    for (const { sight, pc } of all) yield { s: seen({ of: 'nebula', sight }), pc };
  }
  private async craft(l: Look, star: StarAt, wanted: boolean): Promise<Answer<DatedCraft | undefined>> {
    return wanted && this.how.peoples > 0 && this.readCraft ? this.readCraft(l, star) : succeeded(undefined);
  }
  private async *stars(wants: ReadonlySet<ThingKind>, wanted: boolean): AsyncGenerator<{ all: Seen[]; pc: number; where: Where } | MissingCraft> {
    const l = this.f.look;
    if (!l) return;
    const how = this.how;
    for (const star of this.f.atHand()) {
      const works = await this.craft(l, star, wanted);
      if (!works.ok) { yield { fault: works.error }; continue; }
      const system = works.value?.system ?? this.f.system(star);
      const all = thingsIn(system, how, works.value?.craft).filter(thing => wants.has(thing.of)).map(seen);
      yield { all, pc: this.f.away(star), where: { galaxy: l.galaxy, star } };
    }
  }
  private *galaxies(): Generator<{ s: Seen; mpc: number; at: Address }> {
    const from = this.f.look?.place, done = new Set<string>(); if (!from || !this.f.sky) return;
    for (let r = 2; r <= FARTHEST; r *= 2) for (const { address, d } of this.f.haloes(from, r, r <= 4 ? 1e10 : r <= 16 ? 1e11 : 1e12)) { const k = JSON.stringify(address); if (done.has(k)) continue; done.add(k);
      const record = this.f.sky.recordNow(address, this.f.now.eta);
      if (!record.ok) { noteFault(record.error.message, k); continue; }
      yield { s: seen({ of: 'galaxy', galaxy: record.value.galaxy as Galaxy }), mpc: d, at: address }; }
  }
  private reach: Reach = { stars: 0, pc: 0, whole: 0, galaxies: 0, mpc: 0, done: false }; private readonly asked = new Set<string>();
  inside(q: Asked): boolean { const w = sortsFor(q), { on, off } = sorted(q); return (on.size > 0 || off.length > 0 || Object.keys(q.ranges ?? {}).some(measureOf)) && SYSTEM.some(o => w.has(o)); }
  async *find(q: Asked, more = false): AsyncGenerator<SearchStep> {
    const wants = sortsFor(q), s = sorted(q), reach = this.reach = { stars: 0, pc: 0, whole: 0, galaxies: 0, mpc: 0, done: false }, [least, most] = q.ranges?.distance ?? [0, Infinity], fits = (x: Seen, pc: number) => pc >= least && pc <= most && passing(s, x.has) && measured(q, x.x), may = (x: Seen) => { const l = x.marks.filter(m => m.may && q.tags.some(t => t.id === m.id)).map(m => m.id); return l.length ? { may: l } : {}; };
    if (![...s.on.values()].flat().length && !s.off.length && !Object.keys(q.ranges ?? {}).length) { yield { ...reach, done: true }; return; }
    if (wants.has('nebula')) for (const { s: x, pc } of this.nebulae()) if (fits(x, pc) && x.x.of === 'nebula') yield { id: `sight/${x.x.sight.id}`, of: 'nebula', name: x.x.sight.name, kind: x.x.sight.kind, distance: pc, sight: x.x.sight.id, tags: x.marks, ...may(x), facts: {} };
    const inside = SYSTEM.some(o => wants.has(o)), stars = inside ? this.stars(wants, readsCraft(q)) : null, galaxies = wants.has('galaxy') ? this.galaxies() : null;
    let starsLeft = !!stars, galaxiesLeft = !!galaxies;
    while (starsLeft || galaxiesLeft) {
      for (let i = 0; starsLeft && i < STARS; i++) {
        const n = await stars!.next();
        if (n.done) { starsLeft = false; break; }
        if ('fault' in n.value) { yield n.value; continue; }
        if (n.value.pc > most) { starsLeft = false; break; }
        const { all, pc, where } = n.value; reach.stars++; reach.pc = pc; this.asked.add(starKey(where.star!));
        for (const x of all) if (fits(x, pc)) { const h = this.hit(x, where, pc); if (h) yield { ...h, ...may(x) }; }
        yield null;
      }
      for (let i = 0; galaxiesLeft && i < GALAXIES; i++) {
        const n = galaxies!.next(); if (n.done || n.value.mpc * 1e6 > most) { galaxiesLeft = false; break; } const { s: x, mpc, at } = n.value; reach.galaxies++; reach.mpc = mpc;
        if (fits(x, mpc * 1e6)) { const h = this.f.about({ galaxy: at }); if (h) yield { id: `galaxy/${JSON.stringify(at)}`, of: 'galaxy', name: h.name, kind: h.kind, distance: h.distance, where: h.where, tags: x.marks, ...may(x), facts: {} }; }
        yield null;
      }
      yield { ...reach, done: !starsLeft && !galaxiesLeft && !more };
    }
    if (!stars && !galaxies) yield { ...reach, done: true };
  }
  async *ring(q: Asked, stars: readonly StarAt[], k: number): AsyncGenerator<SearchStep> {
    const l = this.f.look; if (!l) return; const wants = sortsFor(q), s = sorted(q), [least, most] = q.ranges?.distance ?? [0, Infinity], r = this.reach; let n = 0;
    for (const star of stars) {
      const key = starKey(star); if (this.asked.has(key)) continue; this.asked.add(key); const pc = this.f.away(star); if (pc > most) break; r.stars++; r.pc = Math.max(r.pc, pc);
      if (pc >= least) {
        const works = await this.craft(l, star, readsCraft(q));
        if (!works.ok) { yield { fault: works.error }; continue; }
        for (const y of thingsIn(works.value?.system ?? this.f.system(star), this.how, works.value?.craft)) {
          if (!wants.has(y.of)) continue;
          const x = seen(y);
          if (!passing(s, x.has) || !measured(q, y)) continue;
          const hit = this.hit(x, { galaxy: l.galaxy, star }, pc);
          const may = x.marks.filter(m => m.may && q.tags.some(t => t.id === m.id)).map(m => m.id);
          if (hit) yield { ...hit, ...may.length && { may } };
        }
      }
      yield ++n % STARS ? null : { ...r };
    }
    r.whole = k * RING * l.unitPc; yield { ...r, done: r.whole > most };
  }
  private hit({ x, marks }: Seen, at: Where, pc: number): Found | null {
    if (!('system' in x)) return null;
    const { system: s } = x;
    const b = 'body' in x ? x.body : s.bodies[0]!;
    const where: Where = x.of === 'system' ? at : { ...at, body: b.id };
    if (x.of === 'craft') return {
      id: x.craft.station.record.address, of: 'craft', name: x.craft.station.record.name, kind: 'station',
      distance: pc, where, craft: { kind: x.craft.kind, seed: x.craft.seed }, tags: marks, facts: {},
    };
    const h = this.f.about(where);
    if (!h) return null;
    const land = x.of === 'world' ? lifeOn(s, b, x.how)?.land : undefined, moons = s.bodies.filter(m => m.kind === 'moon' && m.about === b.id).length;
    const facts: Facts = x.of === 'world' ? { ...moons && { moons }, size: Number((b.radius / EARTH_M).toPrecision(2)), warmth: Math.round(b.warmth), ...land && { land }, colour: whiteOf(b) } : x.of === 'system' ? { suns: s.bodies.filter(m => m.kind === 'star').length, planets: s.bodies.filter(m => m.kind === 'planet').length } : {};
    const id = `${galaxyKey(at.galaxy)}/${starKey(at.star!)}/${x.of === 'system' ? '' : b.id}`;
    return { id, of: x.of, name: h.name, kind: x.of === 'system' ? 'star system' : h.kind, distance: pc, where, tags: marks, facts };
  }
  async *open(q: Asked): AsyncGenerator<MissingCraft | null, Open> {
    const all: Seen[] = [], every: ReadonlySet<ThingKind> = new Set(['system', 'star', 'world', 'comet', 'craft']), [least, most] = q.ranges?.distance ?? [0, Infinity], ok = (pc: number) => pc >= least && pc <= most; let n = 0, more = false;
    for (const { s, pc } of this.nebulae()) if (ok(pc)) all.push(s);
    for await (const row of this.stars(every, readsCraft(q))) {
      if (n++ >= NEAR_STARS) { more = true; break; }
      if ('fault' in row) { yield row; continue; }
      if (ok(row.pc)) all.push(...row.all);
      yield null;
    }
    n = 0; for (const { s, mpc } of this.galaxies()) { if (n++ >= NEAR_GALAXIES) { more = true; break; } if (ok(mpc * 1e6)) all.push(s); yield null; }
    const right = all.filter(x => measured(q, x.x)), count = (asked: Asked, has?: string) => { const s = sorted(asked); return right.reduce((k, x) => k + Number((!has || x.has.has(has)) && passing(s, x.has)), 0); }, chosen = new Set(q.tags.map(t => t.id));
    const rest = TAGS.filter((t: Tag) => !chosen.has(t.id) && openIn(t, this.how)).map(t => ({ id: t.id, count: count({ ...q, tags: [...q.tags, { id: t.id }] }, t.id) })).filter(t => t.count);
    return { total: count(q), tags: rest, without: q.tags.map(({ id }) => ({ id, count: count({ ...q, tags: q.tags.filter(t => t.id !== id) }) })), more };
  }
}
