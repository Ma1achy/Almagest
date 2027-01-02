import { dearly } from '../../core/tape/dear';
import { contractionShare, radiogenicDecayFactor, secularCooling, SILICATE_RADIOGENIC_W_KG } from '../../core/physics/matter/interior/own-heat';
import { cohesiveLimitM, hillFraction } from '../../core/physics/orbits/roche';
import { stuffById } from '../../core/physics/matter/substances/face';
import { broken, failed, succeeded, type Result } from '../../core/result';
import type { SystemAtMoment } from '../births/types';
import { phase, rate, seconds, type Moment } from '../time/clock';
import * as det from '../../core/math/det';
import { elapsedGyr } from '../time/now';
import { balance, life } from '../systems/bodies';
import { acos } from '../systems/chance';
import { datedFrom } from '../systems/dated';
import { keepFormed, makeSystem } from '../systems/make';
import { eccentricAnomaly, meanTurnFromEccentric } from '../../core/physics/orbits/ellipse';
import { measuredGroundK, surfaceAt } from '../systems/air/planet';
import { bodyAlbedo } from '../systems/air/albedo';
import { pastsTold } from './told';
import { AU, EARTH_M, bodyOf, ellipseTurns, luminosity, massOf, ownSeed, roundS, specKey, stars, starsUnder, STEFAN, SUN_KG, SUN_M, type Body, type Orbit, type Spec, type StarSystem } from '../systems/record';
import { gravityM3KgS2 as G, kepler3 } from '../../core/physics/orbits/period';
import { leavings } from '../systems/stars/remnant';
import { lobe } from '../../core/physics/orbits/roche';
import { momentFromDeltaGyr, STELLAR_LAW_END_GYR } from './cosmic-time';
import { chanceLeft, lifeOfStar, stageEdgesGyr, SUN_WATTS, type StellarPoint } from './stellar-track';
import { ALL_SETTLED_GYR, SystemFormation } from './formation';

const YOUNGEST_GYR = .01;
// source: PRIOR, orbits stand still between dates; a new date each time a host has lost, or a moon has moved, a fiftieth.
const STEP = 1.02, MOST_STEPS = 400;
// source: k2/Q of rocky ground as in systems/make.ts; of gas .00011, PRIOR between Jupiter's and Saturn's.
const GIVES = { ground: .0105, gas: 1.1e-4 } as const;
// source: Domingos, Winter and Yokoyama 2006, widest moon that stays, as a share of the planet's own room.
const WIDEST_MOON = .4895;
const SECONDS_A_GYR = 31557600e9, SAMPLES = 48;

export type SystemChangeKind = 'leaves the main sequence' | 'supernova' | 'planetary nebula' | 'fades out' | 'swallowed' | 'thrown out' | 'moon torn apart' | 'moon let go';
export interface SystemChange {
  readonly kind: SystemChangeKind; readonly ageGyr: number; readonly moment: Moment; readonly body: string; readonly by?: string; readonly why: string; readonly awayMS?: number;
}
export type SystemAgeFault =
  | { readonly kind: 'beyond-law'; readonly law: 'stellar-evolution'; readonly askedGyr: number; readonly validFromGyr: number; readonly validToGyr: number }
  | { readonly kind: 'not-in-yet'; readonly what: string };
export interface WaterZone { readonly innerAu: number; readonly outerAu: number }
export interface SystemAgeState {
  readonly ageGyr: number; readonly moment: Moment; readonly system: StarSystem;
  readonly tracks: ReadonlyMap<string, StellarPoint>; readonly water: WaterZone; readonly gone: ReadonlyMap<string, SystemChange>;
  readonly formation?: SystemAtMoment;
}

interface Weight { readonly from: Moment; readonly fromGyr: number; readonly massKg: number; readonly sudden: boolean }
interface Rail { readonly from: Moment; readonly fromGyr: number; readonly orbit: Orbit; readonly hostKg: number }
interface MoonWay { readonly planet: string; readonly perGyr: number; readonly a65: number }
// source: OURS, all that is worked out of a system at once, without what is read from it again; it goes between threads
export interface SystemPast {
  readonly today: StarSystem; readonly changes: readonly SystemChange[]; readonly knownFromGyr: number; readonly knownToGyr: number; readonly whyNot: { readonly before: string; readonly after: string };
  readonly weights: ReadonlyMap<string, readonly Weight[]>; readonly rails: ReadonlyMap<string, readonly Rail[]>; readonly moons: ReadonlyMap<string, MoonWay>; readonly ends: ReadonlyMap<string, SystemChange>;
}
const indexAt = (all: readonly { readonly from: Moment }[], moment: Moment) => { let i = all.length - 1; while (i > 0 && all[i]!.from > moment) i--; return i; };
const share = (x: number) => x - Math.floor(x);
// source: OURS, a fitted ellipse turns by itself: the orbit that follows it keeps the direction of the body, and the ellipse of today
const turned = (o: Orbit, massKg: number, t: Moment) => share(phase(t, rate(roundS(o, massKg))) + o.phase + ellipseTurns(o, seconds(t)));
const unfitted = ({ secular: _fit, series: _series, ...o }: Orbit): Orbit => o;
const withPhase = (o: Orbit, massKg: number, t: Moment, done: number): Orbit => ({ ...o, phase: share(done - phase(t, rate(kepler3(o.a, massKg)))) });
const solve = (lo: number, hi: number, above: (x: number) => boolean) => { let a = lo, b = hi; for (let i = 0; i < 52; i++) { const m = (a + b) / 2; if (above(m)) b = m; else a = m; } return b; };

// source: two bodies whose middle grows lighter all at once (Hills 1983): place and speed stay, the orbit is a new one.
function kicked(o: Orbit, before: number, after: number, done: number): { orbit: Orbit; done: number } | { awayMS: number } {
  const TAU = 2 * Math.PI, E = eccentricAnomaly(done, o.e), sc = { s: 0, c: 0 };
  det.turn(E / TAU, sc);
  const flat = Math.sqrt(1 - o.e * o.e), r = o.a * (1 - o.e * sc.c), cosF = (sc.c - o.e) / (1 - o.e * sc.c), sinF = flat * sc.s / (1 - o.e * sc.c);
  const h = Math.sqrt(G * before * o.a) * flat, out = G * before / h * o.e * sinF, p = h * h / (G * after), energy = (out * out + h * h / (r * r)) / 2 - G * after / r;
  if (energy >= 0) return { awayMS: Math.sqrt(2 * energy) };
  const x = p / r - 1, y = out * h / (G * after), e = Math.sqrt(x * x + y * y), angle = (c: number, s: number) => { const t = acos(Math.max(-1, Math.min(1, c))); return s < 0 ? TAU - t : t; };
  const f = angle(cosF, sinF), g = e > 0 ? angle(x / e, y) : 0, cosG = e > 0 ? x / e : 1, E2 = angle((e + cosG) / (1 + e * cosG), y);
  return { orbit: { ...unfitted(o), a: -G * after / (2 * energy), e, peri: share((o.peri + f - g) / TAU) * TAU }, done: share(meanTurnFromEccentric(E2, e)) };
}

export class SystemLife {
  readonly today: StarSystem;
  readonly formation: SystemFormation;
  readonly changes: readonly SystemChange[];
  readonly knownFromGyr: number;
  private readonly knownToGyr: number;
  private readonly whyNot: SystemPast['whyNot'];
  private readonly weights: Map<string, readonly Weight[]>;
  private readonly rails: Map<string, readonly Rail[]>;
  private readonly moons: Map<string, MoonWay>;
  private readonly ends: Map<string, SystemChange>;

  constructor(readonly spec: Spec, told?: SystemPast) {
    const s = this.today = told?.today ?? makeSystem(spec);
    this.formation = new SystemFormation(s.spec);
    this.weights = new Map(told?.weights);
    this.rails = new Map(told?.rails);
    this.moons = new Map(told?.moons);
    this.ends = new Map(told?.ends);
    if (told) {
      keepFormed(s);
      ({ changes: this.changes, knownFromGyr: this.knownFromGyr, knownToGyr: this.knownToGyr, whyNot: this.whyNot } = told);
      return;
    }
    const sources = stars(s), dead = sources.filter(b => b.gone), changes: SystemChange[] = [];
    const change = (kind: SystemChangeKind, ageGyr: number, body: string, why: string) => { if (ageGyr <= STELLAR_LAW_END_GYR) changes.push({ kind, ageGyr, moment: this.momentOf(ageGyr), body, why }); };
    if (spec.fed || spec.birth || spec.compact || sources.some(b => b.feeds)) {
      const what = 'the past and future of a system whose gas falls from one body to another, or that was kept as a record of one moment';
      this.knownFromGyr = this.knownToGyr = spec.age; this.whyNot = { before: what, after: what }; this.changes = [];
      return;
    }
    this.knownFromGyr = Math.max(spec.laid ? ALL_SETTLED_GYR : 0, ...dead.map(b => this.track(b, spec.age).dates.deathGyr));
    let knownToGyr = STELLAR_LAW_END_GYR, after = '';
    const stop = (gyr: number, what: string) => { if (gyr < knownToGyr) { knownToGyr = gyr; after = what; } };
    for (const star of sources) {
      const { dates, initialMassSuns } = this.track(star, spec.age), explodes = initialMassSuns >= 8;
      change('leaves the main sequence', dates.turnoffGyr, star.id, `the hydrogen in the middle of ${star.name} is used up`);
      change(explodes ? 'supernova' : initialMassSuns < .35 ? 'fades out' : 'planetary nebula', dates.deathGyr, star.id, explodes ? `the core of ${star.name} fell in` : `${star.name} has nothing left to burn`);
      this.weights.set(star.id, this.weighed(star));
      if (explodes && sources.length > 1 && dates.deathGyr > spec.age) stop(dates.deathGyr, 'what becomes of several stars when one of them explodes');
    }
    for (const p of s.pairs) {
      this.weights.set(p.id, this.together(starsUnder(s, p.id)));
      this.rails.set(p.id, this.follow(p.orbit, p.id, 0).rails);
      for (const id of p.members) for (const star of starsUnder(s, id)) {
        const met = this.swells(star, ageGyr => { const o = this.railAt(p.id, this.momentOf(ageGyr)).orbit, other = massOf(s, p.id) - massOf(s, id); return o.a * (1 - o.e) * lobe(massOf(s, id) / other); });
        if (met !== null) stop(met, `what becomes of a pair when ${star.name} swells over its companion`);
      }
    }
    this.knownToGyr = knownToGyr; this.whyNot = { before: spec.laid ? 'how the planets of a measured system came together' : 'the planets of a star that is dead today, before it died', after };
    for (const b of s.bodies) if (b.kind !== 'star' && b.kind !== 'moon' && b.orbit && b.about) {
      const { rails, away } = this.follow(b.orbit, b.about, b.mass); this.rails.set(b.id, rails);
      let end: SystemChange | undefined;
      for (const star of starsUnder(s, b.about)) {
        const met = this.swells(star, ageGyr => { const o = this.railAt(b.id, this.momentOf(ageGyr)).orbit; return o.a * (1 - o.e); });
        if (met !== null && met <= knownToGyr && !(end && end.ageGyr <= met)) end = { kind: 'swallowed', ageGyr: met, moment: this.momentOf(met), body: b.id, by: star.id, why: `${star.name} has swollen out to ${b.name}` };
      }
      if (!end && away && away.ageGyr <= knownToGyr) end = { kind: 'thrown out', ageGyr: away.ageGyr, moment: this.momentOf(away.ageGyr), body: b.id, why: `the star that held ${b.name} lost most of its weight at once`, awayMS: away.awayMS };
      if (end) this.ends.set(b.id, end);
    }
    for (const m of s.bodies) if (m.kind === 'moon' && m.orbit && m.about) this.moonFrom(m, bodyOf(s, m.about)!);
    this.changes = [...changes.filter(c => c.ageGyr <= knownToGyr), ...this.ends.values()].sort((a, b) => a.ageGyr - b.ageGyr || (a.body < b.body ? -1 : 1));
  }

  get past(): SystemPast {
    const { today, changes, knownFromGyr, knownToGyr, whyNot, weights, rails, moons, ends } = this;
    return { today, changes, knownFromGyr, knownToGyr, whyNot, weights, rails, moons, ends };
  }

  momentOf(ageGyr: number): Moment { return momentFromDeltaGyr(ageGyr - this.spec.age); }
  private readonly lives = new Map<Body, { at: (ageGyr: number) => StellarPoint; radiiM: Map<number, number> }>();
  private lifeOf(star: Body) {
    let life = this.lives.get(star);
    if (!life) this.lives.set(star, life = { at: lifeOfStar(star, this.spec.age, this.spec.metals), radiiM: new Map() });
    return life;
  }
  track(star: Body, ageGyr: number): StellarPoint { return this.lifeOf(star).at(ageGyr); }

  trackAt(star: Body, moment: Moment): StellarPoint {
    const ageGyr = this.spec.age + elapsedGyr(moment), { deathGyr } = this.track(star, this.spec.age).dates, over = deathGyr <= STELLAR_LAW_END_GYR && moment >= this.momentOf(deathGyr);
    return this.track(star, moment === 0n ? ageGyr : over ? Math.max(ageGyr, deathGyr + 1e-12) : Math.min(ageGyr, deathGyr));
  }

  private weighed(star: Body): Weight[] {
    const now = this.spec.age, at = (gyr: number) => this.track(star, gyr).massSuns * SUN_KG, { dates, initialMassSuns } = this.track(star, now), out: Omit<Weight, 'from'>[] = [], timed = (all: typeof out) => all.filter(w => w.fromGyr <= STELLAR_LAW_END_GYR).map(w => ({ ...w, from: this.momentOf(w.fromGyr) }));
    if (star.gone) return timed([{ fromGyr: 0, massKg: star.mass, sudden: false }]);
    const sudden = initialMassSuns >= 8, last = sudden ? stageEdgesGyr(this.track(star, now)).at(-2)! : dates.deathGyr;
    let from = 0;
    const past: number[] = []; for (let m = star.mass * STEP; m < at(0) && past.length < MOST_STEPS; m *= STEP) past.push(m);
    for (const m of past.reverse()) { const to = solve(from, now, x => at(x) < m); out.push({ fromGyr: from, massKg: m, sudden: false }); from = to; }
    out.push({ fromGyr: from, massKg: star.mass, sudden: false });
    from = now;
    for (let m = star.mass / STEP; m > at(last) && out.length < MOST_STEPS; m /= STEP) out.push({ fromGyr: from = solve(from, last, x => at(x) < m), massKg: m, sudden: false });
    out.push({ fromGyr: dates.deathGyr, massKg: at(dates.deathGyr + 1e-9), sudden });
    return timed(out);
  }
  private together(sources: readonly Body[]): Weight[] {
    const each = sources.map(b => this.weights.get(b.id)!), from = [...new Set(each.flatMap(w => w.map(x => x.fromGyr)))].sort((a, b) => a - b);
    return from.map(fromGyr => ({ fromGyr, from: this.momentOf(fromGyr), massKg: each.reduce((sum, w) => sum + w[indexAt(w, this.momentOf(fromGyr))]!.massKg, 0), sudden: each.some(w => w.some(x => x.fromGyr === fromGyr && x.sudden)) }));
  }
  private follow(today: Orbit, host: string, ownKg: number): { rails: Rail[]; away?: { ageGyr: number; awayMS: number } } {
    const w = this.weights.get(host)!, now = indexAt(w, 0n), kg = (i: number) => w[i]!.massKg + ownKg, rails: Rail[] = [{ from: w[now]!.from, fromGyr: w[now]!.fromGyr, orbit: today, hostKg: w[now]!.massKg }];
    const wider = (o: Orbit, from: number, to: number, t: Moment) => { const next = { ...unfitted(o), a: o.a * kg(from) / kg(to) }; return withPhase(next, kg(to), t, turned(o, kg(from), t)); };
    for (let i = now, o = today; i > 0; i--) { o = wider(o, i, i - 1, w[i]!.from); rails.unshift({ from: w[i - 1]!.from, fromGyr: w[i - 1]!.fromGyr, orbit: o, hostKg: w[i - 1]!.massKg }); }
    for (let i = now + 1, o = today; i < w.length; i++) {
      const t = w[i]!.from;
      if (w[i]!.sudden) {
        const met = kicked(o, kg(i - 1), kg(i), turned(o, kg(i - 1), t));
        if ('awayMS' in met) return { rails, away: { ageGyr: w[i]!.fromGyr, awayMS: met.awayMS } };
        o = withPhase(met.orbit, kg(i), t, met.done);
      } else o = wider(o, i - 1, i, t);
      rails.push({ from: w[i]!.from, fromGyr: w[i]!.fromGyr, orbit: o, hostKg: w[i]!.massKg });
    }
    return { rails };
  }
  private railAt(id: string, moment: Moment): Rail { const r = this.rails.get(id)!; return r[indexAt(r, moment)]!; }

  private swells(star: Body, roomM: (ageGyr: number) => number): number | null {
    if (star.gone) return null;
    // source: OURS, every world of a star asks at the same ages whether it reaches it
    const { at, radiiM } = this.lifeOf(star), radiusM = (gyr: number) => { let r = radiiM.get(gyr); if (r === undefined) radiiM.set(gyr, r = at(gyr).radiusSuns * SUN_M); return r; };
    const over = (gyr: number) => radiusM(gyr) >= roomM(gyr), edges = stageEdgesGyr(this.track(star, this.spec.age));
    let last = this.spec.age;
    if (over(last)) return null;
    for (let k = 1; k < edges.length - 1; k++) for (let i = 0; i <= SAMPLES; i++) {
      const gyr = edges[k - 1]! + (edges[k]! - edges[k - 1]!) * (i / SAMPLES) * (1 - 1e-9);
      if (gyr <= last) continue;
      if (gyr > STELLAR_LAW_END_GYR) return null;
      if (over(gyr)) return solve(last, gyr, over);
      last = gyr;
    }
    return null;
  }

  private moonFrom(m: Body, planet: Body): void {
    const o = m.orbit!, now = this.spec.age, still: MoonWay = { planet: planet.id, perGyr: 0, a65: det.pow(o.a, 6.5) }, leave = this.ends.get(planet.id);
    let way = still, end: SystemChange | undefined = leave && { ...leave, body: m.id, why: `${m.name} went with ${planet.name}: ${leave.why}` };
    const inOrbit = planet.orbit && planet.about && !m.twin && !planet.twin && m.mass < .5 * planet.mass;
    if (inOrbit) {
      const gas = planet.make === 'giant' || planet.make === 'neptune', inward = planet.locked || o.inc > Math.PI / 2 || planet.day > kepler3(o.a, planet.mass + m.mass);
      const law = 19.5 * (gas ? GIVES.gas : GIVES.ground) * m.mass * Math.sqrt(G / planet.mass) * det.whole(planet.radius, 5) * SECONDS_A_GYR;
      const tears = tornAtM(planet, m), p65 = (x: number) => det.pow(x, 6.5);
      const widest = (gyr: number) => { const r = this.railAt(planet.id, this.momentOf(gyr)); return WIDEST_MOON * r.orbit.a * hillFraction(planet.mass / r.hostKg, r.orbit.e) / (1 + o.e); };
      // source: a moon of one great impact began at 3.5 radii (systems/make.ts); the others no nearer than they hold together, no wider than they are held.
      const impact = !gas && !inward && m.make !== 'soot', began = impact ? p65(3.5 * planet.radius) : inward ? p65(widest(now)) : p65(tears), most = Math.max(0, (inward ? began - still.a65 : still.a65 - began) / Math.max(now, YOUNGEST_GYR));
      way = { ...still, perGyr: (inward ? -1 : 1) * (impact ? most : Math.min(law, most)) };
      const first = (gyr: number, kind: 'moon torn apart' | 'moon let go', why: string) => { if (gyr > now && gyr <= this.knownToGyr && !(end && end.ageGyr <= gyr)) end = { kind, ageGyr: gyr, moment: this.momentOf(gyr), body: m.id, by: planet.id, why }; };
      const when = (a: number) => now + (p65(a) - way.a65) / way.perGyr;
      if (way.perGyr < 0) first(when(tears / (1 - o.e)), 'moon torn apart', `the tide drew ${m.name} in until ${planet.name} pulled it to pieces`);
      if (way.perGyr > 0) for (const [i, r] of this.rails.get(planet.id)!.entries()) {
        const to = this.rails.get(planet.id)![i + 1]?.fromGyr ?? STELLAR_LAW_END_GYR, met = Math.max(when(widest(r.fromGyr)), r.fromGyr);
        if (to > now && met < to) { first(met, 'moon let go', `the tide drove ${m.name} out until ${planet.name} could not hold it`); break; }
      }
    }
    this.moons.set(m.id, way);
    if (end) this.ends.set(m.id, end);
  }
  private moonOrbit(m: Body, ageGyr: number): Orbit {
    const { planet, perGyr, a65 } = this.moons.get(m.id)!, now = this.spec.age, kg = bodyOf(this.today, planet)!.mass + m.mass;
    let o = m.orbit!;
    if (!perGyr) return o;
    const k = det.log(Math.max(1e-9, (a65 + perGyr * (ageGyr - now)) / a65)) / 6.5 / det.log(STEP), way = Math.sign(k);
    for (let i = 1; i <= Math.min(MOST_STEPS, Math.floor(Math.abs(k))); i++) {
      const a = m.orbit!.a * det.pow(STEP, way * i), t = this.momentOf(now + (det.pow(a, 6.5) - a65) / perGyr), next = { ...unfitted(o), a };
      o = withPhase(next, kg, t, turned(o, kg, t));
    }
    return o;
  }

  at(moment: Moment): Result<SystemAgeState, SystemAgeFault> {
    const ageGyr = this.spec.age + elapsedGyr(moment), s = this.today;
    if (moment !== 0n) {
      if (ageGyr > STELLAR_LAW_END_GYR) return failed({ kind: 'beyond-law', law: 'stellar-evolution', askedGyr: ageGyr, validFromGyr: 0, validToGyr: STELLAR_LAW_END_GYR });
      if (ageGyr >= this.knownToGyr && this.knownToGyr < STELLAR_LAW_END_GYR) return failed({ kind: 'not-in-yet', what: this.whyNot.after });
      if (ageGyr >= 0 && ageGyr < this.knownFromGyr) return failed({ kind: 'not-in-yet', what: this.whyNot.before });
    }
    const young = this.knownFromGyr > 0
      ? succeeded(null) : this.formation.at(moment, ageGyr, this.changes[0]?.ageGyr ?? Infinity);
    if (!young.ok) return young;
    const formation = young.value;
    const early = formation ? { formation } : {};
    if (ageGyr < 0) return succeeded({ ageGyr, moment, system: formation?.system ?? { ...s, bodies: [], pairs: [], belts: [] }, tracks: new Map(), water: { innerAu: 0, outerAu: 0 }, gone: new Map(), ...early });
    const tracks = new Map(stars(s).map(b => [b.id, this.trackAt(b, moment)])), gone = new Map([...this.ends].filter(([, c]) => c.moment <= moment));
    const system = formation?.system ?? (moment === 0n ? s : this.moved(moment, ageGyr, tracks, gone)), suns = stars(system).reduce((sum, b) => sum + luminosity(b), 0) / SUN_WATTS;
    // source: BARE warmth between which water stays liquid, systems/planet.ts.
    const edge = (kelvin: number) => det.whole(278.3 / kelvin, 2) * Math.sqrt(suns);
    return succeeded({ ageGyr, moment, system: datedFrom(s, system), tracks, water: { innerAu: edge(330), outerAu: edge(235) }, gone, ...early });
  }

  private moved(moment: Moment, ageGyr: number, tracks: ReadonlyMap<string, StellarPoint>, gone: ReadonlyMap<string, SystemChange>): StarSystem {
    const s = this.today, light = (of: StarSystem, id: string) => starsUnder(of, id).reduce((sum, b) => sum + luminosity(b), 0) / SUN_WATTS;
    const sources = stars(s).map((b): Body => {
      const p = tracks.get(b.id)!, weights = this.weights.get(b.id)!, massKg = weights[indexAt(weights, moment)]!.massKg;
      if (p.kind !== 'what-is-left') return { ...b, mass: massKg, radius: p.radiusSuns * SUN_M, temperature: p.temperatureK, warmth: p.temperatureK };
      const u = b.gone ? b.gone.kind === 'neutron star' ? (b.mass / SUN_KG - 1.2) / .4 : (b.day / 86400 - .5) / 2 : chanceLeft(b), since = ageGyr - p.dates.deathGyr;
      return { ...b, ...leavings(p.initialMassSuns, life(p.initialMassSuns) + since, this.spec.metals, u, ownSeed(s, b)) };
    });
    const system: StarSystem = { ...s, bodies: sources, pairs: s.pairs.map(p => ({ ...p, orbit: this.railAt(p.id, moment).orbit })), belts: [] };
    for (const b of s.bodies) {
      if (b.kind === 'star' || gone.has(b.id)) continue;
      const moon = this.moons.has(b.id), round = moon ? bodyOf(s, b.about!)! : b, orbit = moon ? this.moonOrbit(b, ageGyr) : b.orbit && this.railAt(b.id, moment).orbit;
      const next: Body = { ...b, orbit }, was = round.orbit, is = was && round.about ? this.railAt(round.id, moment).orbit : null;
      if (was && is && round.about) warmed(next, light(s, round.about), was, light(system, round.about), is);
      unmeasured(next, b, ageGyr, this.spec.age);
      if (b.locked && orbit && !(b.turnWithOrbit === false && orbit === b.orbit)) {
        const way = Math.sign(b.day) || 1;
        next.day = way * kepler3(orbit.a, moon ? round.mass + b.mass : this.railAt(b.id, moment).hostKg + b.mass);
        if (b.turnWithOrbit === false) next.turn = share(b.turn + way * (orbit.phase - b.orbit!.phase));
      }
      for (const [id, c] of gone) if (c.kind === 'moon torn apart' && c.by === b.id && !next.ring) { const ring = ringOf(b, bodyOf(s, id)!); if (ring) next.ring = ring; }
      system.bodies.push(next);
    }
    for (const belt of s.belts) {
      const w = this.weights.get(belt.about)!, i = indexAt(w, moment), wider = w[indexAt(w, 0n)]!.massKg / w[i]!.massKg;
      if (!w.slice(0, i + 1).some(x => x.sudden)) system.belts.push({ ...belt, inner: belt.inner * wider, outer: belt.outer * wider });
    }
    return system;
  }
}

function warmed(b: Body, before: number, was: Orbit, after: number, is: Orbit): void {
  if (!(before > 0) || before === after && was === is) return;
  const bare = (suns: number, o: Orbit) => balance(Math.max(suns, 1e-12), o.a / AU, 0, o.e), kneaded = (b.tide ?? 0) / STEFAN, now = bare(after, is), then = bare(before, was), cold = b.make === 'ice';
  const water = b.mix?.water ?? (cold ? .45 : b.make === 'sea' ? 1e-3 : 0), solid = b.make === 'rock' || b.make === 'ice' || b.make === 'sea' || b.make === 'cloud';
  const back = bodyAlbedo(b.make, b.air);
  if (solid && surfaceAt(b.air, water, then, cold) === b.make) b.make = surfaceAt(b.air, water, now, cold);
  const sunlit = Math.max(0, det.whole(b.warmth, 4) - kneaded) * det.whole(now / then, 4) * (1 - bodyAlbedo(b.make, b.air)) / (1 - back);
  b.warmth = det.pow(sunlit + kneaded, .25);
}
// source: ESTIMATE, the gases measured today are taken for those of a hundred million years about it: oxygen has stood near its share of today for longer than that
const SAME_GASES_GYR = .1;
const gas = (b: Body) => b.make === 'giant' || b.make === 'neptune';
function ownHeat(b: Body, ageGyr: number): number {
  if (gas(b)) return contractionShare(ageGyr);
  const silicates = b.mix ? 1 - b.mix.iron - b.mix.water : 1;
  return b.mass * silicates * SILICATE_RADIOGENIC_W_KG * radiogenicDecayFactor(ageGyr) + secularCooling(b.mass, b.radius / EARTH_M, ageGyr).secularW;
}
// source: OURS, what was measured today gives way with the date: the heat from within and the warmth of the ground go along with the law's, and what belongs to one kind of ground ends with it
function unmeasured(b: Body, today: Body, ageGyr: number, todayGyr: number): void {
  if (b.surfaceWarmthK !== undefined) b.surfaceWarmthK = measuredGroundK(today, b.make, b.warmth, b.air);
  if (b.intrinsicFluxWm2 !== undefined) b.intrinsicFluxWm2 *= ownHeat(today, ageGyr) / ownHeat(today, todayGyr);
  if (b.make !== today.make) { delete b.bondAlbedo; delete b.seaShare; }
  if (b.mix?.measured && Math.abs(ageGyr - todayGyr) > SAME_GASES_GYR) { const { measured: _measured, ...mix } = b.mix; b.mix = mix; }
}
const bulkKgM3 = (b: Body) => 3 * b.mass / (4 * Math.PI * det.whole(b.radius, 3));
// source: the shared substance table's pull strength of what a moon of each make is chiefly made
const MOON_STUFF: Partial<Record<Body['make'], string>> = { ice: 'clear ice', soot: 'carbonaceous chondrite' };
function tornAtM(planet: Body, moon: Body): number {
  const stuff = stuffById(MOON_STUFF[moon.make] ?? 'ordinary chondrite');
  if (!stuff.ok) return broken(`the shared table holds the stuff of a ${moon.make} moon`);
  return cohesiveLimitM(planet.radius, bulkKgM3(planet), bulkKgM3(moon), moon.radius, stuff.value.strength.pullPa.value);
}
// source: what is left of a torn moon lies inside the distance that tore it; a layer of 100 kg on a square metre hides what is behind it, PRIOR.
function ringOf(planet: Body, moon: Body): Body['ring'] {
  const outer = tornAtM(planet, moon), inner = 1.15 * planet.radius;
  if (!(outer > 1.1 * inner)) return undefined;
  return { inner, outer, depth: Math.min(3, moon.mass / (Math.PI * (outer * outer - inner * inner)) / 100), ice: moon.make === 'ice' ? .9 : .05, seed: (moon.seed ?? 0) & 65535 };
}

const MOST_KEPT = 64, kept = new Map<string, SystemLife>();
// source: OURS, the life of a system is asked for by the spec that the system itself carries as well
const ofToday = new WeakMap<Spec, SystemLife>();
export const knowsPast = (spec: Spec): boolean => ofToday.has(spec) || kept.has(specKey(spec)) || pastsTold.has(specKey(spec));

export function lifeOfSystem(spec: Spec): SystemLife {
  const own = ofToday.get(spec);
  if (own) return own;
  const key = specKey(spec);
  let one = kept.get(key);
  if (!one) {
    const past = pastsTold.get(key);
    one = past ? new SystemLife(spec, past) : dearly('ages of a system', key, () => new SystemLife(spec));
    if (kept.size >= MOST_KEPT) kept.clear();
    kept.set(key, one);
    ofToday.set(one.today.spec, one);
  }
  return one;
}
