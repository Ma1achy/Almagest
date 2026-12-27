/**
 * The search behind the tags (universe/catalogue/tags.ts): outwards from where one is, star by star and galaxy by galaxy, each thing asked by itself. It says how far it has looked and goes on until it is stopped or has enough.
 * The same place of the same universe gives the same things in the same order. Tags that answer the same question widen, all others narrow (tags.ts `groupOf`), one with `not` always takes away.
 */
import type { Galaxy } from '../universe/census/galaxy';
import { whiteOf } from '../engine/worlds/light/reflect';
import type { LandName } from '../makers/alien/wild/needs';
import { galaxyKey, starKey, type StarAt, type Where } from '../names/place/where';
import { NONE, type Common } from '../universe/common';
import type { Address } from '../universe/interface';
import { lifeOn } from '../universe/catalogue/lives';
import { EARTH_M } from '../universe/systems/record';
import { groupOf, measureOf, openIn, tagOf, TAGS, tagsOf, thingsIn, type Of, type Tag, type Thing } from '../universe/catalogue/tags';
import type { Finder, Look } from './find';
import { vtCellSize } from '../universe/web/lattice';

export interface Asked { tags: readonly { id: string; not?: boolean }[]; /** By measure, or `distance` in pc: least and most. */ ranges?: Readonly<Record<string, readonly [number, number]>> }
type Marks = readonly { id: string; may?: true }[];
/** To tell neighbours apart: size in Earths, warmth in K. `colour`: what the ball sends back of white light at 610, 550 and 465 nm, as it is drawn from afar. */
export interface Facts { moons?: number; planets?: number; suns?: number; size?: number; warmth?: number; land?: LandName; colour?: readonly [number, number, number] }
export interface Found { id: string; of: Of; name: string; kind: string; /** pc from the eye. */ distance: number | null; /** Where to go; of a craft the world it goes round. A nebula has `sight`, the id it was handed over with. */ where?: Where; sight?: string; craft?: { kind: 'space-station' | 'space-ship'; seed: number }; tags: Marks; /** Tags asked for of which only its map can be sure. */ may?: readonly string[]; facts: Facts }
/** How far it has looked. `pc`: the farthest star; `whole`: all stars nearer than this, pc, 0 while it is among those of the picture. */
export interface Reach { stars: number; pc: number; whole: number; galaxies: number; mpc: number; done: boolean }
export interface Open { /** Things found, and what each tag that is not on yet would show with it. */ total: number; tags: { id: string; count: number }[]; /** With one of the chosen left out: to say which of them leaves nothing. */ without: { id: string; count: number }[]; /** More may lie beyond what was looked at: counts are at least. */ more: boolean }

// ---------------------------------------------------------------- one thing
/** The tags a question names, by what they ask, and those it shuts out. Unknown ones are nothing. */
function sorted(q: Asked): { on: Map<string, string[]>; off: string[] } {
  const on = new Map<string, string[]>(), off: string[] = [];
  for (const { id, not } of q.tags) { const t = tagOf(id); if (!t) continue; if (not) off.push(id); else on.set(groupOf(t), [...on.get(groupOf(t)) ?? [], id]); } return { on, off };
}
const passing = (s: ReturnType<typeof sorted>, has: ReadonlySet<string>) => !s.off.some(id => has.has(id)) && [...s.on.values()].every(l => l.some(id => has.has(id)));
const measured = (q: Asked, x: Thing) => Object.entries(q.ranges ?? {}).every(([id, [least, most]]) => { if (id === 'distance') return true; const v = measureOf(id)?.read(x) ?? null; return v !== null && v >= least && v <= most; });
/** Whether one thing answers to a question; how far it is, is for the search to ask. */
export const answers = (q: Asked, x: Thing, marks: Marks = tagsOf(x)): boolean => passing(sorted(q), new Set(marks.map(m => m.id))) && measured(q, x);
/** Which sorts of things can answer at all: nobody need look at the others. */
export function sortsFor(q: Asked): ReadonlySet<Of> {
  const { on } = sorted(q), all: Of[] = ['galaxy', 'nebula', 'system', 'star', 'world', 'comet', 'craft'], numbers = Object.keys(q.ranges ?? {}).flatMap(id => measureOf(id) ?? []);
  return new Set(all.filter(of => [...on.values()].every(l => l.some(id => tagOf(id)!.of.includes(of))) && numbers.every(m => m.of.includes(of))));
}

// ---------------------------------------------------------------- what was typed
const many = (w: string) => w === 'galaxy' || w.endsWith(' galaxy') ? `${w.slice(0, -1)}(?:y|ies)` : w.endsWith('dwarf') ? `${w.slice(0, -1)}(?:f|fs|ves)` : w.endsWith('s') ? w : `${w}s?`;
const said: readonly (readonly [RegExp, string])[] = TAGS.flatMap(t => [t.word.toLowerCase(), ...t.also ?? []].map(w => [w.replace(/-/g, ' '), t.id] as const)).sort((a, b) => b[0].length - a[0].length).map(([w, id]) => [new RegExp(` (not |no |without )?${many(w)} `), id]);
/** All words of all tags: for whoever mends what was nearly typed right. */
export const TAG_WORDS: ReadonlySet<string> = new Set(TAGS.flatMap(t => [t.word, ...t.also ?? []]).flatMap(w => w.toLowerCase().split(/[ -]/)));
/** Tags in a text, longest words first; `rest`: what is left, to look for as a name. "No air" is a tag of its own and not a no. */
export function readTags(text: string): { tags: { id: string; not?: true }[]; rest: string } {
  let t = ` ${text.slice(0, 200).toLowerCase().replace(/[°,;?!-]/g, ' ').replace(/\s+/g, ' ')} `; const found: { id: string; not?: true; at: number }[] = [];
  for (const [r, id] of said) { const m = r.exec(t); if (!m || found.some(f => f.id === id)) continue; found.push({ id, ...m[1] && { not: true as const }, at: m.index }); t = `${t.slice(0, m.index)} ${' '.repeat(Math.max(0, m[0].length - 2))} ${t.slice(m.index + m[0].length)}`; }
  t = t.replace(/\s+/g, ' '); if (found.length) for (let i = 0; i < 8; i++) { const was = t; t = t.replace(/ (?:the|a|an|find|show|me|any|all|with|to|my|of|here|in|is|are|and|that|which|has|have) /, ' '); if (was === t) break; }
  return { tags: found.sort((a, b) => a.at - b.at).map(({ id, not }) => ({ id, ...not && { not } })), rest: t.trim() };
}

// ---------------------------------------------------------------- the search
/** Rings of stars round where one is, whether they are in the picture or not (far.ts `FarStars.ring`). Null where there are none to be had. */
export type Rings = (l: Look, k: number) => Promise<StarAt[] | null>;
/** Width of the smallest cells of the star field, scene units (far.ts): within `k` of them all stars have been asked for once the rings up to `k` have. */
const RING = vtCellSize(15), SYSTEM: readonly Of[] = ['system', 'star', 'world', 'comet', 'craft'];
/** Stars and galaxies looked at in one go, and nearest ones that counts are taken from. */
const STARS = 40, GALAXIES = 10, NEAR_STARS = 300, NEAR_GALAXIES = 120, FARTHEST = 64;
interface Seen { x: Thing; marks: Marks; has: ReadonlySet<string> }
const seen = (x: Thing): Seen => { const marks = tagsOf(x); return { x, marks, has: new Set(marks.map(m => m.id)) }; };
export class Tagged {
  constructor(private readonly f: Finder) {}
  private get how(): Common { return this.f.look?.how ?? NONE; }
  private *nebulae(): Generator<{ s: Seen; pc: number }> {
    const l = this.f.look, all = (l?.sights ?? []).map(sight => ({ sight, pc: Math.hypot(...sight.at.map((x, i) => x - l!.at[i]!)) * l!.unitPc })).sort((a, b) => a.pc - b.pc || (a.sight.id < b.sight.id ? -1 : 1));
    for (const { sight, pc } of all) yield { s: seen({ of: 'nebula', sight }), pc };
  }
  /** Every star at hand, the nearest first, with all that is in its system. */
  private *stars(wants: ReadonlySet<Of>): Generator<{ all: Seen[]; pc: number; where: Where }> {
    const l = this.f.look; if (!l) return; const how = this.how;
    for (const star of this.f.atHand()) { const s = this.f.system(star); yield { all: thingsIn(s, how).filter(x => wants.has(x.of)).map(seen), pc: this.f.away(star), where: { galaxy: l.galaxy, star } }; }
  }
  /** Galaxies in shells: within 4 Mpc all but the smallest, farther out only the larger ones. */
  private *galaxies(): Generator<{ s: Seen; mpc: number; at: Address }> {
    const from = this.f.look?.place, done = new Set<string>(); if (!from || !this.f.sky) return;
    for (let r = 2; r <= FARTHEST; r *= 2) for (const { address, d } of this.f.haloes(from, r, r <= 4 ? 1e10 : r <= 16 ? 1e11 : 1e12)) { const k = JSON.stringify(address); if (done.has(k)) continue; done.add(k); yield { s: seen({ of: 'galaxy', galaxy: this.f.sky.recordNow(address, this.f.now.eta).galaxy as Galaxy }), mpc: d, at: address }; }
  }
  /** Things one after another, and after each go how far it is; `null` is a chance to rest. */
  private reach: Reach = { stars: 0, pc: 0, whole: 0, galaxies: 0, mpc: 0, done: false }; private readonly asked = new Set<string>();
  /** Whether a question goes into star systems. */
  inside(q: Asked): boolean { const w = sortsFor(q), { on, off } = sorted(q); return (on.size > 0 || off.length > 0 || Object.keys(q.ranges ?? {}).some(measureOf)) && SYSTEM.some(o => w.has(o)); }
  /** `more`: rings of stars come after it, so that it is not the end. */
  *find(q: Asked, more = false): Generator<Found | Reach | null> {
    const wants = sortsFor(q), s = sorted(q), reach = this.reach = { stars: 0, pc: 0, whole: 0, galaxies: 0, mpc: 0, done: false }, [least, most] = q.ranges?.distance ?? [0, Infinity], fits = (x: Seen, pc: number) => pc >= least && pc <= most && passing(s, x.has) && measured(q, x.x), may = (x: Seen) => { const l = x.marks.filter(m => m.may && q.tags.some(t => t.id === m.id)).map(m => m.id); return l.length ? { may: l } : {}; };
    if (![...s.on.values()].flat().length && !s.off.length && !Object.keys(q.ranges ?? {}).length) { yield { ...reach, done: true }; return; }
    if (wants.has('nebula')) for (const { s: x, pc } of this.nebulae()) if (fits(x, pc) && x.x.of === 'nebula') yield { id: `sight/${x.x.sight.id}`, of: 'nebula', name: x.x.sight.name, kind: x.x.sight.kind, distance: pc, sight: x.x.sight.id, tags: x.marks, ...may(x), facts: {} };
    const inside = SYSTEM.some(o => wants.has(o)), stars = inside ? this.stars(wants) : null, galaxies = wants.has('galaxy') ? this.galaxies() : null;
    let starsLeft = !!stars, galaxiesLeft = !!galaxies;
    while (starsLeft || galaxiesLeft) {
      for (let i = 0; starsLeft && i < STARS; i++) {
        const n = stars!.next(); if (n.done || n.value.pc > most) { starsLeft = false; break; } const { all, pc, where } = n.value; reach.stars++; reach.pc = pc; this.asked.add(starKey(where.star!));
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
  /** The things of a ring of stars that were not at hand (far.ts), as `find` gives them. Ends for good where even the smallest cells lie beyond what was asked for. */
  *ring(q: Asked, stars: readonly StarAt[], k: number): Generator<Found | Reach | null> {
    const l = this.f.look; if (!l) return; const wants = sortsFor(q), s = sorted(q), [least, most] = q.ranges?.distance ?? [0, Infinity], r = this.reach; let n = 0;
    for (const star of stars) {
      const key = starKey(star); if (this.asked.has(key)) continue; this.asked.add(key); const pc = this.f.away(star); if (pc > most) break; r.stars++; r.pc = Math.max(r.pc, pc);
      if (pc >= least) for (const y of thingsIn(this.f.system(star), this.how)) { if (!wants.has(y.of)) continue; const x = seen(y); if (!passing(s, x.has) || !measured(q, y)) continue; const h = this.hit(x, { galaxy: l.galaxy, star }, pc), may = x.marks.filter(m => m.may && q.tags.some(t => t.id === m.id)).map(m => m.id); if (h) yield { ...h, ...may.length && { may } }; }
      yield ++n % STARS ? null : { ...r };
    }
    r.whole = k * RING * l.unitPc; yield { ...r, done: r.whole > most };
  }
  private hit({ x, marks }: Seen, at: Where, pc: number): Found | null {
    if (!('system' in x)) return null;
    const { system: s } = x, b = 'body' in x ? x.body : s.bodies[0]!, where: Where = x.of === 'system' ? at : { ...at, body: b.id }, h = this.f.about(where); if (!h) return null;
    const land = x.of === 'world' ? lifeOn(s, b, x.how)?.land : undefined, moons = s.bodies.filter(m => m.kind === 'moon' && m.about === b.id).length;
    const facts: Facts = x.of === 'world' ? { ...moons && { moons }, size: Number((b.radius / EARTH_M).toPrecision(2)), warmth: Math.round(b.warmth), ...land && { land }, colour: whiteOf(b) } : x.of === 'system' ? { suns: s.bodies.filter(m => m.kind === 'star').length, planets: s.bodies.filter(m => m.kind === 'planet').length } : {};
    const id = `${galaxyKey(at.galaxy)}/${starKey(at.star!)}/${x.of === 'system' ? '' : b.id}`; if (x.of !== 'craft') return { id, of: x.of, name: h.name, kind: x.of === 'system' ? 'star system' : h.kind, distance: pc, where, tags: marks, facts };
    return { id: `${id}/${x.craft.kind}/${x.craft.seed}`, of: 'craft', name: h.name, kind: x.craft.kind === 'space-station' ? 'station' : 'ship', distance: pc, where, craft: { kind: x.craft.kind, seed: x.craft.seed }, tags: marks, facts };
  }
  /** What each tag would show beside those that are on, counted among what is nearest. `null` is a chance to rest. */
  *open(q: Asked): Generator<null, Open> {
    const all: Seen[] = [], every: ReadonlySet<Of> = new Set(['system', 'star', 'world', 'comet', 'craft']), [least, most] = q.ranges?.distance ?? [0, Infinity], ok = (pc: number) => pc >= least && pc <= most; let n = 0, more = false;
    for (const { s, pc } of this.nebulae()) if (ok(pc)) all.push(s);
    for (const { all: l, pc } of this.stars(every)) { if (n++ >= NEAR_STARS) { more = true; break; } if (ok(pc)) all.push(...l); yield null; }
    n = 0; for (const { s, mpc } of this.galaxies()) { if (n++ >= NEAR_GALAXIES) { more = true; break; } if (ok(mpc * 1e6)) all.push(s); yield null; }
    const right = all.filter(x => measured(q, x.x)), count = (asked: Asked, has?: string) => { const s = sorted(asked); return right.reduce((k, x) => k + Number((!has || x.has.has(has)) && passing(s, x.has)), 0); }, chosen = new Set(q.tags.map(t => t.id));
    const rest = TAGS.filter((t: Tag) => !chosen.has(t.id) && openIn(t, this.how)).map(t => ({ id: t.id, count: count({ ...q, tags: [...q.tags, { id: t.id }] }, t.id) })).filter(t => t.count);
    return { total: count(q), tags: rest, without: q.tags.map(({ id }) => ({ id, count: count({ ...q, tags: q.tags.filter(t => t.id !== id) }) })), more };
  }
}
