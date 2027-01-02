import { turnBack } from '../../../core/physics/frames/coordinates';
import { equilibriumRangeM } from '../../../core/physics/orbits/tides';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { rate, seconds, window, type Moment } from '../../../universe/time/clock';
import { sin } from '../../../core/math/det';
import { places, turnOf } from '../../../universe/systems/orbits/orbit';
import { periodOf, stars, type Body, type StarSystem } from '../../../universe/systems/record';
import { MOST_TOLD, overlaps, type Happening, type HappeningLaw, type Span, type Told } from './record';

export interface SkyOf { readonly address: string; readonly system: StarSystem; readonly world: Body }

const GOLDEN = BigInt(Math.round(0.3819660112501051 * 2 ** 40)), PARTS = 40n, FINE = 60, HALVINGS = 48;
const sub = (a: Vector3, b: Vector3): Vector3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a: Vector3) => Math.sqrt(dot(a, a));
const part = (length: bigint) => length * GOLDEN >> PARTS;

export function lowestIn(f: (t: Moment) => number, from: Moment, to: Moment): Moment {
  let a = from, b = to, x = a + part(b - a), y = b - part(b - a), fx = f(x), fy = f(y);
  for (let n = 0; n < FINE && b - a > 4n; n++) {
    if (fx < fy) { b = y; y = x; fy = fx; x = a + part(b - a); fx = f(x); } else { a = x; x = y; fx = fy; y = b - part(b - a); fy = f(y); }
  }
  return fx < fy ? x : y;
}
export function crossingIn(f: (t: Moment) => number, over: Moment, under: Moment): Moment {
  let a = over, b = under;
  for (let n = 0; n < HALVINGS && (a > b ? a - b : b - a) > 1n; n++) { const middle = (a + b) / 2n; if (f(middle) < 0) b = middle; else a = middle; }
  return b;
}
export function* lowsOf(f: (t: Moment) => number, every: bigint, from: Moment, to: Moment): Generator<{ number: bigint; at: Moment }> {
  const first = window(from, every).number, last = window(to, every).number + 1n;
  let before = f((first - 1n) * every), here = f(first * every);
  for (let number = first; number <= last; number++) {
    const after = f((number + 1n) * every);
    if (here <= before && here < after) yield { number, at: lowestIn(f, (number - 1n) * every, (number + 1n) * every) };
    before = here; here = after;
  }
}

const ABOUT_A_ROUND = 16, SAMPLED = 1n;
const everyStep = (periodS: number): bigint => (1n << 160n) / (rate(periodS) * BigInt(ABOUT_A_ROUND)) + SAMPLED;
const roundsOf = (span: Span, every: bigint) => Number((span.to - span.from) / every);

export function upAt(system: StarSystem, world: Body, onGround: Vector3, t: Moment): Vector3 {
  return turnBack(turnOf(system, world, t).flat(), onGround);
}

interface Disc { readonly sine: number; readonly cosine: number }
const discOf = (radiusM: number, awayM: number): Disc => { const sine = Math.min(1, radiusM / awayM); return { sine, cosine: Math.sqrt(1 - sine * sine) }; };
const both = (a: Disc, b: Disc): Disc => ({ sine: a.sine * b.cosine + a.cosine * b.sine, cosine: a.cosine * b.cosine - a.sine * b.sine });
function angleOf({ sine, cosine }: Disc): number {
  let low = 0, high = Math.PI / 2;
  for (let n = 0; n < HALVINGS; n++) { const middle = (low + high) / 2; if (sin(middle) < sine) low = middle; else high = middle; }
  return cosine < 0 ? Math.PI - low : low;
}
interface Sight { readonly gap: number; readonly apart: Disc; readonly sun: Disc; readonly cover: Disc; readonly own: Disc }
function sightOf({ system, world }: SkyOf, sun: Body, cover: Body, t: Moment, onGround?: Vector3): Sight {
  const all = places(system, t), middle = all.get(world.id)!, up = onGround && upAt(system, world, onGround, t), eye = up ? middle.map((x, k) => x + world.radius * up[k]!) as Vector3 : middle;
  const toSun = sub(all.get(sun.id)!, eye), toCover = sub(all.get(cover.id)!, eye), sunM = len(toSun), coverM = len(toCover), cosine = dot(toSun, toCover) / (sunM * coverM);
  const across: Vector3 = [toSun[1] * toCover[2] - toSun[2] * toCover[1], toSun[2] * toCover[0] - toSun[0] * toCover[2], toSun[0] * toCover[1] - toSun[1] * toCover[0]];
  const sunDisc = discOf(sun.radius, sunM), coverDisc = discOf(cover.radius, coverM), own = onGround ? { sine: 0, cosine: 1 } : discOf(world.radius, coverM);
  return { gap: both(both(sunDisc, coverDisc), own).cosine - cosine, apart: { sine: len(across) / (sunM * coverM), cosine }, sun: sunDisc, cover: coverDisc, own };
}
function coveredBy({ apart, sun, cover, own }: Sight): { share: number; kind: 'Total' | 'Ring' | 'Partial' } {
  const least = Math.max(0, angleOf(apart) - angleOf(own)), s = angleOf(sun), c = angleOf(cover);
  if (least <= c - s) return { share: 1, kind: 'Total' };
  if (least <= s - c) return { share: c / s, kind: 'Ring' };
  return { share: Math.min(1, (s + c - least) / (2 * s)), kind: 'Partial' };
}
export function eclipses(of: SkyOf): HappeningLaw {
  const { system, world, address } = of;
  const covers = system.bodies.filter(b => b.kind !== 'star' && b.id !== world.id && (b.about === world.id || world.about === b.id));
  const pairs = stars(system).filter(sun => sun.id !== world.id).flatMap(sun => covers.map(cover => ({ sun, cover, every: everyStep(periodOf(system, cover.about === world.id ? cover.id : world.id)) })));
  return {
    kind: 'eclipse', everyS: Math.min(Infinity, ...pairs.map(p => 6 * ABOUT_A_ROUND * seconds(p.every))),
    between(span: Span): Told {
      const samples = pairs.reduce((sum, p) => sum + roundsOf(span, p.every), 0);
      if (samples > ABOUT_A_ROUND * MOST_TOLD) return { happenings: [], tooMany: [{ kind: 'eclipse', about: samples / ABOUT_A_ROUND, what: 'meetings of moon and sun to look through' }] };
      const found: Happening[] = [];
      for (const { sun, cover, every } of pairs) {
        const gap = (t: Moment) => sightOf(of, sun, cover, t).gap;
        const distance = (t: Moment) => -sightOf(of, sun, cover, t).apart.cosine;
        for (const { number, at } of lowsOf(distance, every, span.from - 2n * every, span.to + 2n * every)) {
          if (gap(at) >= 0) continue;
          const start = crossingIn(gap, at - 2n * every, at), end = crossingIn(gap, at + 2n * every, at), id = `${address}/eclipse/${sun.id}.${cover.id}.${number}`;
          let seen = coveredBy(sightOf(of, sun, cover, at)), peak = at;
          if (span.area) {
            const here = span.area.middle, local = (t: Moment) => -sightOf(of, sun, cover, t, here).apart.cosine;
            peak = lowestIn(local, start, end);
            const sight = sightOf(of, sun, cover, peak, here), all = places(system, peak), toSun = sub(all.get(sun.id)!, all.get(world.id)!);
            if (sight.gap >= 0 || dot(upAt(system, world, here, peak), toSun) <= 0) continue;
            seen = coveredBy(sight);
          }
          const one: Happening = { id, kind: 'eclipse', label: `${seen.kind} eclipse`, start, peak: at, end, strength: seen.share, unit: 'share of the width of the sun', why: `${cover.name} passes before ${sun.name}` };
          if (overlaps(one, span)) found.push(one);
        }
      }
      return { happenings: found, tooMany: [] };
    },
  };
}

// source: Newton 1687: height of a sea in balance with the pull of a mass far off, (m / M) R^4 / d^3 (3 cos^2 z - 1) / 2; coasts and the sea's own swing are not in it.
export const pullsOn = (world: Body, b: Body): boolean => b.id !== world.id && (b.kind === 'star' || b.about === world.id || world.about === b.id);
export function balancedTideM({ system, world }: SkyOf, onGround: Vector3, t: Moment): number {
  const all = places(system, t), middle = all.get(world.id)!, up = upAt(system, world, onGround, t);
  return system.bodies.reduce((sum, b) => {
    if (!pullsOn(world, b)) return sum;
    const to = sub(all.get(b.id)!, middle), away = len(to), c = dot(up, to) / away;
    const standing = world.locked && world.orbit && world.about === b.id ? raisedM(world, b, world.orbit.a, onGround[0]) : 0;
    return sum + raisedM(world, b, away, c) - standing;
  }, 0);
}
// source: the ground of a world that keeps one face to another has settled into the standing part of that one's pull, so the sea does not stand above it there; the other stays over the ground's first axis (orbit.ts turnOf).
const raisedM = (world: Body, b: Body, awayM: number, cosine: number): number => equilibriumRangeM(b.mass, world.mass, world.radius, awayM) * (cosine * cosine - 1 / 3);
export function mostTideM({ system, world }: SkyOf, t: Moment): number {
  const all = places(system, t), middle = all.get(world.id)!;
  return system.bodies.reduce((sum, b) => !pullsOn(world, b) ? sum
    : sum + raisedM(world, b, len(sub(all.get(b.id)!, middle)), 1) - (world.locked && world.orbit && world.about === b.id ? raisedM(world, b, world.orbit.a, 0) : 0), 0);
}
const LEAST_TIDE_M = 0.01;
export function tides(of: SkyOf): HappeningLaw {
  const dayS = of.world.locked ? periodOf(of.system, of.world.id) : Math.abs(of.world.day), every = everyStep(dayS);
  return {
    kind: 'high tide', everyS: dayS / 2,
    between(span: Span): Told {
      const here = span.area?.middle;
      if (!here || of.world.make !== 'sea') return { happenings: [], tooMany: [] };
      if (roundsOf(span, every) > ABOUT_A_ROUND * MOST_TOLD / 2) return { happenings: [], tooMany: [{ kind: 'high tide', about: 2 * roundsOf(span, every) / ABOUT_A_ROUND, what: 'high tides' }] };
      const found: Happening[] = [];
      for (const { number, at } of lowsOf(t => -balancedTideM(of, here, t), every, span.from - every, span.to + every)) {
        const heightM = balancedTideM(of, here, at), one: Happening = { id: `${of.address}/tide/${here.map(x => x.toFixed(6)).join()}/${number}`, kind: 'high tide', label: 'High tide', start: at, peak: at, end: at, strength: heightM, unit: 'm', onGround: here, why: 'the pulls of moons and sun stand highest here' };
        if (heightM > LEAST_TIDE_M && overlaps(one, span)) found.push(one);
      }
      return { happenings: found, tooMany: [] };
    },
  };
}
