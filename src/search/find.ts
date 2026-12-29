// Finds places by number, name or question. It makes nothing that is not needed: galaxies come from the catalogue in shells outwards, star
// systems are made one star at a time from the nearest, and every search ends at a count and at a time.
//
// Which stars there are only the picture's star field knows. The page hands them over (`Look.stars`); the search is among those, and says so.
import type { Sky } from '../universe/catalogue';
import { lawsAt, nowIn, type Now } from '../universe/now';
import type { StarPlace } from '../universe/address';
import { NONE, sameLaws, specIn, type Common } from '../universe/common';
import type { Address, Place, Vec3 } from '../universe/interface';
import { makeSystem } from '../universe/systems/make';
import { EARTH_KG, EARTH_M, SUN_KG, SUN_M, type Body, type StarSystem } from '../universe/systems/record';
import { Namer } from '../names/name';
import { isNumber, numberOf, readNumber } from '../names/number';
import type { Sight } from '../names/sights';
import type { ProceduralGalaxyParams } from '../makers/galaxy/types';
import { REAL } from '../names/real';
import { galaxyKey, starKey, compareStars, soundStar, starKind, isAddress, worldKind, type GalaxyAt, type StarAt, type V3, type Where } from '../names/where';
import { read, type Order, type Question } from './ask';
export { starKind };

export interface Hit { /** It has a ring that is seen. */ ringed?: true; /** Of a world: its moons, its size in Earths; of a star: its warmth, K. What tells it from its neighbours in a list. */ moons?: number; earths?: number; kelvin?: number; name: string; full: string; /** As one reads it out; null in a built-in scene. */ number: string | null; kind: string; /** pc from the eye, or null where it is not known. */ distance: number | null; where: Where }
/** Something the page should say beside the results. */
export interface Told { note: string }
/** How many of each kind, and among how many stars or galaxies. */
export interface Count { counts: number[]; of: number }
export interface SceneEntry { id: string; label: string; seed: number }
/** Where one is, and what is at hand. */
export interface Look {
  now?: Now;
  galaxy: GalaxyAt; /** Of the eye in the universe, where the scene has a place there. */ place?: Place;
  /** Eye in the galaxy, scene units, and pc a unit. */ at: V3; unitPc: number; /** What the universe has beside its seed; none and ours when left out. */ how?: Common;
  /** Stars of the picture's star field: any order. */ stars: StarAt[];
  /** The star one is at. */ star?: StarAt; /** The nebulae of the galaxy one is in (names/sights.ts): only the page knows them. */ sights?: readonly Sight[]; /** Of a scene that is no record of the catalogue: its values, so that stars out of the picture can be found too. */ params?: ProceduralGalaxyParams;
}
export interface AskOptions { /** Results. */ max?: number; /** ms in all. */ time?: number; signal?: AbortSignal }
/** What one question may cost: stars whose systems are made, galaxies looked at one by one, Mpc looked out to. */
export const LIMITS = { results: 100, systems: 2000, galaxies: 1500, reach: 64, stars: 20000, time: 10000, scenes: 2000 } as const;

const len = (v: readonly number[]) => Math.hypot(...v), within = (v: number, r?: [number, number]) => !r || (v >= r[0] && v <= r[1]);
/** `ofStar` of session/star-system.ts: what a star's system is made from. */
export const specOf = (s: StarAt) => ({ seed: s.seed, mass: 1, light: s.light, age: s.age, metals: s.metals, ...s.elements && { elements: s.elements }, ...(s.dead ? { dead: s.dead } : {}), ...(s.crowd !== undefined ? { crowd: s.crowd } : {}) });

/** Stars that are not at hand, by their address (far.ts). */
export type Far = (g: Address, p: StarPlace, how: Common, now: Now) => Promise<StarAt | null>;

export class Finder {
  readonly namer: Namer;
  look: Look | null = null; private scenes: SceneEntry[] = [];
  private readonly made = new Map<string, StarSystem>();
  /** The star asked for last that was not at hand. */
  private far: { key: string; star: StarAt | null } | null = null;
  constructor(readonly sky: Pick<Sky, 'hosts' | 'around' | 'recordNow'> | null, readonly seed = 1, private readonly farther?: Far) { this.namer = new Namer(sky, seed); }
  get now() { return this.look?.now ?? nowIn(this.look?.how ?? NONE); }
  setScenes(list: readonly SceneEntry[]) { this.scenes = list.slice(0, LIMITS.scenes); }
  move(l: Look) {
    if (!sameLaws(l.how ?? NONE, this.look?.how ?? NONE)) this.made.clear();
    const dist = (s: StarAt) => len(s.at.map((x, i) => x - l.at[i]!));
    // The nearest are kept, in order.
    this.look = { ...l, stars: l.stars.filter(soundStar).map(s => [dist(s), s] as const).sort((a, b) => a[0] - b[0] || compareStars(a[1], b[1])).slice(0, LIMITS.stars).map(x => x[1]) };
  }
  system(s: StarAt, galaxy = this.look?.galaxy): StarSystem {
    const spec = specIn(specOf(s), lawsAt(this.look?.how ?? NONE, this.now));
    const key = JSON.stringify([galaxy && galaxyKey(galaxy), starKey(s), spec]);
    let v = this.made.get(key);
    if (!v) { if (this.made.size > 300) this.made.delete(this.made.keys().next().value!); this.made.set(key, v = makeSystem(spec)); }
    return v;
  }
  away(s: StarAt) { const l = this.look!; return len(s.at.map((x, i) => x - l.at[i]!)) * l.unitPc; }

  /** What stands at an address, with its name. Null if there is nothing. */
  about(w: Where): Hit | null {
    const here = this.look, same = here && galaxyKey(here.galaxy) === galaxyKey(w.galaxy);
    if (!w.star) {
      if (!isAddress(w.galaxy)) { const id = w.galaxy.scene, s = this.scenes.find(x => x.id === id), real = REAL.find(r => r.scene === id), n = this.namer.name(w); return n && { ...n, name: real?.names[0] ?? s?.label ?? n.name, number: null, kind: real?.kind ?? 'scene', distance: same ? 0 : null, where: w }; }
      let r; try { r = this.sky?.recordNow(w.galaxy, this.now.eta, true); } catch { r = undefined; }
      if (!r) return null;
      w = { ...w, galaxy: r.address };
      const number = numberOf(w)!, n = this.namer.name(w) ?? { name: number, full: number }, p = here?.place;
      return { ...n, number, kind: /merger|disc|compact/.test(r.galaxy.kind) ? r.galaxy.kind : `${r.galaxy.kind} galaxy`, distance: p ? len(r.place.cell.map((c, i) => (c - p.cell[i]!) * 1e6 + r.place.offset[i]! - p.offset[i]!)) * this.now.a : null, where: w };
    }
    if (!soundStar(w.star)) return null;
    const s = this.system(w.star, w.galaxy), n = this.namer.name(w, s), b = s.bodies.find(x => x.id === (w.body ?? s.bodies[0]!.id));
    if (!n || !b) return null;
    const kind = b.kind === 'star' ? starKind(b) : b.kind === 'comet' ? 'comet' : b.kind === 'moon' ? `${worldKind(b).replace(/ world$/, '')} moon` : worldKind(b);
    return { ...n, number: numberOf(w), kind, distance: same ? this.away(w.star) : null, where: w, ...b.ring ? { ringed: true as const } : {}, ...b.kind === 'star' ? { kelvin: b.temperature } : { earths: b.radius / EARTH_M, moons: s.bodies.filter(m => m.kind === 'moon' && m.about === b.id).length } };
  }

  async *ask(text: string, o: AskOptions = {}): AsyncGenerator<Hit | Told> {
    const max = Math.min(LIMITS.results, Math.max(1, Math.floor(o.max ?? 20))), end = o.time === undefined ? Infinity : performance.now() + Math.min(LIMITS.time, Math.max(1, o.time)), seen = new Set<string>();
    // Only a star's number asks for stars that are not at hand.
    const asked = this.farther && isNumber(text) ? readNumber(text) : null;
    if (asked && 'galaxy' in asked && asked.star && !this.atHandAs(asked.galaxy, asked.star)) this.far = { key: JSON.stringify([asked.galaxy, asked.star]), star: await this.farther!(asked.galaxy, asked.star, this.look?.how ?? NONE, this.now).catch(() => null) };
    if (o.signal?.aborted) return;
    let sent = 0, rested = performance.now(), late = false;
    for (const x of this.run(text)) {
      if (o.signal?.aborted) return;
      if (performance.now() > end) { late = true; break; }
      if (performance.now() - rested > 8) { await new Promise(r => setTimeout(r, 0)); rested = performance.now(); if (o.signal?.aborted) return; }
      if (!x) continue;
      if ('note' in x) { yield x; continue; }
      const k = JSON.stringify([galaxyKey(x.where.galaxy), x.where.star && starKey(x.where.star), x.where.body]);
      if (seen.has(k)) continue;
      seen.add(k); yield x;
      if (++sent >= max) return;
    }
    if (late) yield { note: 'Stopped after ' + Math.round((o.time ?? LIMITS.time) / 1000) + ' s' };
    else if (!sent) yield { note: 'Nothing found' };
  }
  /**
   * How many there are of each kind of thing asked for: worlds among the nearest stars at hand, galaxies among the nearest of the catalogue, out to where
   * a question looks first. `of`: what was looked at, stars or galaxies. Null where nothing can be counted, or when told to stop.
   */
  async count(texts: readonly string[], signal?: AbortSignal): Promise<Count | null> {
    const asked = texts.map(t => read(t).question), of = asked[0]?.aim.of; if (!of || asked.some(q => !q || (q.aim.of === 'galaxy') !== (of === 'galaxy'))) return null;
    const counts = asked.map(() => 0); let n = 0, rested = performance.now();
    const rest = async () => { if (performance.now() - rested > 8) { await new Promise(r => setTimeout(r, 0)); rested = performance.now(); } return !signal?.aborted; };
    if (of === 'galaxy') {
      const from = this.look?.place; if (!this.sky || !from) return null;
      for (const { address } of this.haloes(from, 4, 1e10)) {
        if (n >= LIMITS.galaxies || !await rest()) break;
        const kind = this.sky.recordNow(address, this.now.eta).galaxy.kind; n++;
        asked.forEach((q, i) => { const k = q!.aim.of === 'galaxy' ? q!.aim.kinds : undefined; if (!k || k.includes(kind)) counts[i]!++; });
      }
    } else for (const s of this.atHand()) {
      if (n >= LIMITS.systems || !await rest()) break;
      const sys = this.system(s); n++;
      for (const b of sys.bodies) asked.forEach((q, i) => { if (this.fits(q!, b, sys) !== null) counts[i]!++; });
    }
    return n && !signal?.aborted ? { counts, of: n } : null;
  }
  /** The star one is at, then the others, nearest first. */
  atHand(): StarAt[] { const l = this.look; return l ? [...l.star ? [l.star] : [], ...l.stars] : []; }
  /** Galaxies round a place, the nearest first: out to `r` Mpc, of haloes from `least` Suns. */
  haloes(from: Place, r: number, least: number): { address: Address; d: number }[] {
    const clock = { etaNow: this.now.eta, s: 0, origin: { cell: [0, 0, 0] as Vec3, offset: [0, 0, 0] as Vec3 } }, e = this.sky!.around(from, r, clock, least), v = new DataView(e.gpu);
    return Array.from({ length: e.count }, (_, i) => ({ i, d: len([0, 1, 2].map(a => (v.getInt32(i * 64 + 4 * a, true) - from.cell[a]!) + e.offset[3 * i + a]! - from.offset[a]! / 1e6)) })).filter(x => x.d <= r).sort((a, b) => a.d - b.d)
      .map(({ i, d }) => ({ d, address: { level: e.address[7 * i]!, cell: [e.address[7 * i + 1]!, e.address[7 * i + 2]!, e.address[7 * i + 3]!], path: [...e.address.subarray(7 * i + 4, 7 * i + 7)].filter(x => x >= 0) } }));
  }
  /** Results in order; null is a chance to rest. */
  private *run(text: string): Generator<Hit | Told | null> {
    const t = text.slice(0, 200).trim();
    if (!t) return;
    if (isNumber(t)) { yield* this.byNumber(t); return; }
    const { question, rest } = read(t);
    if (question && !rest) { yield* question.aim.of === 'galaxy' ? this.galaxies(question) : this.bodies(question); return; }
    yield* this.byName(t);
    if (question) { yield { note: `Not understood: ${rest}` }; yield* question.aim.of === 'galaxy' ? this.galaxies(question) : this.bodies(question); }
  }

  private atHandAs(g: Address, p: StarPlace): StarAt | undefined { const l = this.look; return l && isAddress(l.galaxy) && numberOf({ galaxy: l.galaxy }) === numberOf({ galaxy: g }) ? this.atHand().find(x => x.in?.every((v, i) => v === p[i])) : undefined; }
  private *byNumber(t: string): Generator<Hit | Told | null> {
    const r = readNumber(t);
    if ('wrong' in r) { yield { note: r.wrong }; return; }
    if (r.star === undefined) { const h = this.about({ galaxy: r.galaxy }); if (h) yield h; return; }
    const star = this.atHandAs(r.galaxy, r.star) ?? (this.far?.key === JSON.stringify([r.galaxy, r.star]) ? this.far.star : null);
    if (star) { const h = this.about({ galaxy: r.galaxy, star, ...r.body ? { body: r.body } : {} }); if (h) { yield h; return; } }
    yield { note: 'No such star was found. This is its galaxy.' };
    const h = this.about({ galaxy: r.galaxy }); if (h) yield h;
  }

  private *byName(t: string): Generator<Hit | Told | null> {
    const parts = t.split(/\s*,\s*/).map(p => p.trim().replace(/\s+/g, ' ')).filter(Boolean).slice(0, 8), low = parts.map(p => p.toLowerCase().replace(/^the /, '')), l = this.look, first = low[0];
    if (!first || parts.some(p => p.length > 60)) return;
    const fits = (n: string) => { const x = n.toLowerCase(); return x === first ? 2 : first.length > 2 && x.startsWith(first) ? 1 : 0; };
    // Scenes and real things, whole names before half ones.
    const scenes = this.scenes.map(s => ({ s, f: Math.max(fits(s.label), fits(s.id), ...(REAL.find(r => r.scene === s.id)?.names ?? []).map(n => fits(n.replace(/^the /i, '')))) })).filter(x => x.f).sort((a, b) => b.f - a.f);
    for (const { s } of scenes) { const h = this.about({ galaxy: { scene: s.id, seed: s.seed } }); if (h) yield h; }
    yield null;
    if (l) {
      const own = this.namer.name({ galaxy: l.galaxy }), tail = own?.full.toLowerCase().split(', ') ?? [], outer = low.slice(1), inside = (names: string[]) => outer.every(p => names.includes(p));
      // The bodies of the star one is at, then the stars in view, nearest first.
      if (l.star) for (const [id, n] of this.namer.bodyNames(l.galaxy, l.star, this.system(l.star))) if (fits(n) && inside([...tail, this.namer.starWord(l.galaxy, l.star).toLowerCase()])) { const h = this.about({ galaxy: l.galaxy, star: l.star, body: id }); if (h) yield h; }
      for (const [i, s] of l.stars.entries()) {
        if (i % 200 === 0) yield null;
        const w = this.namer.starWord(l.galaxy, s);
        if (fits(w) && inside(tail)) { const h = this.about({ galaxy: l.galaxy, star: s }); if (h) yield h; }
        // `planet, star`: only a star that is named is looked into.
        else if (outer[0] === w.toLowerCase() && outer.slice(1).every(p => tail.includes(p))) for (const [id, n] of this.namer.bodyNames(l.galaxy, s, this.system(s))) if (fits(n)) { const h = this.about({ galaxy: l.galaxy, star: s, body: id }); if (h) yield h; }
      }
    }
    yield null;
    // A galaxy of the catalogue: `Galaxy, Region`, `Companion, Galaxy, Region`; without its region, only in the region one is in.
    if (!this.sky) return;
    const named = parts.length > 1 ? this.namer.regionOf(parts[parts.length - 1]!) : null, region = named ?? (l && isAddress(l.galaxy) ? this.namer.regionOfGalaxy(l.galaxy) : null);
    if (!region) return;
    let g: Address | null = null; const chain = (named ? parts.slice(0, -1) : parts).reverse();
    for (const [i, p] of chain.entries()) { g = i ? g && this.namer.satelliteOf(p, g) : this.namer.galaxyOf(p, region); if (!g) return; yield null; }
    const h = g && this.about({ galaxy: g }); if (h) yield h;
  }

  private *galaxies(q: Question): Generator<Hit | Told | null> {
    const l = this.look, from = l?.place;
    if (!this.sky || !from) { yield { note: 'This scene has no place among the galaxies. Switch on Real places.' }; return; }
    const kinds = q.aim.of === 'galaxy' ? q.aim.kinds : undefined, reach = Math.min(LIMITS.reach, (q.range.distance?.[1] ?? Infinity) / 1e6), near = q.order === 'near';
    const done = new Set<string>(), all: { value: number; hit: Hit }[] = [];
    let looked = 0;
    for (let r = Math.min(near ? 2 : 16, reach); ; r = Math.min(2 * r, near ? reach : Math.min(reach, 16))) {
      // Small haloes only near by: they are most of what there is.
      const rows = this.haloes(from, r, r <= 4 ? 1e10 : r <= 16 ? 1e11 : 1e12);
      yield null;
      for (const { address: a, d } of rows) {
        const k = JSON.stringify(a);
        if (done.has(k)) continue;
        done.add(k);
        if (++looked > LIMITS.galaxies) { yield* this.ordered(all); yield { note: `Looked at the nearest ${LIMITS.galaxies} galaxies` }; return; }
        yield null;
        const g = this.sky.recordNow(a, this.now.eta).galaxy;
        if (kinds && !kinds.includes(g.kind)) continue;
        const hit = this.about({ galaxy: a });
        if (!hit) continue;
        if (near) { yield hit; continue; }
        // Bright is as seen from here, the rest by stars.
        const light = g.seen.r / Math.max(d, 1e-3) ** 2;
        all.push({ value: q.order === 'bright' ? light : q.order === 'faint' ? -light : q.order === 'small' || q.order === 'light' ? -g.stars : g.stars, hit });
      }
      if (r >= reach || !near) break;
    }
    yield* this.ordered(all);
    yield { note: near ? `Looked out to ${Math.round(reach)} Mpc; beyond 4 Mpc only larger galaxies` : `Among the larger galaxies within ${Math.round(Math.min(reach, 16))} Mpc` };
  }
  private *ordered(all: { value: number; hit: Hit }[]) { for (const x of all.sort((a, b) => b.value - a.value)) yield x.hit; }

  private *bodies(q: Question): Generator<Hit | Told | null> {
    const l = this.look, stars = this.atHand();
    if (!l || !stars.length) { yield { note: 'No stars at hand here. Fly into a galaxy.' }; return; }
    const far = q.range.distance?.[1] ?? Infinity, near = q.order === 'near', all: { value: number; hit: Hit }[] = [];
    let n = 0;
    for (const s of stars) {
      if (this.away(s) > far) break;
      if (n++ >= LIMITS.systems) break;
      yield null;
      const sys = this.system(s), suns = sys.bodies.filter(b => b.kind === 'star').length;
      if (!within(suns, q.range.suns)) continue;
      for (const b of sys.bodies) {
        const v = this.fits(q, b, sys);
        if (v === null) continue;
        const hit = this.about({ galaxy: l.galaxy, star: s, body: b.id });
        if (hit) { if (near) yield hit; else all.push({ value: v, hit }); }
      }
    }
    yield* this.ordered(all);
    yield { note: `Among the ${Math.min(n, LIMITS.systems, stars.length)} nearest stars at hand` };
  }
  /** Worth of a body for the order asked, or null if it is not what is asked for. */
  private fits(q: Question, b: Body, s: StarSystem): number | null {
    const a = q.aim, star = a.of === 'star', mass = b.mass / (star ? SUN_KG : EARTH_KG), radius = b.radius / (star ? SUN_M : EARTH_M), kelvin = star ? b.temperature : b.warmth;
    if (a.of === 'galaxy') return null;
    if (star ? b.kind !== 'star' : a.of === 'comet' ? b.kind !== 'comet' : a.moon ? b.kind !== 'moon' : b.kind !== 'planet' && b.kind !== 'dwarf') return null;
    if (a.of === 'star' && a.kinds && !a.kinds.includes(starKind(b))) return null;
    if (a.of === 'world' && (a.kinds ? !a.kinds.includes(worldKind(b)) : !a.moon && b.kind === 'dwarf')) return null;
    if (q.ringed && !b.ring) return null;
    if (!within(mass, q.range.mass) || !within(radius, q.range.radius) || !within(kelvin, q.range.kelvin) || (q.range.moons && !within(s.bodies.filter(m => m.kind === 'moon' && m.about === b.id).length, q.range.moons))) return null;
    const bright = star ? radius * radius * (b.temperature / 5772) ** 4 : radius, by: Record<Order, number> = { near: 0, bright, faint: -bright, big: radius, small: -radius, hot: kelvin, cold: -kelvin, heavy: mass, light: -mass };
    return by[q.order];
  }
}
