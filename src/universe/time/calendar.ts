import { noteFault } from '../../core/workers/spawn';
import { type Moment, moment, rate, seconds, validMoment } from './clock';
import * as det from '../../core/math/det';
import { along, eccentricAnomaly } from '../../core/physics/orbits/ellipse';
import { equator, orbitAxes, rateOf } from '../systems/orbits/orbit';
import { type Body, type StarSystem, type Vector3, bodyOf, pairOf } from '../systems/record';

export interface Part { id: 'year' | 'month' | 'day' | 'hour' | 'minute'; name: string }
export interface Calendar {
  id: string; name: string; parts: Part[];
  /** What it follows from. `day`, `year`: their mean lengths, s; `starts`: the year, at the northern spring or at the nearest point; `months`: by the moon named or by the seasons. */
  from: { world: string; day: number | null; year: number; starts: 'spring' | 'nearest'; months: { count: number; by: 'moon' | 'seasons'; moon?: string } | null };
  law: Law;
}
export interface Reading { value: number; text: string; least: number; most: number }
export interface Home { system: StarSystem; world: string; zero?: Moment }
interface Round { r: bigint; o: bigint }
interface Law { day: Round | null; year: Round; marks: bigint[];   before: bigint }

const ONE = 1n << 160n, TAU = 2 * Math.PI, LEAST_DAYS = 3, MOST_DAYS = 99, MOST_MONTHS = 99, MOST: Moment = (1n << 95n) - 1n;
const SEEN_RAD = 0.002;
const FELT = 0.02;
const floor = (a: bigint, b: bigint): bigint => { const q = a / b; return a < 0n && q * b !== a ? q - 1n : q; }, ceil = (a: bigint, b: bigint) => -floor(-a, b);
const fixed = (turn: number): bigint => BigInt(Math.floor(turn * det.two(53))) << 107n, cut = (turn: number) => Math.round(turn * det.two(40)) / det.two(40), share = (x: number) => x - Math.floor(x);
const dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], angle = (y: number, x: number) => share(cut(det.atan2(y, x) / TAU));
const at = (q: Round, t: Moment) => t * q.r + q.o, when = (q: Round, turns: bigint): Moment => ceil(turns - q.o, q.r);
const abs = (q: Round): Round => q.r < 0n ? { r: -q.r, o: -q.o } : q;

function rounder(s: StarSystem, id: string): { id: string; orbit: NonNullable<Body['orbit']>; about: string } | null {
  for (let b = bodyOf(s, id), deep = 0; b && b.about && b.orbit && deep < 8; deep++) {
    const up = bodyOf(s, b.about);
    if (!up || up.kind === 'star') return up || pairOf(s, b.about) ? { id: b.id, orbit: b.orbit, about: b.about } : null;
    b = up;
  }
  return null;
}
function mean(turn: number, e: number): number {
  const { s, c } = det.turn(turn), k = 1 + e * c, sE = Math.sqrt(1 - e * e) * s / k;
  return share(cut(det.atan2(sE, (e + c) / k) / TAU) - e * sE / TAU);
}
const kept = new WeakMap<StarSystem, Map<string, Calendar | null>>();
export function calendarOf(s: StarSystem, id: string): Calendar | null {
  let all = kept.get(s); if (!all) kept.set(s, all = new Map());
  let c = all.get(id); if (c === undefined) all.set(id, c = made(s, id));
  return c;
}
function made(s: StarSystem, id: string): Calendar | null {
  const b = bodyOf(s, id), sun = b && b.kind !== 'star' ? rounder(s, id) : null; if (!b || !sun) return null;
  const { e } = sun.orbit, [p, q, n] = orbitAxes(s, sun.about, sun.orbit), [x, y, pole] = equator(s, b), Y = rateOf(s, sun.id); if (Y <= 0n) return null;
  const way = dot(pole, n) < 0 ? -1 : 1, rise = Math.sqrt(Math.max(0, 1 - det.whole(dot(pole, n), 2))), byTilt = 2 * rise >= 4 * e;
  const spring = byTilt && rise > 1e-9 ? angle(dot(p, pole), -dot(q, pole)) : 0, zero = mean(spring, e), year: Round = { r: Y, o: fixed(share(sun.orbit.phase - zero)) };
  const locked = b.locked && b.orbit, spin = locked ? rateOf(s, id) : rate(b.day), over = spin - BigInt(way) * Y; let day: Round | null = null;
  if (!(locked && sun.id === id) && over !== 0n) {
    const N = 64; let off = 0, first = 0;
    for (let i = 0; i < N; i++) {
      const M = (i + .5) / N, d = along(sun.orbit, eccentricAnomaly(M, e), [p, q]), one = share(angle(-dot(d, y), -dot(d, x)) - way * M);
      if (!i) first = one; off += share(one - first + .5) - .5;
    }
    const ground = locked ? share(b.orbit!.phase + .5) : share(b.turn);
    day = abs({ r: over, o: fixed(share(ground - way * sun.orbit.phase - share(first + off / N) + .5)) });
  }
  const days = day ? Number(day.r * 1000000n / Y) / 1e6 : 0, change = Math.max(2 * rise, 4 * e);
  let by: 'moon' | 'seasons' | null = null, moon: string | undefined, count = 0, looks = SEEN_RAD;
  if (day) for (const m of s.bodies) {
    if (m.about !== id || m.kind !== 'moon' || !m.orbit) continue;
    const size = 2 * m.radius / m.orbit.a, back = dot(orbitAxes(s, id, m.orbit)[2], n) < 0 ? -1n : 1n, r = abs({ r: rateOf(s, m.id) - back * Y, o: 0n }).r, k = Number((2n * r + Y) / (2n * Y));
    if (size >= looks && k >= 2 && k <= MOST_MONTHS && days / k >= LEAST_DAYS) { looks = size; by = 'moon'; moon = m.id; count = k; }
  }
  if (!by && day && change >= FELT && days / 4 >= LEAST_DAYS) { by = 'seasons'; count = 4; }
  let marks = [0]; if (by) for (let top = Math.floor(MOST_MONTHS / count), k = Math.min(top, Math.ceil(days / count / MOST_DAYS)); ; k++) {
    marks = Array.from({ length: count * k }, (_, i) => i ? share(mean(share(spring + i / (count * k)), e) - zero) : 0); const long = marks.map((a, i) => days * ((marks[i + 1] ?? 1) - a));
    if (Math.min(...long) < LEAST_DAYS) { const n = count * Math.min(top, Math.ceil(days / count / (MOST_DAYS - 1))); marks = Array.from({ length: n }, (_, i) => i / n); break; }
    if (k === top || Math.max(...long) < MOST_DAYS) break;
  }
  const law: Law = { day, year, marks: marks.map(fixed), before: 0n }, part = (i: Part['id'], name: string): Part => ({ id: i, name });
  return numbered({ id, name: b.name, law, parts: [part('year', 'Year'), ...by ? [part('month', 'Month')] : [], ...day ? [part('day', 'Day')] : [], part('hour', 'Hour'), part('minute', 'Minute')],
    from: { world: id, day: day ? length(day.r) : null, year: length(Y), starts: byTilt ? 'spring' : 'nearest', months: by ? { count: marks.length, by, ...moon ? { moon } : {} } : null } }, 0n);
}
const length = (r: bigint) => seconds(ONE / r);
const numbered = (c: Calendar, zero: Moment): Calendar => ({ ...c, law: { ...c.law, before: dated(c.law, zero).year - 1n } });

interface Dated { year: bigint; month: number; day: bigint; rest: bigint }
const first = (l: Law, year: bigint, month: number): bigint => { const n = BigInt(l.marks.length), y = year + floor(BigInt(month), n), m = Number(BigInt(month) - floor(BigInt(month), n) * n); return at(l.day!, when(l.year, (y << 160n) + l.marks[m]!)) >> 160n; };
function dated(l: Law, t: Moment): Dated {
  const y = at(l.year, t), year = y >> 160n; if (!l.day) return { year, month: 0, day: 0n, rest: y - (year << 160n) };
  const d = at(l.day, t), day = d >> 160n, rest = d - (day << 160n);
  const own = first(l, year + 1n, 0) <= day ? year + 1n : first(l, year, 0) > day ? year - 1n : year; let month = 0;
  for (let end = l.marks.length; end - month > 1;) { const mid = (month + end) >> 1; if (first(l, own, mid) > day) end = mid; else month = mid; }
  return { year: own, month, day, rest };
}
export function calendarsOf(system: StarSystem | null, world: string | null, home: Home | null): Calendar[] {
  const h = home && calendarOf(home.system, home.world), w = system && world ? calendarOf(system, world) : null;
  return [...h ? [{ ...numbered(h, home.zero ?? 0n), id: 'home', name: 'Home' }] : [], ...w ? [w] : []];
}
const two = (n: number) => String(n).padStart(2, '0');
export function read(c: Calendar, now: Moment): Reading[] {
  const l = c.law, d = dated(l, now), minutes = Number(d.rest * 1440n >> 160n), from = l.day ? first(l, d.year, d.month) : 0n, edge = (t: Moment) => Number(dated(l, t).year - l.before);
  return c.parts.map(({ id }): Reading => {
    if (id === 'year') { const value = Number(d.year - l.before); return { value, text: String(value), least: edge(-MOST - 1n) + 1, most: edge(MOST) - 1 }; }
    if (id === 'month') return { value: d.month + 1, text: String(d.month + 1), least: 1, most: l.marks.length };
    if (id === 'day') { const value = Number(d.day - from) + 1; return { value, text: String(value), least: 1, most: Number(first(l, d.year, d.month + 1) - from) }; }
    return id === 'hour' ? { value: Math.floor(minutes / 60), text: two(Math.floor(minutes / 60)), least: 0, most: 23 } : { value: minutes % 60, text: two(minutes % 60), least: 0, most: 59 };
  });
}
export function write(c: Calendar, now: Moment, part: number, value: number): Moment {
  const l = c.law, id = c.parts[part]?.id, was = read(c, now)[part]; if (!id || !was || !Number.isSafeInteger(value) || value === was.value) return now;
  const d = dated(l, now), by = BigInt(value - was.value), own = l.day ?? l.year; let whole = l.day ? d.day : d.year, rest = d.rest;
  if (id === 'day') whole += by;
  else if (id === 'hour' || id === 'minute') { const n = id === 'hour' ? 24n : 1440n; rest = ceil(rest * n + (by << 160n), n); }
  else if (!l.day) whole += by;
  else { const year = id === 'year' ? d.year + by : d.year, month = id === 'month' ? value - 1 : d.month, start = first(l, year, month), last = first(l, year, month + 1) - 1n, to = start + d.day - first(l, d.year, d.month); whole = to > last ? last : to; }
  const t = when(own, (whole << 160n) + rest);
  if (!validMoment(String(t))) {
    noteFault('That date is outside the range of the universe clock');
    return now;
  }
  return moment(t);
}
