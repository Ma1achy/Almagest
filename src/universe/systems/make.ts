import { dearly } from '../../core/tape/dear';
import { hillFraction, rocheLimitM } from '../../core/physics/orbits/roche';
import { solarLuminosityW } from '../../core/physics/constants';
// source: cloud/planet-discs-3 (system.py) and cloud/many-suns (orbit.rs)
import { enrich } from '../elements';
import { solar } from '../time/solar';
import { birthDisc, type BirthDisc } from './orbits/birth-disc';
import { planet } from './air/planet';
import { madeMoon } from './air/moon';
import { feedSeeds, type Seedling } from './orbits/seeds';
import * as det from '../../core/math/det';
import { tape } from '../../core/tape/writer';
import { childOf } from '../../core/random/chain';
import { balance, dwarf, redLight, starOf } from './bodies';
import { planetChances, satelliteChances, type SystemBirth } from './discs/ingredients';
import { annulusSolids, canSupplyWaterIce } from './discs/annulus';
import { beltGrindingTimescaleMyr } from './discs/grinding';
import { variableSystem } from './frequency';
import { KEPT } from './kept';
import { fedHeat, feeding, leavings, spunUp, widowed } from './stars/remnant';
import { acos, Chance, clamp, log10Deterministic, poisson, power, rayleigh, STREAM_IDS, smooth, ten } from './chance';
import { holeSystem } from './stars/hole';
import { youngSystem } from './stars/young';
import { compactSystem } from './stars/compact';
import { laidSystem } from './laid';
import { isSun, sunSystem } from './stars/suns';
import { isPair, pairSystem } from './stars/feeding/record';
import { gassySystem, isGassy } from './air/gassy';
import { crowded, hill, threeStars } from '../../core/physics/orbits/stability';
import { room } from './orbits/stable';
import { AU, DAY, EARTH_KG, SUN_KG, SUN_M, luminosity, massOf, shortestDay, starsUnder, type Belt, type Body, type Orbit, type Pair, type Spec, type StarSystem } from './record';
import { gravityM3KgS2 as G, kepler3 } from '../../core/physics/orbits/period';

const TAU = 2 * Math.PI, SUN_W = solarLuminosityW, EARTHS = SUN_KG / EARTH_KG, JUP = 317.83, pow = det.pow;
const OWN = { hot: 0, giant: 8, tight: 16, rocky: 32, icy: 48, twin: 64 } as const, WORLDS = 64, SMALL = 2048, COMETS = 4096;
// source: ESTIMATE, tuned to ~1300 fed holes per Milky Way (Corral-Santana et al. 2016)
const CLOSE = 6e-5;
// source: ESTIMATE, double-planet rate (models: Ochiai et al. 2014)
const TWINS = { ground: .02, gas: .01 } as const;
const PASSING_PC_PER_YR = 4.09e-5, PC_AU = 206265;
/** Widest orbits that last at a place, AU: planets, to a third of the nearest passage expected in the system's life; pairs of stars, by many weak ones (Binney and Tremaine 2008, 8.4). */
function lasting(spec: Spec): { planets: number; pairs: number } {
  if (spec.crowd === undefined) return { planets: Infinity, pairs: 2e4 };
  const n = .001 * ten(spec.crowd / 4), gyr = Math.max(spec.age, .01);
  return { planets: PC_AU / Math.sqrt(Math.PI * n * PASSING_PC_PER_YR * gyr * 1e9) / 3, pairs: clamp(1e4 * 15 / gyr * .15 / n, 1, 2e4) };
}

// source: Raghavan et al. 2010
export const companionShare = (mass: number) => clamp(.46 * pow(mass, .45), .2, .9);
function starCount(c: Chance, mass: number, multiples = 1, birth?: SystemBirth): number {
  const u = c.u(STREAM_IDS.stars, 0, 0), more = Math.min(1, companionShare(mass) * multiples), k = (u - (1 - more)) / more;
  if (birth) birth.companion = more;
  return u < 1 - more ? 1 : k < .74 ? 2 : k < .93 ? 3 : k < .975 ? 4 : k < .99 ? 5 : 6;
}

function shared(light: number, age: number, parts: readonly number[]): ReturnType<typeof starOf> {
  const glow = (m: number) => { const d = dwarf(Math.max(.08, m)); return redLight(d.radius, d.temperature); }, rest = (m: number) => parts.reduce((a, q) => a + glow(q * m), 0);
  let lo = 0, hi = light;
  for (let i = 0; parts.length && i < 48; i++) { const x = (lo + hi) / 2; if (x + rest(starOf(x, age).mass) < light) lo = x; else hi = x; }
  return starOf(parts.length ? Math.max((lo + hi) / 2, light * 1e-3) : light, age);
}

function makeStars(c: Chance, spec: Spec, birth?: SystemBirth): { bodies: Body[]; pairs: Pair[]; root: string } {
  const seen = spec.light === undefined || spec.dead ? undefined : starOf(spec.light, spec.age), n0 = seen?.mass ?? spec.mass, n = spec.dead ? 1 : clamp(Math.round(spec.stars ?? starCount(c, n0, spec.multiples, birth)), 1, 6), wide = lasting(spec).pairs, old = pow(10 / Math.max(spec.age, 1e-3), .4);
  const widow = n > 1 ? widowed(n0, spec.age) : null, gone = spec.dead ?? (widow && c.u(STREAM_IDS.dead, 0, 0) < widow.share ? widow.birth(c.u(STREAM_IDS.dead, 0, 1)) : 0), lost = spec.dead ? 0 : 1;
  for (let go = 0; go < (spec.crowd === undefined ? 200 : 40); go++) {
    const k = go * 64, part = Array.from({ length: n }, (_, i) => i ? .1 + .88 * c.u(STREAM_IDS.stars, k + i, 0) : 1), own = seen && shared(spec.light!, spec.age, part.slice(gone ? 2 : 1)), mass = own?.mass ?? spec.mass, bodies: Body[] = [], pairs: Pair[] = [];
    let left: { id: string; mass: number }[] = [];
    for (let i = 0; i < n; i++) {
      const m = i ? Math.max(.08, mass * part[i]!) : mass, d = i || !own ? dwarf(i ? m : Math.min(m, old)) : own, id = 'ABCDEF'[i]!;
      const r = d.radius * SUN_M;
      bodies.push({ id, name: n > 1 ? `Star ${id}` : 'Star', kind: 'star', make: 'star', about: null, orbit: null, mass: m * SUN_KG, radius: r, temperature: d.temperature,
        day: DAY * clamp(25 * pow(spec.age / 4.6, .5) * pow(m, -1.2), .4, 90), tilt: .1 * c.u(STREAM_IDS.spin, 900 + i, 0), lean: TAU * c.u(STREAM_IDS.spin, 900 + i, 1), turn: c.u(STREAM_IDS.spin, 900 + i, 2), locked: false, warmth: d.temperature, air: 0, seed: childOf(spec.seed, 'body', i),
        ...gone && i === lost ? leavings(gone, spec.age, spec.metals, c.u(STREAM_IDS.dead, 0, 2), childOf(spec.seed, 'body', i)) : {} });
      left.push({ id, mass: bodies[i]!.mass / SUN_KG });
    }
    const top = spec.crowd === undefined ? 8 : log10Deterministic(365.25 * Math.sqrt(wide * wide * wide / (1.5 * mass)));
    const days = Array.from({ length: n - 1 }, (_, i) => { let x = 5.03 + 2.28 * c.n(STREAM_IDS.stars, k + 16 + i, 0); for (let t = 1; x > top && t < 40; t++) x = 5.03 + 2.28 * c.n(STREAM_IDS.stars, k + 16 + i, 5 + t); return clamp(x, .3, Math.min(8, Math.max(top, .3))); }).sort((a, b) => a - b);
    let fine = true;
    for (let i = 0; i < n - 1; i++) {
      const x = left.shift()!, y = left.splice(left.length > 1 && i === 0 && c.u(STREAM_IDS.stars, k + 32, 0) < .3 ? 1 : 0, 1)[0]!, dead = !!gone && !spec.dead && [x.id, y.id].includes('B'), lean = gone && dead ? gone < 8 : false; let all = (x.mass + y.mass) * SUN_KG;
      // source: Nebot Gomez-Moran et al. 2011
      const close = dead && c.u(STREAM_IDS.dead, k + 1, 0) < (lean ? .25 : CLOSE), t = (close ? ten(clamp(-.3 + .45 * c.n(STREAM_IDS.dead, k + 1, 1), -1, 1.2)) : ten(days[i]!)) * DAY;
      let e = close || days[i]! < 1.05 ? 0 : clamp(.4 + .22 * c.n(STREAM_IDS.stars, k + 16 + i, 1), 0, .85) * smooth(1, 2.2, days[i]!), grown = lean && !close ? (gone + x.mass + y.mass - bodies[1]!.mass / SUN_KG) / (x.mass + y.mass) : 1; let a = pow(G * all * t * t / (TAU * TAU), 1 / 3) * grown;
      const eater = dead && x.id.length + y.id.length === 2 ? bodies[1]! : null, giver = eater && bodies.find(b => b.id === (x.id === 'B' ? y.id : x.id))!; let fed = eater && giver && feeding(giver, eater, a * (1 - e));
      if (fed && fed !== 'merged' && eater?.compact?.kind === 'neutron star') {
        Object.assign(eater, spunUp(eater, giver!.mass, fed.rate, c.u(STREAM_IDS.dead, k + 1, 2), childOf(spec.seed, 'body', 1))); (x.id === 'B' ? x : y).mass = eater.mass / SUN_KG; all = (x.mass + y.mass) * SUN_KG;
        fed = feeding(giver!, eater, 0) ?? fed;
      }
      if (fed && fed !== 'merged') { a = fed.a; e = 0; }
      const orbit: Orbit = { a, e, inc: a < 40 * AU ? rayleigh(c.u(STREAM_IDS.stars, k + 16 + i, 2), .06) : acos(1 - c.u(STREAM_IDS.stars, k + 16 + i, 2)), node: TAU * c.u(STREAM_IDS.stars, k + 16 + i, 3), peri: TAU * c.u(STREAM_IDS.stars, k + 16 + i, 4), phase: c.u(STREAM_IDS.stars, k + 16 + i, 5) };
      const id = x.id + y.id, sizes = [x.id, y.id].reduce((s, q) => s + (bodies.find(b => b.id === q)?.radius ?? 0), 0);
      if (fed === 'merged' || !eater && a * (1 - e) < 3 * sizes || a > wide * AU || lean && !close && a * (1 - e) < 3 * grown * AU) fine = false;
      for (const [q, other] of [[x, y], [y, x]] as const) { const p = pairs.find(p => p.id === q.id); if (p && a / p.orbit.a < 1.1 * threeStars(other.mass / q.mass, e)) fine = false; }
      if (fine && eater && giver && fed && fed !== 'merged') {
        giver.feeds = { to: eater.id, rate: fed.rate }; giver.day = kepler3(a, all); giver.tilt = 0; giver.locked = true;
        if (eater.compact?.kind === 'white dwarf') { const T = Math.max(eater.temperature, fedHeat(fed.rate, eater.mass / SUN_KG)); eater.temperature = eater.warmth = eater.compact.pole = eater.compact.belt = T; }
      }
      pairs.push({ id, members: [x.id, y.id], about: null, orbit });
      left.unshift({ id, mass: x.mass + y.mass });
    }
    if (fine) return { bodies, pairs, root: left[0]!.id };
  }
  return makeStars(new Chance(c.lo, c.hi), { ...spec, stars: Math.max(1, n - 1) });
}

const axis = (m: number, days: number) => pow(m * det.whole(days / 365.25, 2), 1 / 3);

function plan(c: Chance, massSuns: number, chances: ReturnType<typeof planetChances>, id: string, birth?: SystemBirth): Seedling[] {
  const out: Seedling[] = [];
  if (c.u(STREAM_IDS.giant, 0, 0) < chances.hot) out.push({ a: axis(massSuns, power(c.u(STREAM_IDS.giant, 60, 0), 1.5, 10, .9)), m: power(c.u(STREAM_IDS.giant, 60, 1), 80, 1600, -.2), e: 0, sort: 'hot', own: OWN.hot });
  // source: Fulton et al. 2021 (arXiv:2105.11584)
  if (c.u(STREAM_IDS.giant, 0, 1) < chances.giant) {
    const n = 1 + Number(c.u(STREAM_IDS.giant, 61, 0) < .38) + Number(c.u(STREAM_IDS.giant, 61, 1) < .12), mid = 3.8 * Math.sqrt(massSuns);
    const where = Array.from({ length: n }, (_, k) => c.u(STREAM_IDS.giant, k, 0) < .42 ? power(c.u(STREAM_IDS.giant, k, 4), .15, mid, .95) : power(c.u(STREAM_IDS.giant, k, 4), mid, 60, -.8)).sort((a, b) => a - b);
    let last = 0;
    where.forEach((a, k) => {
      a = Math.max(a, last * (1.5 + .6 * c.u(STREAM_IDS.giant, k, 3))); last = a;
      out.push({ a, m: power(c.u(STREAM_IDS.giant, k, 1), 30, 13 * JUP, -.45) * (massSuns > .6 ? 1 : pow(massSuns / .6, .6)), e: Math.min((1 - pow(1 - c.u(STREAM_IDS.giant, k, 2), 1 / 2.79)) * (n === 1 ? 1 : .35), .8), sort: 'giant', own: OWN.giant + k });
    });
  }
  const cold = out.filter(g => g.sort === 'giant'), hot = out.length > cold.length, first = Math.min(...cold.map(g => g.a * (1 - g.e!)), 1e9);
  const chance = hot ? 0 : chances.tight(cold.some(g => g.a > 1 && g.a < 10));
  birth?.tight.set(id, chance);
  const tight = !hot && c.u(STREAM_IDS.inner, 90, 0) < chance;
  const family = (from: number, count: number, a: number, size: number, gap: number, least: number, wide: number, most: number, sort: 'tight' | 'rocky', end: number) => {
    let last = 0;
    for (let k = 0; k < count; k++) {
      const mass = ten(clamp(size + wide * c.n(STREAM_IDS.inner, from + k, 0), -2, most));
      if (k) { const x = Math.min(Math.max(gap * det.exp(.3 * c.n(STREAM_IDS.inner, from + k, 1)), least) * hillFraction((last + mass) / (massSuns * EARTHS)) / 2, .45); a *= (1 + x) / (1 - x); }
      if (a > end) break;
      last = mass; out.push({ a, m: mass, e: null, sort, own: OWN[sort] + k });
    }
  };
  if (tight) family(1, 2 + poisson(c.u(STREAM_IDS.inner, 0, 0), 2.9 - 1.3 * smooth(.35, .95, massSuns), 7), axis(massSuns, Math.max(ten(.95 + .42 * c.n(STREAM_IDS.inner, 0, 1)) * pow(massSuns, .15), .8)), log10Deterministic(4.7 * Math.sqrt(massSuns)) + .34 * c.n(STREAM_IDS.inner, 0, 2), 21 * det.exp(.3 * c.n(STREAM_IDS.inner, 0, 3)), 10, .22, 1.3, 'tight', Math.min(first * .62, 1.1 * Math.sqrt(massSuns)));
  // source: Zhu et al. 2018 (arXiv:1802.09526)
  if ((!tight || c.u(STREAM_IDS.inner, 90, 1) < .3) && c.u(STREAM_IDS.inner, 90, 2) < chances.rocky) {
    const beyond = Math.max(...out.filter(p => p.sort === 'tight').map(p => 1.6 * p.a), hot ? .4 : 0);
    family(33, 1 + poisson(c.u(STREAM_IDS.inner, 32, 0), 2.6, 6), Math.max(beyond, .52 * pow(massSuns, .8) * det.exp(.42 * c.n(STREAM_IDS.inner, 32, 1))), log10Deterministic(.3 * Math.sqrt(massSuns)) + .15 * c.n(STREAM_IDS.inner, 32, 2), 33, 12, .25, .6, 'rocky', Math.min(first * .62, 2.4 * pow(massSuns, .7)));
  }
  const inner = Math.max(...out.filter(p => p.sort !== 'giant').map(p => p.a), .3), far = Math.max(...cold.filter(g => g.a > 1).map(g => g.a), 0);
  for (let k = 0; k < poisson(c.u(STREAM_IDS.outer, 0, 0), chances.icyMean, 5); k++) {
    let lo = Math.max(chances.icyFromAu, 1.6 * inner);
    if (far && c.u(STREAM_IDS.outer, k + 1, 2) < .75) lo = 1.45 * far;
    out.push({ a: power(c.u(STREAM_IDS.outer, k + 1, 0), lo, Math.max(45 * pow(massSuns, .3), 2.5 * lo), 0), m: ten(clamp(log10Deterministic(8.5 * Math.sqrt(massSuns)) + .38 * c.n(STREAM_IDS.outer, k + 1, 1), -.5, 1.5)), e: null, sort: 'icy', own: OWN.icy + k });
  }
  return out.sort((a, b) => a.a - b.a);
}

function settle<T extends { mass: number; orbit: Orbit }>(all: T[], host: number, lo: number, hi: number, least: number): T[] {
  let left = all.filter(p => p.orbit.a > 1.05 * lo && p.orbit.a < .95 * hi);
  for (const p of left) p.orbit.e = Math.max(0, Math.min(p.orbit.e, .99 * (1 - lo / p.orbit.a), .99 * (hi / p.orbit.a - 1)));
  for (let go = 0; go < 400; go++) {
    const i = crowded(left, host, least);
    if (i < 0) return left;
    const [p, q] = [left[i]!, left[i + 1]!];
    if (go % 12 < 11 && q.orbit.a - p.orbit.a > least * hill(p.mass, q.mass, p.orbit.a, q.orbit.a, host)) for (const x of left) { x.orbit.e *= .8; x.orbit.inc *= .9; }
    else left = left.filter(x => x !== (p.mass < q.mass ? p : q));
  }
  return left.slice(0, 1);
}

const roundTo = (x: number, digits = 6) => Number(x.toPrecision(digits));

function company(c: Chance, p: Body, j: number, host: number, watts: number, disc: BirthDisc, spec: Spec, birth?: SystemBirth): Body[] {
  const parent = { ...p, orbit: p.orbit! };
  const sub = c.child(STREAM_IDS.moon, j), hold = parent.orbit.a * hillFraction(p.mass / host, parent.orbit.e), out: Body[] = [], chances = satelliteChances(p);
  const add = (mass: number, a: number, e: number, inc: number, stuff: 'rock' | 'ice' | 'soot', k: number) => {
    const rho = stuff === 'rock' ? 3300 : 1900;
    if (!(a * (1 + e) < .42 * hold && a > rocheLimitM(p.radius, 3 * p.mass / (4 * Math.PI * det.whole(p.radius, 3)) / rho, 'fluid')) || !(mass > 1e13)) return;
    const orbit = { a: roundTo(a), e: roundTo(e), inc: roundTo(inc), node: roundTo(TAU * sub.u(2, k, 2)), peri: roundTo(TAU * sub.u(2, k, 3)), phase: roundTo(sub.u(2, k, 4)) };
    const base = { id: '', name: '', kind: 'moon' as const, about: p.id, orbit, mass: roundTo(mass), temperature: 0, day: kepler3(orbit.a, p.mass + mass), tilt: 0, lean: 0, turn: 0, locked: true, seed: childOf(p.seed!, 'body', k) };
    if (stuff === 'soot' || mass < 5e18) { out.push({ ...base, make: stuff, radius: roundTo(pow(3 * mass / (4 * Math.PI * 1600), 1 / 3)), warmth: p.warmth, air: 0 }); return; }
    out.push(madeMoon(base, parent, disc, spec, childOf(base.seed, 'world'), host, watts, stuff === 'ice', sub.n(STREAM_IDS.air, k, 1)));
  };
  birth?.satellites.set(p.id, chances);
  if (chances.disc) {
    const n = 1 + poisson(sub.u(1, 0, 1), p.make === 'giant' ? 3.4 : 2.4, 8), share = Array.from({ length: n }, (_, k) => ten(.5 * sub.n(1, 1 + k, 0))), all = share.reduce((a, b) => a + b, 0), total = ten(-3.85 + .3 * sub.n(1, 0, 0)) * p.mass;
    let a = p.radius * (4.5 + 3 * sub.u(1, 0, 2));
    for (let k = 0; k < n; k++) {
      add(total * share[k]! / all, a, rayleigh(sub.u(2, k, 0), .004), rayleigh(sub.u(2, k, 1), .006), a < 7 * p.radius && p.mass > 200 * EARTH_KG || p.warmth > 700 ? 'rock' : 'ice', k);
      a *= sub.u(1, 1 + k, 2) < .45 ? 1.59 : 1.45 + .9 * sub.u(1, 1 + k, 3);
    }
    for (let k = 0; k < poisson(sub.u(1, 0, 3), 1.2, 4); k++) add(p.mass * ten(-9 + 1.1 * sub.n(1, 32 + k, 0)), hold * (.12 + .2 * sub.u(1, 32 + k, 1)), Math.min(.6, rayleigh(sub.u(2, 16 + k, 0), .25)), acos(1 - 2 * sub.u(2, 16 + k, 1)), 'soot', 16 + k);
  } else if (sub.u(1, 0, 4) < chances.impact) {
    const mass = p.mass * ten(-2.1 + .45 * sub.n(1, 0, 5)), grow = 6.5 * 3 * .0105 * ten(.35 * sub.n(1, 0, 6)) * mass * Math.sqrt(G / p.mass) * det.whole(p.radius, 5) * spec.age * 3.15576e16;
    add(mass, pow(pow(3.5 * p.radius, 6.5) + grow, 1 / 6.5), rayleigh(sub.u(2, 0, 0), .03), rayleigh(sub.u(2, 0, 1), .06), 'rock', 0);
  } else if (sub.u(1, 0, 7) < chances.capture) for (let k = 0; k < 2; k++) add(ten(16 + .6 * sub.n(1, 40 + k, 0)), p.radius * (2.8 + 5 * sub.u(1, 40 + k, 1)), rayleigh(sub.u(2, k, 0), .008), rayleigh(sub.u(2, k, 1), .02), 'soot', k);
  if (chances.rings) {
    const icy = p.warmth < 150 && canSupplyWaterIce(disc);
    // source: bulk densities for porous ice and rock ring material in this maker
    const particleDensityKgM3 = icy ? 540 : 1500;
    const densityKgM3 = 3 * p.mass / (4 * Math.PI * det.whole(p.radius, 3));
    const outer = rocheLimitM(p.radius, densityKgM3 / particleDensityKgM3, 'fluid');
    const inner = p.radius * (1.15 + .3 * sub.u(1, 0, 11)), bright = sub.u(1, 0, 8) < chances.bright;
    if (outer > 1.1 * inner) p.ring = { inner: roundTo(inner), outer: roundTo(outer), depth: roundTo(ten(bright ? -.1 + .3 * sub.n(1, 0, 9) : -4.5 + 1.8 * sub.u(1, 0, 10)), 3), ice: icy ? bright ? .95 : .25 : 0, seed: Math.floor(sub.u(1, 0, 12) * 65536) };
  }
  out.sort((a, b) => a.orbit!.a - b.orbit!.a);
  const strays = out.filter(b => b.make === 'soot'), kept = settle(out.filter(b => b.make !== 'soot').map(b => ({ mass: b.mass, orbit: b.orbit!, b })), p.mass, p.radius * 2, .4 * hold, 5).map(x => x.b);
  return [...kept, ...strays].sort((a, b) => a.orbit!.a - b.orbit!.a).map((b, k) => ({ ...b, id: `${p.id}-${'abcdefghijklmnop'[k]}`, name: `Moon ${p.name.replace(/^\D+/, '')}${'abcdefghijklmnop'[k]}` }));
}

export const keptAs = (s: Spec) => variableSystem(s) ? '' : JSON.stringify([s.seed, s.mass, s.age, s.metals, s.stars ?? null, s.light ?? null]);
export const makeSystem = (spec: Spec): StarSystem => formSystem(spec);
// source: OURS, a system carries the spec with the stuff it was made of, and whoever asks by that very spec is given the system that carries it
const formedBy = new WeakMap<Spec, StarSystem>();
export const keepFormed = (system: StarSystem): void => { formedBy.set(system.spec, system); };
export const systemOf = (spec: Spec): StarSystem => formedBy.get(spec) ?? formSystem(spec);
export function formSystem(spec: Spec, birth?: SystemBirth): StarSystem {
  return dearly('births of a system', [spec.seed, spec.mass, spec.age, spec.metals].join('/'), () => formed(spec, birth));
}

function formed(spec: Spec, birth?: SystemBirth): StarSystem {
  if (spec.laid) return laidSystem(spec.laid);
  if (spec.fed) return holeSystem(spec);
  if (spec.birth) return youngSystem(spec);
  if (spec.compact) return isPair(spec.compact) ? pairSystem(spec) : isGassy(spec.compact) ? gassySystem(spec) : isSun(spec.compact) ? sunSystem(spec) : compactSystem(spec);
  const known = KEPT[keptAs(spec)]; if (known) return { spec, ...structuredClone(known) };
  const c = new Chance(spec.seed >>> 0, Math.floor(spec.seed / 4294967296) >>> 0), { bodies, pairs } = makeStars(c, spec, birth), s: StarSystem = { spec, bodies, pairs, belts: [] };
  tape?.step('stars', spec, { bodies, pairs });
  const close = pairs.filter(p => p.orbit.a < AU && p.members.every(m => bodies.some(b => b.id === m))), taken = new Set(close.flatMap(p => p.members)), hosts = [...close.map(p => p.id), ...bodies.filter(b => !taken.has(b.id)).map(b => b.id)].sort((a, b) => massOf(s, b) - massOf(s, a));
  const elements = spec.elements ?? enrich(solar, spec.metals);
  s.spec = { ...spec, elements };
  keepFormed(s);
  const discs: NonNullable<StarSystem['discs']> = s.discs = {};
  let count = 0; const far = lasting(spec).planets;
  for (const [h, id] of hosts.entries()) {
    const host = massOf(s, id), suns = host / SUN_KG, under = starsUnder(s, id), letter = under[0]!.id.charCodeAt(0) - 65, sub = h ? c.child(STREAM_IDS.plane, letter) : c, watts = under.reduce((a, b) => a + luminosity(b), 0), gone = under.find(b => b.gone)?.gone, [near, widest] = room(s, id), hi = Math.min(widest, far * AU);
    if (gone && gone.kind !== 'white dwarf') continue;
    const drift = gone ? (gone.born + suns - under.find(b => b.gone)!.mass / SUN_KG) / suns : 1, lo = gone ? Math.max(near, 3 * drift * AU) : near;
    // Close company robs a star of the disc that planets grow in (Moe and Kratter 2021).
    if (h && widest < 1e30 && sub.u(STREAM_IDS.plane, 0, 0) > clamp(.15 + .85 * log10Deterministic(widest / AU / 3) / 1.3, .1, 1)) continue;
    const massSuns = Math.min(suns * drift, 8), disc = discs[id] = birthDisc(massSuns, spec.age, elements);
    const chances = planetChances(massSuns, spec.metals, spec.planets ?? 1, disc, spec.giants);
    birth?.hosts.set(id, chances);
    tape?.step('disc of ' + id, { mass: massSuns, age: spec.age, elements }, { disc, chances });
    const seeds = plan(sub, massSuns, chances, id, birth).map(p => ({ ...p, a: p.a * drift })).filter(p => p.a * AU > lo && p.a * AU < hi && p.a * AU > 2.5 * Math.max(...under.map(b => b.radius))), n = Math.max(1, seeds.filter(p => p.sort === 'tight' || p.sort === 'rocky').length);
    const sway = Math.min(.2, .031 * pow(n / 5, -1.74)), tip = clamp(.0314 * pow(n / 5, -1.9), .009, .2);
    const fed = feedSeeds(seeds, sub, disc, drift, spec.wet ?? 1, OWN.twin, TWINS);
    tape?.step('seeds of ' + id, { chances, inner: lo / AU, outer: hi / AU }, { seeds: fed });
    const bodySeed = (own: number) => childOf(spec.seed, 'body', WORLDS + 128 * letter + own);
    const settled = settle(fed.map(p => {
      const b = planet(sub, p, bodySeed(p.own), id, host, watts, spec, sway, tip);
      const chance = b.make === 'giant' || b.make === 'neptune' ? TWINS.gas : TWINS.ground;
      const two = p.twin && !b.locked && sub.u(STREAM_IDS.twin, p.own, 0) < chance;
      const other = two && p.twin && planet(sub, p.twin, bodySeed(p.twin.own), '', host, watts, spec, sway, tip);
      const twin = other && pair(sub, b, other, p.own, host) ? other : null;
      return { mass: b.mass + (twin?.mass ?? 0), orbit: b.orbit!, b, p, twin };
    }), host, lo, hi, 8), made = settled.map(x => x.b);
    for (const { b, p, twin } of settled) {
      if (bodies.length > 60) break;
      Object.assign(b, { id: `${id}${++count}`, name: `Planet ${count}`, day: b.locked ? kepler3(b.orbit!.a, host + b.mass) : b.day });
      if (twin) bodies.push(b, Object.assign(twin, { id: `${b.id}-a`, name: `Twin of planet ${count}`, about: b.id }));
      else bodies.push(b, ...company(sub, b, p.own, host, watts, disc, spec, birth));
    }
    tape?.step('planets of ' + id, { inner: lo / AU, outer: hi / AU, watts }, { bodies });
    s.belts.push(...belts(sub, s, id, letter, suns, watts, made, hi, disc, drift));
    if (h === 0) guests(sub, s, id, letter, watts, Math.min(hi, 60 * AU));
    tape?.step('belts and comets of ' + id, { suns, watts }, { bodies: s.bodies, belts: s.belts });
  }
  return s;
}

function pair(c: Chance, p: Body, q: Body, j: number, host: number): boolean {
  const hold = p.orbit!.a * hillFraction((p.mass + q.mass) / host, p.orbit!.e), lo = 2.6 * (p.radius + q.radius), hi = Math.min(.25 * hold, 12 * (p.radius + q.radius));
  if (!(hi > lo)) return false;
  const a = lo * pow(hi / lo, c.u(STREAM_IDS.twin, j, 2)); q.kind = 'moon'; q.twin = true; q.locked = true; q.tilt = q.lean = q.turn = 0;
  q.orbit = { a: roundTo(a), e: 0, inc: 0, node: roundTo(TAU * c.u(STREAM_IDS.twin, j, 3)), peri: 0, phase: roundTo(c.u(STREAM_IDS.twin, j, 4)) }; p.day = roundTo(q.day = kepler3(q.orbit.a, p.mass + q.mass)); return true;
}

function belts(c: Chance, s: StarSystem, about: string, letter: number, suns: number, watts: number, made: Body[], hi: number, disc: BirthDisc, drift: number): Belt[] {
  const out: Belt[] = [], put = (k: number, r: number, wide: number, expectedMassKg: number, inc: number, node: number) => {
    if (r * (1 + wide / 2) > hi) return;
    const inner = roundTo(r * (1 - wide / 2));
    const outer = Math.min(roundTo(r * (1 + wide / 2)), disc.settlingAu * AU * drift);
    if (!(outer > inner)) return;
    const available = annulusSolids(disc, inner / (AU * drift), outer / (AU * drift));
    if (!(available.massKg > 0)) return;
    const ice = available.iceKg / available.massKg, name = ice > 0.3 ? 'Ice belt' : 'Rock belt';
    const ageing = 1 + s.spec.age * 1000 / beltGrindingTimescaleMyr((inner + outer) / (2 * AU));
    const mass = Math.min(roundTo(expectedMassKg), available.massKg / ageing);
    const id = `${about}~${k}`;
    out.push({ id, name, about, inner, outer, thick: .05 + .1 * c.u(STREAM_IDS.belt, k, 0), inc, node, mass, ice });
    for (let i = 0; i < 1 + poisson(c.u(STREAM_IDS.belt, k, 1), .8, 2); i++) {
      const m = mass * .25 * power(c.u(STREAM_IDS.belt, 20 * k + i, 0), .02, 1, -.5);
      const a = clamp(roundTo(inner + (outer - inner) * c.u(STREAM_IDS.belt, 20 * k + i, 1)), inner, outer);
      const orbit = { a, e: roundTo(rayleigh(c.u(STREAM_IDS.belt, 20 * k + i, 2), .07)), inc: roundTo(rayleigh(c.u(STREAM_IDS.belt, 20 * k + i, 3), .12)), node: roundTo(TAU * c.u(STREAM_IDS.belt, 20 * k + i, 4)), peri: roundTo(TAU * c.u(STREAM_IDS.belt, 20 * k + i, 5)), phase: roundTo(c.u(STREAM_IDS.belt, 20 * k + i, 6)) };
      const dwarfs = s.bodies.filter(b => b.kind === 'dwarf').length + 1;
      s.bodies.push({ seed: childOf(s.spec.seed, 'body', SMALL + 128 * letter + 20 * k + i), id: `${about}d${dwarfs}`, name: `Small world ${dwarfs}`, kind: 'dwarf', make: ice > .3 ? 'ice' : 'rock', about, orbit, mass: roundTo(m), radius: roundTo(pow(3 * m / (4 * Math.PI * (ice > .3 ? 1850 : 2300)), 1 / 3)), temperature: 0, day: roundTo(Math.max(DAY * ten(-.4 + .3 * c.n(STREAM_IDS.belt, 20 * k + i, 7)), shortestDay(m, pow(3 * m / (4 * Math.PI * (ice > .3 ? 1850 : 2300)), 1 / 3)))), tilt: roundTo(acos(1 - 2 * c.u(STREAM_IDS.belt, 20 * k + i, 8))), lean: roundTo(TAU * c.u(STREAM_IDS.belt, 20 * k + i, 9)), turn: 0, locked: false, warmth: roundTo(balance(watts / SUN_W, a / AU, ice > .3 ? .4 : .1, 0), 4), air: 0 });
    }
  };
  const big = made.find(p => (p.make === 'giant' || p.make === 'neptune') && p.orbit!.a > 1.5 * AU), last = made[made.length - 1];
  if (big) { const r = .53 * big.orbit!.a * (1 - big.orbit!.e), within = Math.max(...made.filter(p => p.orbit!.a < big.orbit!.a).map(p => p.orbit!.a * (1 + p.orbit!.e)), 0); if (r > 1.25 * within) put(1, r, .28, 3e21 * ten(c.n(STREAM_IDS.belt, 1, 5)), big.orbit!.inc, big.orbit!.node); }
  const r = Math.max(last ? 1.45 * last.orbit!.a * (1 + last.orbit!.e) : 0, 28 * AU * pow(suns, .3) * ten(.2 * c.n(STREAM_IDS.belt, 2, 5)));
  put(2, r, .3 + .3 * c.u(STREAM_IDS.belt, 2, 6), 1.5e23 * ten(.8 * c.n(STREAM_IDS.belt, 2, 7)), last?.orbit!.inc ?? 0, last?.orbit!.node ?? 0);
  return out;
}
function guests(c: Chance, s: StarSystem, about: string, letter: number, watts: number, far: number): void {
  const warm = AU * Math.sqrt(watts / SUN_W), star = Math.max(...starsUnder(s, about).map(b => b.radius)), least = Math.max(room(s, about)[0], 4 * star);
  for (let k = 0; k < 1 + poisson(c.u(STREAM_IDS.comet, 0, 0), 1.2, 3); k++) {
    const q = Math.max(least, warm * power(c.u(STREAM_IDS.comet, k + 1, 0), .3, 2.5, .5)), Q = Math.max(q * 4, far * (.2 + .7 * c.u(STREAM_IDS.comet, k + 1, 1))), r = 1e3 * power(c.u(STREAM_IDS.comet, k + 1, 2), 1, 20, -1.5);
    if (Q > room(s, about)[1]) continue;
    const orbit = { a: roundTo((q + Q) / 2), e: roundTo((Q - q) / (Q + q)), inc: roundTo(acos(1 - (c.u(STREAM_IDS.comet, k + 1, 3) < .7 ? .1 : 2) * c.u(STREAM_IDS.comet, k + 1, 4))), node: roundTo(TAU * c.u(STREAM_IDS.comet, k + 1, 5)), peri: roundTo(TAU * c.u(STREAM_IDS.comet, k + 1, 6)), phase: roundTo(c.u(STREAM_IDS.comet, k + 1, 7)) };
    s.bodies.push({ seed: childOf(s.spec.seed, 'body', COMETS + 16 * letter + k), id: `${about}c${k + 1}`, name: `Comet ${k + 1}`, kind: 'comet', make: 'soot', about, orbit, mass: roundTo(4 / 3 * Math.PI * det.whole(r, 3) * 500), radius: roundTo(r), temperature: 0, day: roundTo(Math.max(3600 * ten(1.1 + .3 * c.n(STREAM_IDS.comet, k + 1, 0)), shortestDay(4 / 3 * Math.PI * det.whole(r, 3) * 500, r))), tilt: roundTo(acos(1 - 2 * c.u(STREAM_IDS.comet, k + 1, 8))), lean: 0, turn: 0, locked: false, warmth: roundTo(balance(watts / SUN_W, orbit.a / AU, .04, 0), 4), air: 0 });
  }
}
