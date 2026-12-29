/**
 * A star system from a seed. Rules of formation and their numbers are those of cloud/planet-discs-3 (system.py: giants, tight families, loose rocky
 * planets, ice beyond the snow line, moons from discs, impacts and capture) and cloud/many-suns (orbit.rs: how many stars, how wide). Made once; what
 * would not last is calmed or left out before anyone sees it (stable.ts).
 */
import * as det from '../det';
import { balance, dwarf, radiusOf, redLight, solid, starOf } from './bodies';
import { acos, Chance, clamp, lg, poisson, power, rayleigh, S, smooth, ten } from './chance';
import { holeSystem } from './hole';
import { youngSystem } from './young';
import { compactSystem } from './compact';
import { isSun, sunSystem } from './suns';
import { isPair, pairSystem } from './feeding';
import { gassySystem, isGassy } from './gassy';
import { crowded, hill, room, threeStars } from './stable';
import { AU, DAY, EARTH_KG, EARTH_M, G, SUN_KG, SUN_M, kepler3, luminosity, massOf, starsUnder, type Belt, type Body, type Make, type Orbit, type Pair, type Spec, type StarSystem } from './record';

const TAU = 2 * Math.PI, SUN_W = 3.828e26, EARTHS = SUN_KG / EARTH_KG, JUP = 317.83, pow = det.pow;
type Sort = 'hot' | 'tight' | 'rocky' | 'icy' | 'giant';
interface Seedling { a: number; m: number; e: number | null; sort: Sort }

/** One star has company in half of all cases; heavy ones oftener. Periods: a wide bell in the logarithm round 10^5 days (Raghavan and others 2010). */
function starCount(c: Chance, mass: number): number {
  const u = c.u(S.stars, 0, 0), more = clamp(.46 * pow(mass, .45), .2, .9), k = (u - (1 - more)) / more;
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
  const seen = spec.light === undefined ? undefined : starOf(spec.light, spec.age), n0 = seen?.mass ?? spec.mass, n = clamp(Math.round(spec.stars ?? starCount(c, n0)), 1, 6), old = pow(10 / Math.max(spec.age, 1e-3), .4);
  for (let go = 0; go < 200; go++) {
    const k = go * 64, part = Array.from({ length: n }, (_, i) => i ? .1 + .88 * c.u(S.stars, k + i, 0) : 1), own = seen && shared(spec.light!, spec.age, part.slice(1)), mass = own?.mass ?? spec.mass, bodies: Body[] = [], pairs: Pair[] = [];
    let left: { id: string; mass: number }[] = [];
    for (let i = 0; i < n; i++) {
      const m = i ? Math.max(.08, mass * part[i]!) : mass, d = i || !own ? dwarf(i ? m : Math.min(m, old)) : own, id = 'ABCDEF'[i]!;
      const r = d.radius * SUN_M;
      bodies.push({ id, name: n > 1 ? `Star ${id}` : 'Star', kind: 'star', make: 'star', about: null, orbit: null, mass: m * SUN_KG, radius: r, temperature: d.temperature,
        day: DAY * clamp(25 * pow(spec.age / 4.6, .5) * pow(m, -1.2), .4, 90), tilt: .1 * c.u(S.spin, 900 + i, 0), lean: TAU * c.u(S.spin, 900 + i, 1), turn: c.u(S.spin, 900 + i, 2), locked: false, warmth: d.temperature, air: 0 });
      left.push({ id, mass: m });
    }
    // Shortest periods first: they are the innermost pairs.
    const days = Array.from({ length: n - 1 }, (_, i) => clamp(5.03 + 2.28 * c.n(S.stars, k + 16 + i, 0), .3, 8)).sort((a, b) => a - b);
    let fine = true;
    for (let i = 0; i < n - 1; i++) {
      const x = left.shift()!, y = left.splice(left.length > 1 && i === 0 && c.u(S.stars, k + 32, 0) < .3 ? 1 : 0, 1)[0]!, all = (x.mass + y.mass) * SUN_KG, t = ten(days[i]!) * DAY;
      const e = days[i]! < 1.05 ? 0 : clamp(.4 + .22 * c.n(S.stars, k + 16 + i, 1), 0, .85) * smooth(1, 2.2, days[i]!), a = pow(G * all * t * t / (TAU * TAU), 1 / 3);
      // A deep first plane is shared by close pairs; wide ones lean as they like.
      const orbit: Orbit = { a, e, inc: a < 40 * AU ? rayleigh(c.u(S.stars, k + 16 + i, 2), .06) : acos(1 - c.u(S.stars, k + 16 + i, 2)), node: TAU * c.u(S.stars, k + 16 + i, 3), peri: TAU * c.u(S.stars, k + 16 + i, 4), phase: c.u(S.stars, k + 16 + i, 5) };
      const id = x.id + y.id, sizes = [x.id, y.id].reduce((s, q) => s + (bodies.find(b => b.id === q)?.radius ?? 0), 0);
      if (a * (1 - e) < 3 * sizes || a > 2e4 * AU) fine = false;
      for (const [q, other] of [[x, y], [y, x]] as const) { const p = pairs.find(p => p.id === q.id); if (p && a / p.orbit.a < 1.1 * threeStars(other.mass / q.mass, e)) fine = false; }
      pairs.push({ id, members: [x.id, y.id], about: null, orbit });
      left.unshift({ id, mass: x.mass + y.mass });
    }
    if (fine) return { bodies, pairs, root: left[0]!.id };
  }
  return makeStars(new Chance(c.lo, c.hi), { ...spec, stars: Math.max(1, n - 1) });
}

const axis = (m: number, days: number) => pow(m * (days / 365.25) ** 2, 1 / 3);

/** The planets a star of mass m (suns) comes to have, by mass (Earths) and distance (AU). */
function plan(c: Chance, m: number, metals: number): Seedling[] {
  const z = clamp(metals, -1, .5), out: Seedling[] = [];
  if (c.u(S.giant, 0, 0) < .0055 * ten(1.7 * z) * Math.min(m, 1.2)) out.push({ a: axis(m, power(c.u(S.giant, 60, 0), 1.5, 10, .9)), m: power(c.u(S.giant, 60, 1), 80, 1600, -.2), e: 0, sort: 'hot' });
  if (c.u(S.giant, 0, 1) < clamp(.225 * pow(Math.min(m, 2), 1.1) * (m < 2 ? 1 : pow(m / 2, -1.5)) * ten(1.7 * z), 0, .85)) {
    const n = 1 + Number(c.u(S.giant, 61, 0) < .38) + Number(c.u(S.giant, 61, 1) < .12), mid = 3.8 * Math.sqrt(m);
    const where = Array.from({ length: n }, (_, k) => c.u(S.giant, k, 0) < .42 ? power(c.u(S.giant, k, 4), .15, mid, .95) : power(c.u(S.giant, k, 4), mid, 60, -.8)).sort((a, b) => a - b);
    let last = 0;
    where.forEach((a, k) => {
      a = Math.max(a, last * (1.5 + .6 * c.u(S.giant, k, 3))); last = a;
      out.push({ a, m: power(c.u(S.giant, k, 1), 30, 13 * JUP, -.45) * (m > .6 ? 1 : pow(m / .6, .6)), e: Math.min((1 - pow(1 - c.u(S.giant, k, 2), 1 / 2.79)) * (n === 1 ? 1 : .35), .8), sort: 'giant' });
    });
  }
  const cold = out.filter(g => g.sort === 'giant'), hot = out.length > cold.length, first = Math.min(...cold.map(g => g.a * (1 - g.e!)), 1e9);
  const tight = !hot && c.u(S.inner, 90, 0) < clamp((m < 1.4 ? clamp(.29 * pow(m, -1.15), .05, .95) : .197 * pow(m / 1.4, -2.5)) * ten(.35 * z) * (cold.some(g => g.a > 1 && g.a < 10) ? 1.75 : .87), 0, .95);
  const family = (from: number, count: number, a: number, size: number, gap: number, least: number, wide: number, most: number, sort: Sort, end: number) => {
    let last = 0;
    for (let k = 0; k < count; k++) {
      const mass = ten(clamp(size + wide * c.n(S.inner, from + k, 0), -2, most));
      if (k) { const x = Math.min(Math.max(gap * det.exp(.3 * c.n(S.inner, from + k, 1)), least) * pow((last + mass) / (3 * m * EARTHS), 1 / 3) / 2, .45); a *= (1 + x) / (1 - x); }
      if (a > end) break;
      last = mass; out.push({ a, m: mass, e: null, sort });
    }
  };
  if (tight) family(1, 2 + poisson(c.u(S.inner, 0, 0), 2.9 - 1.3 * smooth(.35, .95, m), 7), axis(m, Math.max(ten(.95 + .42 * c.n(S.inner, 0, 1)) * pow(m, .15), .8)), lg(4.7 * Math.sqrt(m)) + .34 * c.n(S.inner, 0, 2), 21 * det.exp(.3 * c.n(S.inner, 0, 3)), 10, .22, 1.3, 'tight', Math.min(first * .62, 1.1 * Math.sqrt(m)));
  if ((!tight || c.u(S.inner, 90, 1) < .3) && c.u(S.inner, 90, 2) < clamp(.8 * pow(m, -.6), 0, .9)) {
    const beyond = Math.max(...out.filter(p => p.sort === 'tight').map(p => 1.6 * p.a), hot ? .4 : 0);
    family(33, 1 + poisson(c.u(S.inner, 32, 0), 2.6, 6), Math.max(beyond, .52 * pow(m, .8) * det.exp(.42 * c.n(S.inner, 32, 1))), lg(.38 * Math.sqrt(m)) + .25 * c.n(S.inner, 32, 2), 33, 12, .42, .6, 'rocky', Math.min(first * .62, 2.4 * pow(m, .7)));
  }
  const inner = Math.max(...out.filter(p => p.sort !== 'giant').map(p => p.a), .3), far = Math.max(...cold.filter(g => g.a > 1).map(g => g.a), 0);
  for (let k = 0; k < poisson(c.u(S.outer, 0, 0), 1.1 * pow(clamp(m, .2, 1.5), .3) * ten(.3 * z), 5); k++) {
    let lo = Math.max(2.7 * pow(m, 1.2), 1.6 * inner);
    if (far && c.u(S.outer, k + 1, 2) < .75) lo = 1.45 * far;
    out.push({ a: power(c.u(S.outer, k + 1, 0), lo, Math.max(45 * pow(m, .3), 2.5 * lo), 0), m: ten(clamp(lg(8.5 * Math.sqrt(m)) + .38 * c.n(S.outer, k + 1, 1), -.5, 1.5)), e: null, sort: 'icy' });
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

/** A planet as it is by mass, place and light. */
function planet(c: Chance, p: Seedling, j: number, id: string, name: string, about: string, host: number, watts: number, spec: Spec, sway: number, tip: number): Body {
  const { a, sort } = p, m = p.m, small = sort === 'tight' || sort === 'rocky', flux = watts / SUN_W / (a * a);
  const e = p.e ?? Math.min(rayleigh(c.u(S.orbit, j, 0), sway), .6) * (a < .05 ? .2 : 1);
  let iron = clamp(.32 * ten(.1 * c.n(S.planet, j, 0)) + (c.u(S.planet, j, 3) < .04 ? .25 : 0), .05, .75), water = 0, gas = 0;
  if (small) {
    water = c.u(S.planet, j, 4) > (sort === 'tight' ? .15 : .03) ? .0003 * ten(.8 * c.n(S.planet, j, 1)) : .05 + .4 * c.u(S.planet, j, 5);
    // Small cores near the star lose the gas they once wrapped themselves in: the gap in sizes.
    if (m > 1.2 && solid(m, iron, Math.min(water, .9 - iron)) > .88 * 1.86 * pow(365.25 * Math.sqrt(a * a * a / (host / SUN_KG)) / 10, -.1) * pow(host / SUN_KG, .15) * ten(.03 * c.n(S.planet, j, 6))) gas = clamp(.0062 * pow(m / 4, .4) * ten(.36 * c.n(S.planet, j, 2)), .001, .15);
  } else if (sort === 'icy') { water = .35 + .3 * c.u(S.planet, j, 5); gas = m > 2 ? clamp(.09 * pow(m / 14, 1.1) * ten(.25 * c.n(S.planet, j, 2)), 0, .4) : 0; }
  else { water = .45; gas = 1 - clamp(.8 * pow(m / 30, -1.1) * ten(.12 * c.n(S.planet, j, 2)), .003, .85); }
  if (!small) iron *= 1 - water;
  water = Math.min(water, .95 - iron);
  const bare = balance(watts / SUN_W, a, 0, e), r0 = radiusOf(m, iron, water, gas, flux, bare, spec.age);
  // Air on rock stays where gravity beats starlight: a law of escape speed to the fourth against light received (PRIOR).
  const v2 = m / r0, shore = v2 * v2 * 120 * pow(host / SUN_KG, .9) / Math.max(flux, 1e-9);
  let air = 0;
  if (gas <= 1e-3 && shore >= 1) air = 1e5 * ten(clamp(1.1 * c.n(S.air, j, 1) + .9 * lg(m) + .4 * Math.min(lg(shore), 3) - .2 + (bare > 300 ? 1.2 : bare < 200 ? -1 : 0), -3, 2.6));
  const make: Make = gas > .3 ? 'giant' : gas > 1e-3 ? 'neptune' : air > 5e5 || air > 2e4 && bare > 330 ? 'cloud' : water > 5e-5 && air > 2e4 && bare > 235 && bare < 330 ? 'sea' : water > .05 || bare < 170 && !small ? 'ice' : 'rock';
  const back = { giant: .34, neptune: .3, cloud: .65, sea: .29, ice: .5, rock: .15 }[make as 'rock'], warmth = balance(watts / SUN_W, a, back, e), radius = radiusOf(m, iron, water, gas, flux, warmth, spec.age);
  // Turning: a share of the speed that would tear it apart, slowed by the star's tides until it is locked.
  const mass = m * EARTH_KG, R = radius * EARTH_M, tear = Math.sqrt(G * mass / (R * R * R)), big = gas > .05, year = kepler3(a * AU, host + mass);
  const w = tear * (big ? clamp(.24 * ten(.18 * c.n(S.spin, j, 0)), .05, .6) : clamp(.12 * ten(.45 * c.n(S.spin, j, 0)), .002, .5)), A = a * AU;
  const lock = w * A * A * A * A * A * A * (big ? .25 : .33) * mass * (big ? 1e5 : 100) / (3 * G * host * host * (big ? .38 : .3) * R * R * R) / 3.15576e16, locked = spec.age > lock;
  const orbit: Orbit = { a: roundTo(A), e: roundTo(e), inc: roundTo(rayleigh(c.u(S.orbit, j, 1), tip)), node: roundTo(TAU * c.u(S.orbit, j, 2)), peri: roundTo(TAU * c.u(S.orbit, j, 3)), phase: roundTo(c.u(S.orbit, j, 4)) };
  const tilt = locked ? 0 : big && c.u(S.spin, j, 2) < .8 ? rayleigh(c.u(S.spin, j, 1), .28) : c.u(S.spin, j, 2) < .7 ? rayleigh(c.u(S.spin, j, 1), .4) : acos(1 - 2 * c.u(S.spin, j, 3));
  const day = locked ? year : TAU / (TAU / year + (w - TAU / year) * (1 - spec.age / lock));
  return { id, name, kind: 'planet', make, about, orbit, mass: roundTo(mass), radius: roundTo(R), temperature: 0, day: roundTo(day), tilt: roundTo(Math.min(tilt, Math.PI)), lean: roundTo(TAU * c.u(S.spin, j, 4)), turn: roundTo(c.u(S.spin, j, 5)), locked, warmth: roundTo(warmth, 4), air: roundTo(air, 3) };
}

/** Moons and rings of a planet: from its own disc, from one great impact, or caught. */
function company(c: Chance, p: Body, host: number, spec: Spec): Body[] {
  const sub = c.child(S.moon, Number(p.id.replace(/\D/g, '')) + 100 * p.id.charCodeAt(0)), hold = p.orbit!.a * (1 - p.orbit!.e) * pow(p.mass / (3 * host), 1 / 3), out: Body[] = [], gas = p.make === 'giant' || p.make === 'neptune', cold = p.warmth < 170;
  const add = (mass: number, a: number, e: number, inc: number, make: Make, k: number) => {
    const rho = make === 'rock' ? 3300 : 1900;
    if (!(a * (1 + e) < .42 * hold && a > 2.456 * p.radius * pow(3 * p.mass / (4 * Math.PI * p.radius ** 3) / rho, 1 / 3)) || !(mass > 1e13)) return;
    const small = mass < 5e18, water = make === 'ice' ? .45 : 0, r = small ? pow(3 * mass / (4 * Math.PI * 1600), 1 / 3) : solid(mass / EARTH_KG, make === 'ice' ? .1 : .15, water) * EARTH_M;
    const orbit = { a: roundTo(a), e: roundTo(e), inc: roundTo(inc), node: roundTo(TAU * sub.u(2, k, 2)), peri: roundTo(TAU * sub.u(2, k, 3)), phase: roundTo(sub.u(2, k, 4)) };
    out.push({ id: '', name: '', kind: 'moon', make, about: p.id, orbit, mass: roundTo(mass), radius: roundTo(r), temperature: 0, day: kepler3(orbit.a, p.mass + mass), tilt: 0, lean: 0, turn: 0, locked: true, warmth: p.warmth, air: 0 });
  };
  if (gas && p.mass > 8 * EARTH_KG && !p.locked) {
    const n = 1 + poisson(sub.u(1, 0, 1), p.make === 'giant' ? 3.4 : 2.4, 8), share = Array.from({ length: n }, (_, k) => ten(.5 * sub.n(1, 1 + k, 0))), all = share.reduce((a, b) => a + b, 0), total = ten(-3.85 + .3 * sub.n(1, 0, 0)) * p.mass;
    let a = p.radius * (4.5 + 3 * sub.u(1, 0, 2));
    for (let k = 0; k < n; k++) {
      add(total * share[k]! / all, a, rayleigh(sub.u(2, k, 0), .004), rayleigh(sub.u(2, k, 1), .006), cold ? a < 7 * p.radius && p.mass > 200 * EARTH_KG ? 'rock' : 'ice' : 'rock', k);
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

export function makeSystem(spec: Spec): StarSystem {
  if (spec.fed) return holeSystem(spec);
  if (spec.birth) return youngSystem(spec);
  if (spec.compact) return isPair(spec.compact) ? pairSystem(spec) : isGassy(spec.compact) ? gassySystem(spec) : isSun(spec.compact) ? sunSystem(spec) : compactSystem(spec);
  const c = new Chance(spec.seed >>> 0, Math.floor(spec.seed / 4294967296) >>> 0), { bodies, pairs } = makeStars(c, spec), s: StarSystem = { spec, bodies, pairs, belts: [] };
  // A second star nearer than an AU: planets go round both. Else round either, each in the room the other leaves it.
  const close = pairs.filter(p => p.orbit.a < AU && p.members.every(m => bodies.some(b => b.id === m))), taken = new Set(close.flatMap(p => p.members)), hosts = [...close.map(p => p.id), ...bodies.filter(b => !taken.has(b.id)).map(b => b.id)].sort((a, b) => massOf(s, b) - massOf(s, a));
  let count = 0;
  for (const [h, id] of hosts.entries()) {
    const host = massOf(s, id), suns = host / SUN_KG, sub = h ? c.child(S.plane, h) : c, under = starsUnder(s, id), watts = under.reduce((a, b) => a + luminosity(b), 0), [lo, hi] = room(s, id);
    // Close company robs a star of the disc that planets grow in (Moe and Kratter 2021).
    if (h && hi < 1e30 && sub.u(S.plane, 0, 0) > clamp(.15 + .85 * lg(hi / AU / 3) / 1.3, .1, 1)) continue;
    const seeds = plan(sub, Math.min(suns, 8), spec.metals).filter(p => p.a * AU > lo && p.a * AU < hi && p.a * AU > 2.5 * Math.max(...under.map(b => b.radius))), n = Math.max(1, seeds.filter(p => p.sort === 'tight' || p.sort === 'rocky').length);
    const sway = Math.min(.2, .031 * pow(n / 5, -1.74)), tip = clamp(.0314 * pow(n / 5, -1.9), .009, .2);
    const made = settle(seeds.map((p, j) => { const b = planet(sub, p, j, '', '', id, host, watts, spec, sway, tip); return { mass: b.mass, orbit: b.orbit!, b }; }), host, lo, hi, 8).map(x => x.b);
    for (const b of made) {
      if (bodies.length > 60) break;
      Object.assign(b, { id: `${id}${++count}`, name: `Planet ${count}`, day: b.locked ? kepler3(b.orbit!.a, host + b.mass) : b.day });
      bodies.push(b, ...company(sub, b, host, spec));
    }
    s.belts.push(...belts(sub, s, id, suns, watts, made, hi));
    if (h === 0) guests(sub, s, id, watts, Math.min(hi, 60 * AU));
  }
  return s;
}

/** Rock that a giant kept from growing into a planet, inside it; ice beyond the last planet. The largest of each are small worlds of their own. */
function belts(c: Chance, s: StarSystem, about: string, suns: number, watts: number, made: Body[], hi: number): Belt[] {
  const out: Belt[] = [], put = (k: number, r: number, wide: number, ice: number, name: string, mass: number, inc: number, node: number) => {
    if (r * (1 + wide / 2) > hi) return;
    const id = `${about}~${k}`;
    out.push({ id, name, about, inner: roundTo(r * (1 - wide / 2)), outer: roundTo(r * (1 + wide / 2)), thick: .05 + .1 * c.u(S.belt, k, 0), inc, node, mass: roundTo(mass), ice });
    for (let i = 0; i < 1 + poisson(c.u(S.belt, k, 1), .8, 2); i++) {
      const m = mass * .25 * power(c.u(S.belt, 20 * k + i, 0), .02, 1, -.5), a = r * (1 + wide * (c.u(S.belt, 20 * k + i, 1) - .5)), orbit = { a: roundTo(a), e: roundTo(rayleigh(c.u(S.belt, 20 * k + i, 2), .07)), inc: roundTo(rayleigh(c.u(S.belt, 20 * k + i, 3), .12)), node: roundTo(TAU * c.u(S.belt, 20 * k + i, 4)), peri: roundTo(TAU * c.u(S.belt, 20 * k + i, 5)), phase: roundTo(c.u(S.belt, 20 * k + i, 6)) };
      const dwarfs = s.bodies.filter(b => b.kind === 'dwarf').length + 1;
      s.bodies.push({ id: `${about}d${dwarfs}`, name: `Small world ${dwarfs}`, kind: 'dwarf', make: ice > .3 ? 'ice' : 'rock', about, orbit, mass: roundTo(m), radius: roundTo(pow(3 * m / (4 * Math.PI * (ice > .3 ? 1850 : 2300)), 1 / 3)), temperature: 0, day: roundTo(DAY * ten(-.4 + .3 * c.n(S.belt, 20 * k + i, 7))), tilt: roundTo(acos(1 - 2 * c.u(S.belt, 20 * k + i, 8))), lean: roundTo(TAU * c.u(S.belt, 20 * k + i, 9)), turn: 0, locked: false, warmth: roundTo(balance(watts / SUN_W, a / AU, ice > .3 ? .4 : .1, 0), 4), air: 0 });
    }
  };
  const big = made.find(p => (p.make === 'giant' || p.make === 'neptune') && p.orbit!.a > 1.5 * AU), last = made[made.length - 1];
  if (big) { const r = .53 * big.orbit!.a * (1 - big.orbit!.e), within = Math.max(...made.filter(p => p.orbit!.a < big.orbit!.a).map(p => p.orbit!.a * (1 + p.orbit!.e)), 0); if (r > 1.25 * within) put(1, r, .28, .05, 'Rock belt', 3e21 * ten(c.n(S.belt, 1, 5)), big.orbit!.inc, big.orbit!.node); }
  const r = Math.max(last ? 1.45 * last.orbit!.a * (1 + last.orbit!.e) : 0, 28 * AU * pow(suns, .3) * ten(.2 * c.n(S.belt, 2, 5)));
  put(2, r, .3 + .3 * c.u(S.belt, 2, 6), .5, 'Ice belt', 1.5e23 * ten(.8 * c.n(S.belt, 2, 7)), last?.orbit!.inc ?? 0, last?.orbit!.node ?? 0);
  return out;
}
/** Comets: from the cold, on long ovals that reach in to the warmth. */
function guests(c: Chance, s: StarSystem, about: string, watts: number, far: number): void {
  const warm = AU * Math.sqrt(watts / SUN_W), star = Math.max(...starsUnder(s, about).map(b => b.radius)), least = Math.max(room(s, about)[0], 4 * star);
  for (let k = 0; k < 1 + poisson(c.u(S.comet, 0, 0), 1.2, 3); k++) {
    const q = Math.max(least, warm * power(c.u(S.comet, k + 1, 0), .3, 2.5, .5)), Q = Math.max(q * 4, far * (.2 + .7 * c.u(S.comet, k + 1, 1))), r = 1e3 * power(c.u(S.comet, k + 1, 2), 1, 20, -1.5);
    if (Q > room(s, about)[1]) continue;
    const orbit = { a: roundTo((q + Q) / 2), e: roundTo((Q - q) / (Q + q)), inc: roundTo(acos(1 - (c.u(S.comet, k + 1, 3) < .7 ? .1 : 2) * c.u(S.comet, k + 1, 4))), node: roundTo(TAU * c.u(S.comet, k + 1, 5)), peri: roundTo(TAU * c.u(S.comet, k + 1, 6)), phase: roundTo(c.u(S.comet, k + 1, 7)) };
    s.bodies.push({ id: `${about}c${k + 1}`, name: `Comet ${k + 1}`, kind: 'comet', make: 'soot', about, orbit, mass: roundTo(4 / 3 * Math.PI * r ** 3 * 500), radius: roundTo(r), temperature: 0, day: roundTo(3600 * ten(1.1 + .3 * c.n(S.comet, k + 1, 0))), tilt: roundTo(acos(1 - 2 * c.u(S.comet, k + 1, 8))), lean: 0, turn: 0, locked: false, warmth: roundTo(balance(watts / SUN_W, orbit.a / AU, .04, 0), 4), air: 0 });
  }
}
