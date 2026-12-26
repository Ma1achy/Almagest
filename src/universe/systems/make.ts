/**
 * A star system from a seed. Rules of formation and their numbers are those of cloud/planet-discs-3 (system.py: giants, tight families, loose rocky
 * planets, ice beyond the snow line, moons from discs, impacts and capture) and cloud/many-suns (orbit.rs: how many stars, how wide). Made once; what
 * would not last is calmed or left out before anyone sees it (stable.ts). Every body draws by a number of its own, sort and place in its family, never by its place in a list: one more changes no other.
 */
import * as det from '../det';
import { childOf } from '../../core/chain';
import { balance, dwarf, radiusOf, redLight, solid, starOf } from './bodies';
import { KEPT } from './kept';
import { fedHeat, feeding, leavings, spunUp, widowed } from './remnant';
import { acos, Chance, clamp, lg, poisson, power, rayleigh, S, smooth, ten } from './chance';
import { holeSystem } from './hole';
import { youngSystem } from './young';
import { compactSystem } from './compact';
import { isSun, sunSystem } from './suns';
import { isPair, pairSystem } from './feeding';
import { gassySystem, isGassy } from './gassy';
import { crowded, hill, room, threeStars } from './stable';
import { AU, DAY, EARTH_KG, EARTH_M, G, SUN_KG, SUN_M, kepler3, luminosity, massOf, shortestDay, starsUnder, STEFAN, type Belt, type Body, type Make, type Orbit, type Pair, type Spec, type StarSystem } from './record';

const TAU = 2 * Math.PI, SUN_W = 3.828e26, EARTHS = SUN_KG / EARTH_KG, JUP = 317.83, pow = det.pow;
type Sort = 'hot' | 'tight' | 'rocky' | 'icy' | 'giant';
interface Seedling { a: number; m: number; e: number | null; sort: Sort; /** Its number for ever. */ own: number }
/** First numbers of the sorts, of twins, and of what else a system holds; a star has its letter's. */
const OWN = { hot: 0, giant: 8, tight: 16, rocky: 32, icy: 48, twin: 64 } as const, WORLDS = 64, SMALL = 2048, COMETS = 4096;
/** Share of the stars beside a neutron star or a hole that came near it through its last swelling. OURS, set so that some 1,300 holes in a galaxy like the Milky Way are fed (Corral-Santana and others 2016), of a hundred million there may be; others are fed where the star itself has swollen. */
const CLOSE = 6e-5;
/** Two in a hundred planets with ground and one in a hundred without are double: OUR choice. Nobody has found one; models make them (Ochiai and others 2014), and Pluto and Charon come near. */
const TWINS = { ground: .02, gas: .01 } as const;
/** Kepler-years a passing star needs to come within a distance: places crowded with stars strip what is far out. pc a year at 40 km/s. */
const PASSING = 4.09e-5, PC_AU = 206265;
/** Widest orbits that last at a place, AU: planets, to a third of the nearest passage expected in the system's life; pairs of stars, by many weak ones (Binney and Tremaine 2008, 8.4). */
function lasting(spec: Spec): { planets: number; pairs: number } {
  if (spec.crowd === undefined) return { planets: Infinity, pairs: 2e4 };
  const n = .001 * ten(spec.crowd / 4), gyr = Math.max(spec.age, .01);
  return { planets: PC_AU / Math.sqrt(Math.PI * n * PASSING * gyr * 1e9) / 3, pairs: clamp(1e4 * 15 / gyr * .15 / n, 1, 2e4) };
}

/** One star has company in half of all cases; heavy ones oftener. Periods: a wide bell in the logarithm round 10^5 days (Raghavan and others 2010). */
export const companionShare = (mass: number) => clamp(.46 * pow(mass, .45), .2, .9);
function starCount(c: Chance, mass: number): number {
  const u = c.u(S.stars, 0, 0), more = companionShare(mass), k = (u - (1 - more)) / more;
  return u < 1 - more ? 1 : k < .74 ? 2 : k < .93 ? 3 : k < .975 ? 4 : k < .99 ? 5 : 6;
}

/** The main star of a group that was seen as one: all of them together send the light that was seen. `parts`: the others' masses over its own. */
function shared(light: number, age: number, parts: readonly number[]): ReturnType<typeof starOf> {
  const glow = (m: number) => { const d = dwarf(Math.max(.08, m)); return redLight(d.radius, d.temperature); }, rest = (m: number) => parts.reduce((a, q) => a + glow(q * m), 0);
  let lo = 0, hi = light;
  for (let i = 0; parts.length && i < 48; i++) { const x = (lo + hi) / 2; if (x + rest(starOf(x, age).mass) < light) lo = x; else hi = x; }
  return starOf(parts.length ? Math.max((lo + hi) / 2, light * 1e-3) : light, age);
}

function makeStars(c: Chance, spec: Spec): { bodies: Body[]; pairs: Pair[]; root: string } {
  const seen = spec.light === undefined || spec.dead ? undefined : starOf(spec.light, spec.age), n0 = seen?.mass ?? spec.mass, n = spec.dead ? 1 : clamp(Math.round(spec.stars ?? starCount(c, n0)), 1, 6), wide = lasting(spec).pairs, old = pow(10 / Math.max(spec.age, 1e-3), .4);
  // The second star may have been the first: heavier, and at its end by now.
  const widow = n > 1 ? widowed(n0, spec.age) : null, gone = spec.dead ?? (widow && c.u(S.dead, 0, 0) < widow.share ? widow.birth(c.u(S.dead, 0, 1)) : 0), lost = spec.dead ? 0 : 1;
  for (let go = 0; go < (spec.crowd === undefined ? 200 : 40); go++) {
    const k = go * 64, part = Array.from({ length: n }, (_, i) => i ? .1 + .88 * c.u(S.stars, k + i, 0) : 1), own = seen && shared(spec.light!, spec.age, part.slice(gone ? 2 : 1)), mass = own?.mass ?? spec.mass, bodies: Body[] = [], pairs: Pair[] = [];
    let left: { id: string; mass: number }[] = [];
    for (let i = 0; i < n; i++) {
      const m = i ? Math.max(.08, mass * part[i]!) : mass, d = i || !own ? dwarf(i ? m : Math.min(m, old)) : own, id = 'ABCDEF'[i]!;
      const r = d.radius * SUN_M;
      bodies.push({ id, name: n > 1 ? `Star ${id}` : 'Star', kind: 'star', make: 'star', about: null, orbit: null, mass: m * SUN_KG, radius: r, temperature: d.temperature,
        day: DAY * clamp(25 * pow(spec.age / 4.6, .5) * pow(m, -1.2), .4, 90), tilt: .1 * c.u(S.spin, 900 + i, 0), lean: TAU * c.u(S.spin, 900 + i, 1), turn: c.u(S.spin, 900 + i, 2), locked: false, warmth: d.temperature, air: 0, seed: childOf(spec.seed, 'body', i),
        ...gone && i === lost ? leavings(gone, spec.age, spec.metals, c.u(S.dead, 0, 2), childOf(spec.seed, 'body', i)) : {} });
      left.push({ id, mass: bodies[i]!.mass / SUN_KG });
    }
    // Shortest periods first: they are the innermost pairs.
    const top = spec.crowd === undefined ? 8 : lg(365.25 * Math.sqrt(wide * wide * wide / (1.5 * mass)));
    const days = Array.from({ length: n - 1 }, (_, i) => { let x = 5.03 + 2.28 * c.n(S.stars, k + 16 + i, 0); for (let t = 1; x > top && t < 40; t++) x = 5.03 + 2.28 * c.n(S.stars, k + 16 + i, 5 + t); return clamp(x, .3, Math.min(8, Math.max(top, .3))); }).sort((a, b) => a - b);
    let fine = true;
    for (let i = 0; i < n - 1; i++) {
      const x = left.shift()!, y = left.splice(left.length > 1 && i === 0 && c.u(S.stars, k + 32, 0) < .3 ? 1 : 0, 1)[0]!, dead = !!gone && !spec.dead && [x.id, y.id].includes('B'), lean = gone && dead ? gone < 8 : false; let all = (x.mass + y.mass) * SUN_KG;
      // A giant swallows what goes round within 3 AU: one pair in four comes out of it close and round (Nebot Gomez-Moran and others 2011), the others were wider and have drifted apart with the mass that blew away.
      const close = dead && c.u(S.dead, k + 1, 0) < (lean ? .25 : CLOSE), t = (close ? ten(clamp(-.3 + .45 * c.n(S.dead, k + 1, 1), -1, 1.2)) : ten(days[i]!)) * DAY;
      let e = close || days[i]! < 1.05 ? 0 : clamp(.4 + .22 * c.n(S.stars, k + 16 + i, 1), 0, .85) * smooth(1, 2.2, days[i]!), grown = lean && !close ? (gone + x.mass + y.mass - bodies[1]!.mass / SUN_KG) / (x.mass + y.mass) : 1; let a = pow(G * all * t * t / (TAU * TAU), 1 / 3) * grown;
      // So near a dead star that it reaches over its lobe: it feeds it, at the distance where it just fills it.
      const eater = dead && x.id.length + y.id.length === 2 ? bodies[1]! : null, giver = eater && bodies.find(b => b.id === (x.id === 'B' ? y.id : x.id))!; let fed = eater && giver && feeding(giver, eater, a * (1 - e));
      if (fed && fed !== 'merged' && eater?.compact?.kind === 'neutron star') {
        Object.assign(eater, spunUp(eater, giver!.mass, fed.rate, c.u(S.dead, k + 1, 2), childOf(spec.seed, 'body', 1))); (x.id === 'B' ? x : y).mass = eater.mass / SUN_KG; all = (x.mass + y.mass) * SUN_KG;
        // Heavier now, it holds the giver a little farther off.
        fed = feeding(giver!, eater, 0) ?? fed;
      }
      if (fed && fed !== 'merged') { a = fed.a; e = 0; }
      // A deep first plane is shared by close pairs; wide ones lean as they like.
      const orbit: Orbit = { a, e, inc: a < 40 * AU ? rayleigh(c.u(S.stars, k + 16 + i, 2), .06) : acos(1 - c.u(S.stars, k + 16 + i, 2)), node: TAU * c.u(S.stars, k + 16 + i, 3), peri: TAU * c.u(S.stars, k + 16 + i, 4), phase: c.u(S.stars, k + 16 + i, 5) };
      const id = x.id + y.id, sizes = [x.id, y.id].reduce((s, q) => s + (bodies.find(b => b.id === q)?.radius ?? 0), 0);
      if (fed === 'merged' || !eater && a * (1 - e) < 3 * sizes || a > wide * AU || lean && !close && a * (1 - e) < 3 * grown * AU) fine = false;
      for (const [q, other] of [[x, y], [y, x]] as const) { const p = pairs.find(p => p.id === q.id); if (p && a / p.orbit.a < 1.1 * threeStars(other.mass / q.mass, e)) fine = false; }
      if (fine && eater && giver && fed && fed !== 'merged') {
        giver.feeds = { to: eater.id, rate: fed.rate }; giver.day = TAU * Math.sqrt(a * a * a / (G * all)); giver.tilt = 0; giver.locked = true;
        if (eater.compact?.kind === 'white dwarf') { const T = Math.max(eater.temperature, fedHeat(fed.rate, eater.mass / SUN_KG)); eater.temperature = eater.warmth = eater.compact.pole = eater.compact.belt = T; }
      }
      pairs.push({ id, members: [x.id, y.id], about: null, orbit });
      left.unshift({ id, mass: x.mass + y.mass });
    }
    if (fine) return { bodies, pairs, root: left[0]!.id };
  }
  return makeStars(new Chance(c.lo, c.hi), { ...spec, stars: Math.max(1, n - 1) });
}

const axis = (m: number, days: number) => pow(m * (days / 365.25) ** 2, 1 / 3);

/** The planets a star of mass m (suns) comes to have, by mass (Earths) and distance (AU). `often`: how common they are over ours. */
function plan(c: Chance, m: number, metals: number, often = 1): Seedling[] {
  const z = clamp(metals, -1, .5), out: Seedling[] = [];
  if (c.u(S.giant, 0, 0) < .0055 * ten(1.7 * z) * Math.min(m, 1.2) * often) out.push({ a: axis(m, power(c.u(S.giant, 60, 0), 1.5, 10, .9)), m: power(c.u(S.giant, 60, 1), 80, 1600, -.2), e: 0, sort: 'hot', own: OWN.hot });
  // So often that 14 giants of 30 Earths and more go round 100 Sun-like stars at 2 to 8 AU (Fulton and others 2021, arXiv 2105.11584).
  if (c.u(S.giant, 0, 1) < clamp(.167 * pow(Math.min(m, 2), 1.1) * (m < 2 ? 1 : pow(m / 2, -1.5)) * ten(1.7 * z) * often, 0, .85)) {
    const n = 1 + Number(c.u(S.giant, 61, 0) < .38) + Number(c.u(S.giant, 61, 1) < .12), mid = 3.8 * Math.sqrt(m);
    const where = Array.from({ length: n }, (_, k) => c.u(S.giant, k, 0) < .42 ? power(c.u(S.giant, k, 4), .15, mid, .95) : power(c.u(S.giant, k, 4), mid, 60, -.8)).sort((a, b) => a - b);
    let last = 0;
    where.forEach((a, k) => {
      a = Math.max(a, last * (1.5 + .6 * c.u(S.giant, k, 3))); last = a;
      out.push({ a, m: power(c.u(S.giant, k, 1), 30, 13 * JUP, -.45) * (m > .6 ? 1 : pow(m / .6, .6)), e: Math.min((1 - pow(1 - c.u(S.giant, k, 2), 1 / 2.79)) * (n === 1 ? 1 : .35), .8), sort: 'giant', own: OWN.giant + k });
    });
  }
  const cold = out.filter(g => g.sort === 'giant'), hot = out.length > cold.length, first = Math.min(...cold.map(g => g.a * (1 - g.e!)), 1e9);
  const tight = !hot && c.u(S.inner, 90, 0) < clamp((m < 1.4 ? clamp(.29 * pow(m, -1.15), .05, .95) : .197 * pow(m / 1.4, -2.5)) * ten(.35 * z) * (cold.some(g => g.a > 1 && g.a < 10) ? 1.75 : .87) * often, 0, .95);
  const family = (from: number, count: number, a: number, size: number, gap: number, least: number, wide: number, most: number, sort: 'tight' | 'rocky', end: number) => {
    let last = 0;
    for (let k = 0; k < count; k++) {
      const mass = ten(clamp(size + wide * c.n(S.inner, from + k, 0), -2, most));
      if (k) { const x = Math.min(Math.max(gap * det.exp(.3 * c.n(S.inner, from + k, 1)), least) * pow((last + mass) / (3 * m * EARTHS), 1 / 3) / 2, .45); a *= (1 + x) / (1 - x); }
      if (a > end) break;
      last = mass; out.push({ a, m: mass, e: null, sort, own: OWN[sort] + k });
    }
  };
  if (tight) family(1, 2 + poisson(c.u(S.inner, 0, 0), 2.9 - 1.3 * smooth(.35, .95, m), 7), axis(m, Math.max(ten(.95 + .42 * c.n(S.inner, 0, 1)) * pow(m, .15), .8)), lg(4.7 * Math.sqrt(m)) + .34 * c.n(S.inner, 0, 2), 21 * det.exp(.3 * c.n(S.inner, 0, 3)), 10, .22, 1.3, 'tight', Math.min(first * .62, 1.1 * Math.sqrt(m)));
  // Three in ten Sun-like stars have a tight family with some three worlds over the Earth's size within 400 days (Zhu and others 2018, arXiv 1802.09526). The loose rocky worlds of the others stay smaller than what that survey could see, all but a few.
  if ((!tight || c.u(S.inner, 90, 1) < .3) && c.u(S.inner, 90, 2) < clamp(.8 * pow(m, -.6) * often, 0, .9)) {
    const beyond = Math.max(...out.filter(p => p.sort === 'tight').map(p => 1.6 * p.a), hot ? .4 : 0);
    family(33, 1 + poisson(c.u(S.inner, 32, 0), 2.6, 6), Math.max(beyond, .52 * pow(m, .8) * det.exp(.42 * c.n(S.inner, 32, 1))), lg(.3 * Math.sqrt(m)) + .15 * c.n(S.inner, 32, 2), 33, 12, .25, .6, 'rocky', Math.min(first * .62, 2.4 * pow(m, .7)));
  }
  const inner = Math.max(...out.filter(p => p.sort !== 'giant').map(p => p.a), .3), far = Math.max(...cold.filter(g => g.a > 1).map(g => g.a), 0);
  for (let k = 0; k < poisson(c.u(S.outer, 0, 0), 1.1 * pow(clamp(m, .2, 1.5), .3) * ten(.3 * z) * often, 5); k++) {
    let lo = Math.max(2.7 * pow(m, 1.2), 1.6 * inner);
    if (far && c.u(S.outer, k + 1, 2) < .75) lo = 1.45 * far;
    out.push({ a: power(c.u(S.outer, k + 1, 0), lo, Math.max(45 * pow(m, .3), 2.5 * lo), 0), m: ten(clamp(lg(8.5 * Math.sqrt(m)) + .38 * c.n(S.outer, k + 1, 1), -.5, 1.5)), e: null, sort: 'icy', own: OWN.icy + k });
  }
  return out.sort((a, b) => a.a - b.a);
}

/** Calms, then thins out, until all lanes last: the ends given, neighbours by stable.ts. */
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

/** What light and pull make of a ball that is no gas: air on it, sea, ice or bare rock. One law for planets and moons. `bare`: its warmth if it sent nothing back, tides counted; `cold`: it was born beyond the snow line. */
function ground(chance: number, m: number, radius: number, water: number, flux: number, bare: number, suns: number, cold: boolean): { air: number; make: Make } {
  // Air on rock stays where gravity beats starlight: a law of escape speed to the fourth against light received (PRIOR).
  const v2 = m / radius, shore = v2 * v2 * 120 * pow(suns, .9) / Math.max(flux, 1e-9);
  // In the cold nitrogen lies on the ground as snow, and the air is no more than what that gives off.
  const air = shore < 1 ? 0 : Math.min(bare < 90 ? 1.25e4 * det.exp(830 * (1 / 63 - 1 / Math.max(bare, 10))) : Infinity, 1e5 * ten(clamp(1.1 * chance + .9 * lg(m) + .4 * Math.min(lg(shore), 3) - .2 + (bare > 300 ? 1.2 : bare < 200 ? -1 : 0), -3, 2.6)));
  return { air, make: air > 5e5 || air > 2e4 && bare > 330 ? 'cloud' : water > 5e-5 && air > 2e4 && bare > 235 && bare < 330 ? 'sea' : water > .05 || bare < 170 && cold ? 'ice' : 'rock' };
}
const BACK = { giant: .34, neptune: .3, cloud: .65, sea: .29, ice: .5, rock: .15 } as Record<Make, number>;

/** A planet as it is by mass, place and light. */
function planet(c: Chance, p: Seedling, id: string, name: string, about: string, host: number, watts: number, spec: Spec, sway: number, tip: number): Body {
  const { a, sort, own: j } = p, m = p.m, small = sort === 'tight' || sort === 'rocky', wet = spec.wet ?? 1, flux = watts / SUN_W / (a * a);
  const e = p.e ?? Math.min(rayleigh(c.u(S.orbit, j, 0), sway), .6) * (a < .05 ? .2 : 1);
  let iron = clamp(.32 * ten(.1 * c.n(S.planet, j, 0)) + (c.u(S.planet, j, 3) < .04 ? .25 : 0), .05, .75), water = 0, gas = 0;
  if (small) {
    water = c.u(S.planet, j, 4) >= (sort === 'tight' ? .15 : .03) * wet ? .0003 * ten(.8 * c.n(S.planet, j, 1)) * wet : .05 + .4 * c.u(S.planet, j, 5);
    // Small cores near the star lose the gas they once wrapped themselves in: the gap in sizes.
    if (m > 1.2 && solid(m, iron, Math.min(water, .9 - iron)) > .88 * 1.86 * pow(365.25 * Math.sqrt(a * a * a / (host / SUN_KG)) / 10, -.1) * pow(host / SUN_KG, .15) * ten(.03 * c.n(S.planet, j, 6))) gas = clamp(.0062 * pow(m / 4, .4) * ten(.36 * c.n(S.planet, j, 2)), .001, .15);
  } else if (sort === 'icy') { water = .35 + .3 * c.u(S.planet, j, 5); gas = m > 2 ? clamp(.09 * pow(m / 14, 1.1) * ten(.25 * c.n(S.planet, j, 2)), 0, .4) : 0; }
  else { water = .45; gas = 1 - clamp(.8 * pow(m / 30, -1.1) * ten(.12 * c.n(S.planet, j, 2)), .003, .85); }
  if (!small) iron *= 1 - water;
  water = Math.min(water, .95 - iron);
  const bare = balance(watts / SUN_W, a, 0, e), r0 = radiusOf(m, iron, water, gas, flux, bare, spec.age), solidly = ground(c.n(S.air, j, 1), m, r0, water, flux, bare, host / SUN_KG, !small);
  const make: Make = gas > .3 ? 'giant' : gas > 1e-3 ? 'neptune' : solidly.make, air = gas > 1e-3 ? 0 : solidly.air;
  const warmth = balance(watts / SUN_W, a, BACK[make], e), radius = radiusOf(m, iron, water, gas, flux, warmth, spec.age);
  // Turning: a share of the speed that would tear it apart, slowed by the star's tides until it is locked.
  const mass = m * EARTH_KG, R = radius * EARTH_M, tear = Math.sqrt(G * mass / (R * R * R)), big = gas > .05, year = kepler3(a * AU, host + mass);
  const w = tear * (big ? clamp(.24 * ten(.18 * c.n(S.spin, j, 0)), .05, .6) : clamp(.12 * ten(.45 * c.n(S.spin, j, 0)), .002, .5)), A = a * AU;
  const lock = w * A * A * A * A * A * A * (big ? .25 : .33) * mass * (big ? 1e5 : 100) / (3 * G * host * host * (big ? .38 : .3) * R * R * R) / 3.15576e16, locked = spec.age > lock;
  const orbit: Orbit = { a: roundTo(A), e: roundTo(e), inc: roundTo(rayleigh(c.u(S.orbit, j, 1), tip)), node: roundTo(TAU * c.u(S.orbit, j, 2)), peri: roundTo(TAU * c.u(S.orbit, j, 3)), phase: roundTo(c.u(S.orbit, j, 4)) };
  const tilt = locked ? 0 : big && c.u(S.spin, j, 2) < .8 ? rayleigh(c.u(S.spin, j, 1), .28) : c.u(S.spin, j, 2) < .7 ? rayleigh(c.u(S.spin, j, 1), .4) : acos(1 - 2 * c.u(S.spin, j, 3));
  const day = locked ? year : TAU / (TAU / year + (w - TAU / year) * (1 - spec.age / lock));
  return { id, name, kind: 'planet', make, about, orbit, mass: roundTo(mass), radius: roundTo(R), temperature: 0, day: roundTo(day), tilt: roundTo(Math.min(tilt, Math.PI)), lean: roundTo(TAU * c.u(S.spin, j, 4)), turn: roundTo(c.u(S.spin, j, 5)), locked, warmth: roundTo(warmth, 4), air: roundTo(air, 3), seed: 0 };
}

/** Heat that a moon's oval orbit kneads into it, W m-2 of its ground; k2/Q .015, as Io has it. */
const kneaded = (planet: number, radius: number, a: number, e: number) => 10.5 * .015 * G * planet * planet * pow(radius, 5) * Math.sqrt(G * planet / (a * a * a)) * e * e / pow(a, 6) / (4 * Math.PI * radius * radius);

/** Moons and rings of a planet: from its own disc, from one great impact, or caught. A moon is a world like a planet: the same laws say what it is, with the tide's heat added. */
function company(c: Chance, p: Body, j: number, host: number, watts: number, spec: Spec): Body[] {
  const sub = c.child(S.moon, j), hold = p.orbit!.a * (1 - p.orbit!.e) * pow(p.mass / (3 * host), 1 / 3), out: Body[] = [], gas = p.make === 'giant' || p.make === 'neptune', au = p.orbit!.a / AU, flux = watts / SUN_W / (au * au), sun = balance(watts / SUN_W, au, 0, p.orbit!.e);
  // Planets of gas with moons of their own discs were made beyond the snow line, also those that came nearer since: their moons are half ice.
  const add = (mass: number, a: number, e: number, inc: number, stuff: 'rock' | 'ice' | 'soot', k: number) => {
    const rho = stuff === 'rock' ? 3300 : 1900;
    if (!(a * (1 + e) < .42 * hold && a > 2.456 * p.radius * pow(3 * p.mass / (4 * Math.PI * p.radius ** 3) / rho, 1 / 3)) || !(mass > 1e13)) return;
    const orbit = { a: roundTo(a), e: roundTo(e), inc: roundTo(inc), node: roundTo(TAU * sub.u(2, k, 2)), peri: roundTo(TAU * sub.u(2, k, 3)), phase: roundTo(sub.u(2, k, 4)) }, m = mass / EARTH_KG;
    const base = { id: '', name: '', kind: 'moon' as const, about: p.id, orbit, mass: roundTo(mass), temperature: 0, day: kepler3(orbit.a, p.mass + mass), tilt: 0, lean: 0, turn: 0, locked: true, seed: childOf(p.seed!, 'body', k) };
    if (stuff === 'soot' || mass < 5e18) { out.push({ ...base, make: stuff, radius: roundTo(pow(3 * mass / (4 * Math.PI * 1600), 1 / 3)), warmth: p.warmth, air: 0 }); return; }
    let water = stuff === 'ice' ? .45 : .0003 * ten(.8 * sub.n(S.planet, k, 1)) * (spec.wet ?? 1); const iron = stuff === 'ice' ? .1 : .15, size = solid(m, iron, water), tide = kneaded(p.mass, size * EARTH_M, orbit.a, orbit.e), warm = (T: number) => pow(T * T * T * T + tide / STEFAN, .25), bare = warm(sun);
    let w = ground(sub.n(S.air, k, 1), m, size, water, flux, bare, host / SUN_KG, stuff === 'ice');
    // Without air ice does not last in the warmth.
    if (w.air < 2e4 && bare > 200 && water > .05) { water = 0; w = { air: w.air, make: 'rock' }; }
    out.push({ ...base, make: w.make, radius: roundTo(solid(m, iron, water) * EARTH_M), warmth: roundTo(warm(sun * pow(1 - BACK[w.make], .25)), 4), air: roundTo(w.air, 3), ...(tide > .01 ? { tide: roundTo(tide, 3) } : {}) });
  };
  if (gas && p.mass > 8 * EARTH_KG && !p.locked) {
    const n = 1 + poisson(sub.u(1, 0, 1), p.make === 'giant' ? 3.4 : 2.4, 8), share = Array.from({ length: n }, (_, k) => ten(.5 * sub.n(1, 1 + k, 0))), all = share.reduce((a, b) => a + b, 0), total = ten(-3.85 + .3 * sub.n(1, 0, 0)) * p.mass;
    let a = p.radius * (4.5 + 3 * sub.u(1, 0, 2));
    for (let k = 0; k < n; k++) {
      add(total * share[k]! / all, a, rayleigh(sub.u(2, k, 0), .004), rayleigh(sub.u(2, k, 1), .006), a < 7 * p.radius && p.mass > 200 * EARTH_KG || p.warmth > 700 ? 'rock' : 'ice', k);
      a *= sub.u(1, 1 + k, 2) < .45 ? 1.59 : 1.45 + .9 * sub.u(1, 1 + k, 3);
    }
    for (let k = 0; k < poisson(sub.u(1, 0, 3), 1.2, 4); k++) add(p.mass * ten(-9 + 1.1 * sub.n(1, 32 + k, 0)), hold * (.12 + .2 * sub.u(1, 32 + k, 1)), Math.min(.6, rayleigh(sub.u(2, 16 + k, 0), .25)), acos(1 - 2 * sub.u(2, 16 + k, 1)), 'soot', 16 + k);
  } else if (!gas && p.mass > .02 * EARTH_KG && !p.locked && sub.u(1, 0, 4) < .2) {
    // The moon of a great impact is driven out by the tide it raises.
    const mass = p.mass * ten(-2.1 + .45 * sub.n(1, 0, 5)), grow = 6.5 * 3 * .0105 * ten(.35 * sub.n(1, 0, 6)) * mass * Math.sqrt(G / p.mass) * pow(p.radius, 5) * spec.age * 3.15576e16;
    add(mass, pow(pow(3.5 * p.radius, 6.5) + grow, 1 / 6.5), rayleigh(sub.u(2, 0, 0), .03), rayleigh(sub.u(2, 0, 1), .06), 'rock', 0);
  } else if (!gas && !p.locked && sub.u(1, 0, 7) < .3) for (let k = 0; k < 2; k++) add(ten(16 + .6 * sub.n(1, 40 + k, 0)), p.radius * (2.8 + 5 * sub.u(1, 40 + k, 1)), rayleigh(sub.u(2, k, 0), .008), rayleigh(sub.u(2, k, 1), .02), 'soot', k);
  if (gas && p.warmth < 420) {
    // Rings lie inside the distance where the planet's pull tears loose grains apart. One set in five is bright.
    const icy = p.warmth < 150, rho = icy ? 540 : 1500, outer = Math.min(2.456 * p.radius * pow(3 * p.mass / (4 * Math.PI * p.radius ** 3) / rho, 1 / 3), 2.4 * p.radius), inner = p.radius * (1.15 + .3 * sub.u(1, 0, 11)), bright = sub.u(1, 0, 8) < .24;
    if (outer > 1.1 * inner) p.ring = { inner: roundTo(inner), outer: roundTo(outer), depth: roundTo(ten(bright ? -.1 + .3 * sub.n(1, 0, 9) : -4.5 + 1.8 * sub.u(1, 0, 10)), 3), ice: icy ? bright ? .95 : .25 : 0, seed: Math.floor(sub.u(1, 0, 12) * 65536) };
  }
  out.sort((a, b) => a.orbit!.a - b.orbit!.a);
  const strays = out.filter(b => b.make === 'soot'), kept = settle(out.filter(b => b.make !== 'soot').map(b => ({ mass: b.mass, orbit: b.orbit!, b })), p.mass, p.radius * 2, .4 * hold, 5).map(x => x.b);
  return [...kept, ...strays].sort((a, b) => a.orbit!.a - b.orbit!.a).map((b, k) => ({ ...b, id: `${p.id}-${'abcdefghijklmnop'[k]}`, name: `Moon ${p.name.replace(/^\D+/, '')}${'abcdefghijklmnop'[k]}` }));
}

/** A kept record goes by the numbers its system was made from. */
export const keptAs = (s: Spec) => s.dead || s.crowd !== undefined || s.planets !== undefined || s.wet !== undefined ? '' : JSON.stringify([s.seed, s.mass, s.age, s.metals, s.stars ?? null, s.light ?? null]);
export function makeSystem(spec: Spec): StarSystem {
  if (spec.fed) return holeSystem(spec);
  if (spec.birth) return youngSystem(spec);
  if (spec.compact) return isPair(spec.compact) ? pairSystem(spec) : isGassy(spec.compact) ? gassySystem(spec) : isSun(spec.compact) ? sunSystem(spec) : compactSystem(spec);
  // What people were led to stays as it was: a record laid over the address.
  const known = KEPT[keptAs(spec)]; if (known) return { spec, ...structuredClone(known) };
  const c = new Chance(spec.seed >>> 0, Math.floor(spec.seed / 4294967296) >>> 0), { bodies, pairs } = makeStars(c, spec), s: StarSystem = { spec, bodies, pairs, belts: [] };
  // A second star nearer than an AU: planets go round both. Else round either, each in the room the other leaves it.
  const close = pairs.filter(p => p.orbit.a < AU && p.members.every(m => bodies.some(b => b.id === m))), taken = new Set(close.flatMap(p => p.members)), hosts = [...close.map(p => p.id), ...bodies.filter(b => !taken.has(b.id)).map(b => b.id)].sort((a, b) => massOf(s, b) - massOf(s, a));
  let count = 0; const far = lasting(spec).planets;
  for (const [h, id] of hosts.entries()) {
    const host = massOf(s, id), suns = host / SUN_KG, under = starsUnder(s, id), letter = under[0]!.id.charCodeAt(0) - 65, sub = h ? c.child(S.plane, letter) : c, watts = under.reduce((a, b) => a + luminosity(b), 0), gone = under.find(b => b.gone)?.gone, [near, widest] = room(s, id), hi = Math.min(widest, far * AU);
    // A dying giant swallows what is near and lets the rest drift out as it loses mass. An explosion leaves no planets, or one star in two hundred some.
    if (gone && gone.kind !== 'white dwarf') continue;
    const drift = gone ? (gone.born + suns - under.find(b => b.gone)!.mass / SUN_KG) / suns : 1, lo = gone ? Math.max(near, 3 * drift * AU) : near;
    // Close company robs a star of the disc that planets grow in (Moe and Kratter 2021).
    if (h && widest < 1e30 && sub.u(S.plane, 0, 0) > clamp(.15 + .85 * lg(widest / AU / 3) / 1.3, .1, 1)) continue;
    const seeds = plan(sub, Math.min(suns * drift, 8), spec.metals, spec.planets).map(p => ({ ...p, a: p.a * drift })).filter(p => p.a * AU > lo && p.a * AU < hi && p.a * AU > 2.5 * Math.max(...under.map(b => b.radius))), n = Math.max(1, seeds.filter(p => p.sort === 'tight' || p.sort === 'rocky').length);
    const sway = Math.min(.2, .031 * pow(n / 5, -1.74)), tip = clamp(.0314 * pow(n / 5, -1.9), .009, .2);
    const settled = settle(seeds.map(p => {
      const b = planet(sub, p, '', '', id, host, watts, spec, sway, tip), two = !b.locked && sub.u(S.twin, p.own, 0) < (b.make === 'giant' || b.make === 'neptune' ? TWINS.gas : TWINS.ground), other = two && planet(sub, { ...p, m: p.m * (.3 + .7 * sub.u(S.twin, p.own, 1)), own: OWN.twin + p.own }, '', '', '', host, watts, spec, sway, tip), twin = other && pair(sub, b, other, p.own, host) ? other : null;
      b.seed = childOf(spec.seed, 'body', WORLDS + 128 * letter + p.own); if (twin) twin.seed = childOf(spec.seed, 'body', WORLDS + 128 * letter + OWN.twin + p.own);
      return { mass: b.mass + (twin?.mass ?? 0), orbit: b.orbit!, b, p, twin };
    }), host, lo, hi, 8), made = settled.map(x => x.b);
    for (const { b, p, twin } of settled) {
      if (bodies.length > 60) break;
      Object.assign(b, { id: `${id}${++count}`, name: `Planet ${count}`, day: b.locked ? kepler3(b.orbit!.a, host + b.mass) : b.day });
      if (twin) bodies.push(b, Object.assign(twin, { id: `${b.id}-a`, name: `Twin of planet ${count}`, about: b.id }));
      else bodies.push(b, ...company(sub, b, p.own, host, watts, spec));
    }
    s.belts.push(...belts(sub, s, id, letter, suns, watts, made, hi));
    if (h === 0) guests(sub, s, id, letter, watts, Math.min(hi, 60 * AU));
  }
  return s;
}

/** Two planets round each other, each with one face to the other: near enough that the tide has locked them, far enough not to touch. False where there is no such place. */
function pair(c: Chance, p: Body, q: Body, j: number, host: number): boolean {
  const hold = p.orbit!.a * (1 - p.orbit!.e) * pow((p.mass + q.mass) / (3 * host), 1 / 3), lo = 2.6 * (p.radius + q.radius), hi = Math.min(.25 * hold, 12 * (p.radius + q.radius));
  if (!(hi > lo)) return false;
  const a = lo * pow(hi / lo, c.u(S.twin, j, 2)); q.kind = 'moon'; q.twin = true; q.locked = true; q.tilt = q.lean = q.turn = 0;
  q.orbit = { a: roundTo(a), e: 0, inc: 0, node: roundTo(TAU * c.u(S.twin, j, 3)), peri: 0, phase: roundTo(c.u(S.twin, j, 4)) }; p.day = roundTo(q.day = kepler3(q.orbit.a, p.mass + q.mass)); return true;
}

/** Rock that a giant kept from growing into a planet, inside it; ice beyond the last planet. The largest of each are small worlds of their own. */
function belts(c: Chance, s: StarSystem, about: string, letter: number, suns: number, watts: number, made: Body[], hi: number): Belt[] {
  const out: Belt[] = [], put = (k: number, r: number, wide: number, ice: number, name: string, mass: number, inc: number, node: number) => {
    if (r * (1 + wide / 2) > hi) return;
    const id = `${about}~${k}`;
    out.push({ id, name, about, inner: roundTo(r * (1 - wide / 2)), outer: roundTo(r * (1 + wide / 2)), thick: .05 + .1 * c.u(S.belt, k, 0), inc, node, mass: roundTo(mass), ice });
    for (let i = 0; i < 1 + poisson(c.u(S.belt, k, 1), .8, 2); i++) {
      const m = mass * .25 * power(c.u(S.belt, 20 * k + i, 0), .02, 1, -.5), a = r * (1 + wide * (c.u(S.belt, 20 * k + i, 1) - .5)), orbit = { a: roundTo(a), e: roundTo(rayleigh(c.u(S.belt, 20 * k + i, 2), .07)), inc: roundTo(rayleigh(c.u(S.belt, 20 * k + i, 3), .12)), node: roundTo(TAU * c.u(S.belt, 20 * k + i, 4)), peri: roundTo(TAU * c.u(S.belt, 20 * k + i, 5)), phase: roundTo(c.u(S.belt, 20 * k + i, 6)) };
      const dwarfs = s.bodies.filter(b => b.kind === 'dwarf').length + 1;
      s.bodies.push({ seed: childOf(s.spec.seed, 'body', SMALL + 128 * letter + 20 * k + i), id: `${about}d${dwarfs}`, name: `Small world ${dwarfs}`, kind: 'dwarf', make: ice > .3 ? 'ice' : 'rock', about, orbit, mass: roundTo(m), radius: roundTo(pow(3 * m / (4 * Math.PI * (ice > .3 ? 1850 : 2300)), 1 / 3)), temperature: 0, day: roundTo(Math.max(DAY * ten(-.4 + .3 * c.n(S.belt, 20 * k + i, 7)), shortestDay(m, pow(3 * m / (4 * Math.PI * (ice > .3 ? 1850 : 2300)), 1 / 3)))), tilt: roundTo(acos(1 - 2 * c.u(S.belt, 20 * k + i, 8))), lean: roundTo(TAU * c.u(S.belt, 20 * k + i, 9)), turn: 0, locked: false, warmth: roundTo(balance(watts / SUN_W, a / AU, ice > .3 ? .4 : .1, 0), 4), air: 0 });
    }
  };
  const big = made.find(p => (p.make === 'giant' || p.make === 'neptune') && p.orbit!.a > 1.5 * AU), last = made[made.length - 1];
  if (big) { const r = .53 * big.orbit!.a * (1 - big.orbit!.e), within = Math.max(...made.filter(p => p.orbit!.a < big.orbit!.a).map(p => p.orbit!.a * (1 + p.orbit!.e)), 0); if (r > 1.25 * within) put(1, r, .28, .05, 'Rock belt', 3e21 * ten(c.n(S.belt, 1, 5)), big.orbit!.inc, big.orbit!.node); }
  const r = Math.max(last ? 1.45 * last.orbit!.a * (1 + last.orbit!.e) : 0, 28 * AU * pow(suns, .3) * ten(.2 * c.n(S.belt, 2, 5)));
  put(2, r, .3 + .3 * c.u(S.belt, 2, 6), .5, 'Ice belt', 1.5e23 * ten(.8 * c.n(S.belt, 2, 7)), last?.orbit!.inc ?? 0, last?.orbit!.node ?? 0);
  return out;
}
/** Comets: from the cold, on long ovals that reach in to the warmth. */
function guests(c: Chance, s: StarSystem, about: string, letter: number, watts: number, far: number): void {
  const warm = AU * Math.sqrt(watts / SUN_W), star = Math.max(...starsUnder(s, about).map(b => b.radius)), least = Math.max(room(s, about)[0], 4 * star);
  for (let k = 0; k < 1 + poisson(c.u(S.comet, 0, 0), 1.2, 3); k++) {
    const q = Math.max(least, warm * power(c.u(S.comet, k + 1, 0), .3, 2.5, .5)), Q = Math.max(q * 4, far * (.2 + .7 * c.u(S.comet, k + 1, 1))), r = 1e3 * power(c.u(S.comet, k + 1, 2), 1, 20, -1.5);
    if (Q > room(s, about)[1]) continue;
    const orbit = { a: roundTo((q + Q) / 2), e: roundTo((Q - q) / (Q + q)), inc: roundTo(acos(1 - (c.u(S.comet, k + 1, 3) < .7 ? .1 : 2) * c.u(S.comet, k + 1, 4))), node: roundTo(TAU * c.u(S.comet, k + 1, 5)), peri: roundTo(TAU * c.u(S.comet, k + 1, 6)), phase: roundTo(c.u(S.comet, k + 1, 7)) };
    s.bodies.push({ seed: childOf(s.spec.seed, 'body', COMETS + 16 * letter + k), id: `${about}c${k + 1}`, name: `Comet ${k + 1}`, kind: 'comet', make: 'soot', about, orbit, mass: roundTo(4 / 3 * Math.PI * r ** 3 * 500), radius: roundTo(r), temperature: 0, day: roundTo(Math.max(3600 * ten(1.1 + .3 * c.n(S.comet, k + 1, 0)), shortestDay(4 / 3 * Math.PI * r ** 3 * 500, r))), tilt: roundTo(acos(1 - 2 * c.u(S.comet, k + 1, 8))), lean: 0, turn: 0, locked: false, warmth: roundTo(balance(watts / SUN_W, orbit.a / AU, .04, 0), 4), air: 0 });
  }
}
