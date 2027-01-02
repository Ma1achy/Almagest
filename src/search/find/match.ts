import { BoundedMap } from '../../core/memory/cache';
import { noteFault } from '../../core/workers/spawn';
import { attempt, attemptAsync } from '../../core/result';
import { nextTurn } from '../../core/workers/turn';
import { profileMs } from '../../core/tape/profile';
import type { Sky } from '../../universe/catalogue';
import { lawsAt, nowIn, type Now } from '../../universe/time/now';
import type { StarPlace } from '../../universe/address';
import { NONE, sameLaws, specIn, type Common } from '../../universe/common';
import type { Address, Place, Vec3 } from '../../universe/interface';
import { makeSystem } from '../../universe/systems/make';
import { EARTH_M, SUN_K, type Body, type StarSystem } from '../../universe/systems/record';
import { Namer } from '../../names/name';
import { namedPlacesOf, renamed } from '../../names/own';
import { isFullStar } from '../../names/change/address';
import { applySystem } from '../../names/change/system';
import type { UniverseChanges } from '../../names/change/updates';
import { isNumber, numberOf, readNumber } from '../../names/number';
import type { Sight } from '../../names/place/sights';
import type { ProceduralGalaxyParams } from '../../makers/cosmos/galaxy/types';
import { REAL } from '../../names/saving/real';
import type { GalaxyAt } from '../../universe/address/index';
import { galaxyKey, starKey, compareStars, soundStar, starKind, isAddress, worldKind, type StarAt, type Vector3, type Where } from '../../names/place/where';
import { read, type Order, type Question } from '../ask';
import { GALAXY_ORDERS } from './galaxy-words';
import { GALAXY_REACH_MPC, type GalaxyBatch } from '../../universe/catalogue/search';
export { starKind };

type Parsec = number;
type Megaparsec = number;
type Milliseconds = number;

export interface Hit {
  ringed?: true;
  moons?: number;
  earths?: number;
  kelvin?: number;
  name: string;
  full: string;
  number: string | null;
  kind: string;
  distance: Parsec | null;
  where: Where;
}
export interface Told { note: string }
export interface Count { counts: number[]; of: number }
export interface SceneEntry { id: string; label: string; seed: number }
export interface Look {
  moment?: import('../../universe/time/clock').Moment;
  now?: Now;
  galaxy: GalaxyAt;
  place?: Place;
  at: Vector3;
  unitPc: Parsec;
  how?: Common;
  stars: StarAt[];
  star?: StarAt;
  sights?: readonly Sight[];
  params?: ProceduralGalaxyParams;
}
export interface AskOptions { max?: number; time?: Milliseconds; signal?: AbortSignal }
export const LIMITS: {
  readonly results: number;
  readonly systems: number;
  readonly galaxies: number;
  readonly reach: Megaparsec;
  readonly stars: number;
  readonly time: Milliseconds;
  readonly scenes: number;
} = { results: 100, systems: 2000, galaxies: 1500, reach: 64, stars: 20000, time: 10000, scenes: 2000 };

// source: one turn per page of search results, even if every candidate misses
export const SEARCH_BATCH = LIMITS.results;

// source: the original nearby name catalogue's halo mass cut
const NAMED_HALO_SUN = 1e10;

const len = (v: readonly number[]) => Math.hypot(...v), within = (v: number, r?: [number, number]) => !r || (v >= r[0] && v <= r[1]);
export const specOf = (s: StarAt) => ({ seed: s.seed, mass: 1, light: s.light, age: s.age, metals: s.metals, ...s.elements && { elements: s.elements }, ...(s.dead ? { dead: s.dead } : {}), ...(s.crowd !== undefined ? { crowd: s.crowd } : {}) });

export type Far = (g: Address, p: StarPlace, how: Common, now: Now) => Promise<StarAt | null>;

export class Finder {
  readonly namer: Namer;
  look: Look | null = null; private scenes: SceneEntry[] = [];
  private readonly made = new BoundedMap<string, StarSystem>(300);
  private far: { key: string; star: StarAt | null } | null = null;
  constructor(readonly sky: (Pick<Sky, 'hosts' | 'around' | 'recordNow'> & Partial<Pick<Sky, 'searchGalaxies'>>) | null, readonly seed = 1,
    private readonly farther?: Far, private readonly nowMs = profileMs, private readonly changes?: UniverseChanges) {
    this.namer = new Namer(sky, seed);
  }
  get now() { return this.look?.now ?? nowIn(this.look?.how ?? NONE); }
  setScenes(list: readonly SceneEntry[]) { this.scenes = list.slice(0, LIMITS.scenes); }
  move(l: Look) {
    if (!sameLaws(l.how ?? NONE, this.look?.how ?? NONE)) this.made.clear();
    const dist = (s: StarAt) => len(s.at.map((x, i) => x - l.at[i]!));
    this.look = { ...l, stars: l.stars.filter(soundStar).map(s => [dist(s), s] as const).sort((a, b) => a[0] - b[0] || compareStars(a[1], b[1])).slice(0, LIMITS.stars).map(x => x[1]) };
  }
  system(s: StarAt, galaxy = this.look?.galaxy): StarSystem {
    const spec = specIn(specOf(s), lawsAt(this.look?.how ?? NONE, this.now));
    const key = JSON.stringify([galaxy && galaxyKey(galaxy), starKey(s), spec, this.changes?.version]);
    return this.made.getOrMake(key, () => {
      const base = makeSystem(spec);
      return galaxy && this.changes ? applySystem(this.changes, galaxy, s, base).system : base;
    });
  }
  away(s: StarAt) { const l = this.look!; return len(s.at.map((x, i) => x - l.at[i]!)) * l.unitPc; }

  about(w: Where): Hit | null {
    const here = this.look, same = here && galaxyKey(here.galaxy) === galaxyKey(w.galaxy);
    if (!w.star) {
      const own = this.changes?.galaxyEdits(w.galaxy)?.name;
      if (!isAddress(w.galaxy)) {
        const id = w.galaxy.scene, scene = this.scenes.find(x => x.id === id), real = REAL.find(r => r.scene === id), name = this.namer.name(w);
        if (!name) return null;
        const shown = own === undefined ? { ...name, name: real?.names[0] ?? scene?.label ?? name.name } : renamed(name, own);
        return { ...shown, number: null, kind: real?.kind ?? 'scene', distance: same ? 0 : null, where: w };
      }
      const galaxy = w.galaxy;
      const record = attempt(() => this.sky?.recordNow(galaxy, this.now.eta, true),
        cause => ({ kind: 'catalogue', galaxy, cause }));
      if (!record.ok) { noteFault('Could not look up this galaxy. ' + String(record.error.cause)); return null; }
      if (!record.value) return null;
      if (!record.value.ok) { noteFault(record.value.error.message, JSON.stringify(galaxy)); return null; }
      const r = record.value.value;
      w = { ...w, galaxy: r.address };
      const number = numberOf(w)!, n = this.namer.name(w) ?? { name: number, full: number }, p = here?.place;
      return { ...renamed(n, own), number, kind: /merger|disc|compact/.test(r.galaxy.kind) ? r.galaxy.kind : `${r.galaxy.kind} galaxy`, distance: p ? len(r.place.cell.map((c, i) => (c - p.cell[i]!) * 1e6 + r.place.offset[i]! - p.offset[i]!)) * this.now.a : null, where: w };
    }
    if (!soundStar(w.star)) return null;
    const s = this.system(w.star, w.galaxy), n = this.namer.name(w, s), b = s.bodies.find(x => x.id === (w.body ?? s.bodies[0]!.id));
    if (!n || !b) return null;
    const kind = b.kind === 'star' ? starKind(b) : b.kind === 'comet' ? 'comet' : b.kind === 'moon' ? `${worldKind(b).replace(/ world$/, '')} moon` : worldKind(b);
    const own = this.changes?.recordAt(w.galaxy, w.star, `${b.id}.name`)?.value;
    return { ...renamed(n, own), number: numberOf(w), kind, distance: same ? this.away(w.star) : null, where: w, ...b.ring ? { ringed: true as const } : {}, ...b.kind === 'star' ? { kelvin: b.temperature } : { earths: b.radius / EARTH_M, moons: s.bodies.filter(m => m.kind === 'moon' && m.about === b.id).length } };
  }

  async *ask(text: string, o: AskOptions = {}): AsyncGenerator<Hit | Told> {
    const max = Math.min(LIMITS.results, Math.max(1, Math.floor(o.max ?? 20))), end = o.time === undefined ? Infinity : this.nowMs() + Math.min(LIMITS.time, Math.max(1, o.time)), seen = new Set<string>();
    const asked = this.farther && isNumber(text) ? readNumber(text) : null;
    if (asked && 'galaxy' in asked && asked.star && !this.atHandAs(asked.galaxy, asked.star)) {
      const { galaxy, star } = asked;
      const reply = await attemptAsync(() => this.farther!(galaxy, star, this.look?.how ?? NONE, this.now),
        cause => ({ kind: 'distant star', galaxy, star, cause }));
      if (!reply.ok) {
        if (!o.signal?.aborted) yield { note: 'Could not look up this star. ' + String(reply.error.cause) };
        return;
      }
      this.far = { key: JSON.stringify([galaxy, star]), star: reply.value };
    }
    if (o.signal?.aborted) return;
    let sent = 0, work = 0, late = false;
    const expired = () => o.time !== undefined && this.nowMs() >= end;
    const workItems = this.run(text, max);
    for (;;) {
      if (expired()) { late = true; break; }
      const item = workItems.next();
      if (item.done) break;
      const x = item.value;
      if (o.signal?.aborted) return;
      if (++work % SEARCH_BATCH === 0) { await nextTurn(); if (o.signal?.aborted) return; }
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
  async count(texts: readonly string[], signal?: AbortSignal): Promise<Count | null> {
    const asked = texts.map(t => read(t).question), of = asked[0]?.aim.of; if (!of || asked.some(q => !q || (q.aim.of === 'galaxy') !== (of === 'galaxy'))) return null;
    const counts = asked.map(() => 0); let n = 0;
    const rest = async () => { if (n && n % SEARCH_BATCH === 0) await nextTurn(); return !signal?.aborted; };
    if (of === 'galaxy') {
      const from = this.look?.place; if (!this.sky || !from) return null;
      for (const { address } of this.haloes(from, 4, NAMED_HALO_SUN)) {
        if (n >= LIMITS.galaxies || !await rest()) break;
        const result = this.sky.recordNow(address, this.now.eta);
        if (!result.ok) { noteFault(result.error.message, JSON.stringify(address)); continue; }
        const kind = result.value.galaxy.kind; n++;
        asked.forEach((q, i) => { const k = q!.aim.of === 'galaxy' ? q!.aim.kinds : undefined; if (!k || k.includes(kind)) counts[i]!++; });
      }
    } else for (const s of this.atHand()) {
      if (n >= LIMITS.systems || !await rest()) break;
      const sys = this.system(s); n++;
      for (const b of sys.bodies) asked.forEach((q, i) => { if (this.fits(q!, b, sys) !== null) counts[i]!++; });
    }
    return n && !signal?.aborted ? { counts, of: n } : null;
  }
  atHand(): StarAt[] { const l = this.look; return l ? [...l.star ? [l.star] : [], ...l.stars] : []; }
  haloes(from: Place, reachMpc: Megaparsec, minHaloMsun: number): { address: Address; d: Megaparsec }[] {
    const clock = { etaNow: this.now.eta, s: 0, origin: { cell: [0, 0, 0] as Vec3, offset: [0, 0, 0] as Vec3 } };
    const e = this.sky!.around(from, reachMpc, clock, minHaloMsun);
    const v = new DataView(e.gpu);
    return Array.from({ length: e.count }, (_, i) => ({
      i,
      d: len([0, 1, 2].map(a => (v.getInt32(i * 64 + 4 * a, true) - from.cell[a]!) + e.offset[3 * i + a]! - from.offset[a]! / 1e6)),
    }))
      .filter(x => x.d <= reachMpc)
      .sort((a, b) => a.d - b.d)
      .map(({ i, d }) => ({
        d,
        address: {
          level: e.address[7 * i]!,
          cell: [e.address[7 * i + 1]!, e.address[7 * i + 2]!, e.address[7 * i + 3]!],
          path: [...e.address.subarray(7 * i + 4, 7 * i + 7)].filter(x => x >= 0),
        },
      }));
  }
  private *run(text: string, most: number): Generator<Hit | Told | null> {
    const t = text.slice(0, 200).trim();
    if (!t) return;
    if (isNumber(t)) { yield* this.byNumber(t); return; }
    if (this.changes) for (const { name, where } of namedPlacesOf(this.changes)) {
      const words = t.toLowerCase(), same = name.toLowerCase() === words;
      const star = !where.star ? undefined
        : isFullStar(where.star) ? where.star
          : isAddress(where.galaxy) ? this.atHandAs(where.galaxy, where.star.in) : undefined;
      if (where.star && !star) continue;
      const resolved = { galaxy: where.galaxy, ...(star ? { star } : {}), ...(where.body ? { body: where.body } : {}) };
      const hit = same || words.includes(',') ? this.about(resolved) : null;
      if (hit && (same || hit.full.toLowerCase() === words)) yield hit;
    }
    const { question, rest } = read(t);
    if (question && !rest) { yield* question.aim.of === 'galaxy' ? this.galaxies(question, most) : this.bodies(question); return; }
    yield* this.byName(t);
    if (question) { yield { note: `Not understood: ${rest}` }; yield* question.aim.of === 'galaxy' ? this.galaxies(question, most) : this.bodies(question); }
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
    const scenes = this.scenes.map(s => ({ s, f: Math.max(fits(s.label), fits(s.id), ...(REAL.find(r => r.scene === s.id)?.names ?? []).map(n => fits(n.replace(/^the /i, '')))) })).filter(x => x.f).sort((a, b) => b.f - a.f);
    for (const { s } of scenes) { const h = this.about({ galaxy: { scene: s.id, seed: s.seed } }); if (h) yield h; }
    yield null;
    if (l) {
      const own = this.namer.name({ galaxy: l.galaxy }), tail = own?.full.toLowerCase().split(', ') ?? [], outer = low.slice(1), inside = (names: string[]) => outer.every(p => names.includes(p));
      if (l.star) for (const [id, n] of this.namer.bodyNames(l.galaxy, l.star, this.system(l.star))) if (fits(n) && inside([...tail, this.namer.starWord(l.galaxy, l.star).toLowerCase()])) { const h = this.about({ galaxy: l.galaxy, star: l.star, body: id }); if (h) yield h; }
      for (const [i, s] of l.stars.entries()) {
        if (i % 200 === 0) yield null;
        const w = this.namer.starWord(l.galaxy, s);
        if (fits(w) && inside(tail)) { const h = this.about({ galaxy: l.galaxy, star: s }); if (h) yield h; }
        else if (outer[0] === w.toLowerCase() && outer.slice(1).every(p => tail.includes(p))) for (const [id, n] of this.namer.bodyNames(l.galaxy, s, this.system(s))) if (fits(n)) { const h = this.about({ galaxy: l.galaxy, star: s, body: id }); if (h) yield h; }
      }
    }
    yield null;
    if (!this.sky) return;
    const named = parts.length > 1 ? this.namer.regionOf(parts[parts.length - 1]!) : null, region = named ?? (l && isAddress(l.galaxy) ? this.namer.regionOfGalaxy(l.galaxy) : null);
    if (!region) return;
    let g: Address | null = null; const chain = (named ? parts.slice(0, -1) : parts).reverse();
    for (const [i, p] of chain.entries()) { g = i ? g && this.namer.satelliteOf(p, g) : this.namer.galaxyOf(p, region); if (!g) return; yield null; }
    const h = g && this.about({ galaxy: g }); if (h) yield h;
  }

  private *galaxies(q: Question, most: number): Generator<Hit | Told | null> {
    const from = this.look?.place;
    if (!from || !this.sky?.searchGalaxies) {
      yield { note: 'This scene has no place among the galaxies. Switch on Real places.' };
      return;
    }
    if (q.aim.of !== 'galaxy') return;
    const reach = Math.min(GALAXY_REACH_MPC, (q.range.distance?.[1] ?? LIMITS.reach * 1e6) / 1e6);
    const wish = { kinds: q.aim.kinds, ...q.aim.wish, logHalo: [Math.log10(NAMED_HALO_SUN), Infinity] as [number, number], eta: this.now.eta, reach };
    let result: GalaxyBatch | undefined;
    for (const batch of this.sky.searchGalaxies({ wish, order: GALAXY_ORDERS[q.order], most, budget: LIMITS.galaxies }, from)) {
      if (batch && !batch.ok) { yield { note: batch.error.message }; return; }
      if (batch?.ok) result = batch.value;
      yield null;
    }
    if (!result) return;
    for (const { address } of result.matches) {
      const hit = this.about({ galaxy: address });
      if (hit) yield hit;
    }
    if (result.truncated) yield { note: `Search budget reached after ${result.examined} galaxies` };
    else yield { note: `Looked out to ${result.coveredMpc} Mpc` };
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
  fits(q: Question, b: Body, s: StarSystem): number | null {
    const a = q.aim, star = a.of === 'star', { mass, radius } = b, kelvin = star ? b.temperature : b.warmth;
    if (a.of === 'galaxy') return null;
    if (star ? b.kind !== 'star' : a.of === 'comet' ? b.kind !== 'comet' : a.moon ? b.kind !== 'moon' : b.kind !== 'planet' && b.kind !== 'dwarf') return null;
    if (a.of === 'star' && a.kinds && !a.kinds.includes(starKind(b))) return null;
    if (a.of === 'world' && (a.kinds ? !a.kinds.includes(worldKind(b)) : !a.moon && b.kind === 'dwarf')) return null;
    if (q.ringed && !b.ring) return null;
    if (!within(mass, q.range.massKg) || !within(radius, q.range.radiusM) || !within(kelvin, q.range.kelvin) || (q.range.moons && !within(s.bodies.filter(m => m.kind === 'moon' && m.about === b.id).length, q.range.moons))) return null;
    const bright = star ? radius * radius * (b.temperature / SUN_K) ** 4 : radius, by: Record<Order, number> = { near: 0, bright, faint: -bright, big: radius, small: -radius, hot: kelvin, cold: -kelvin, heavy: mass, light: -mass };
    return by[q.order];
  }
}
