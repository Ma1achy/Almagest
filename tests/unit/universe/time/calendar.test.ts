/** The date on a world (src/universe/time/calendar.ts), against where its sun really stands (systems/orbit.ts). */
import { expect, it } from 'vitest';
import { calendarOf, calendarsOf, read, write, type Calendar } from '../../../../src/universe/time/calendar';
import { steps, type Moment } from '../../../../src/universe/time/clock';
import { makeSystem } from '../../../../src/universe/systems/make';
import { equator, places, turnOf } from '../../../../src/universe/systems/orbits/orbit';
import { AU, DAY, EARTH_KG, EARTH_M, SUN_KG, SUN_K, SUN_M, bodyOf, kepler3, type Body, type StarSystem, type V3 } from '../../../../src/universe/systems/record';

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a: V3): V3 => a.map(x => x / Math.hypot(...a)) as V3, RAD = Math.PI / 180;
const body = (b: Partial<Body> & { id: string }): Body => ({ name: b.id, kind: 'planet', make: 'rock', about: 'sun', orbit: null, mass: EARTH_KG, radius: EARTH_M, temperature: 0, day: DAY, tilt: 0, lean: 0, turn: .3, locked: false, warmth: 280, air: 1e5, ...b });
const orbit = (a: number, e = 0, phase = .1) => ({ a, e, inc: .02, node: 1, peri: 2, phase });
const system = (...b: (Partial<Body> & { id: string })[]): StarSystem => ({ spec: { seed: 1, mass: 1, age: 4.6, metals: 0 }, pairs: [], belts: [], bodies: [body({ id: 'sun', kind: 'star', make: 'star', about: null, mass: SUN_KG, radius: SUN_M, temperature: SUN_K, day: 25 * DAY }), ...b.map(body)] });
const month = kepler3(3.844e8, EARTH_KG * 1.0123);
const HOME = system({ id: 'earth', orbit: orbit(AU, .0167), tilt: 23.44 * RAD, lean: 1.3, day: 86164.0905 }, { id: 'moon', kind: 'moon', about: 'earth', mass: .0123 * EARTH_KG, radius: 1.737e6, orbit: orbit(3.844e8, .055), day: month, locked: true },
  { id: 'mars', orbit: orbit(1.5237 * AU, .0934), mass: .107 * EARTH_KG, radius: 3.39e6, tilt: 25.19 * RAD, lean: 4, day: 88642.66 }, { id: 'venus', orbit: orbit(.7233 * AU, .0068), tilt: 177.4 * RAD, day: 243.02 * DAY },
  { id: 'near', orbit: orbit(.05 * AU), locked: true, day: kepler3(.05 * AU, SUN_KG + EARTH_KG) }, { id: 'oval', orbit: orbit(2 * AU, .4), tilt: .05, day: 7e4 }, { id: 'plain', orbit: orbit(1.2 * AU, .001), tilt: .002, day: 9e4 }, { id: 'giant', orbit: orbit(9.58 * AU, .0565), tilt: 26.7 * RAD, day: 38362 });
const at = (c: Calendar, now: Moment) => read(c, now).map(r => r.value), of = (id: string) => calendarOf(HOME, id)!, put = (c: Calendar, now: Moment, v: number[]) => v.reduce((t, x, i) => write(c, t, i, x), now);
/** Way to the sun and the world's axes. */
function sun(s: StarSystem, id: string, t: Moment, star = 'sun') { const p = places(s, t), a = p.get(id)!, b = p.get(star)!; return { d: unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), ax: turnOf(s, bodyOf(s, id)!, t), pole: equator(s, bodyOf(s, id)!)[2] }; }

it('gives the Earth twelve months for its moon, a year from its spring, and a day more when the sky says so', () => {
  const c = of('earth'); expect(c.parts.map(p => p.name)).toEqual(['Year', 'Month', 'Day', 'Hour', 'Minute']); expect(c.from).toMatchObject({ starts: 'spring', months: { count: 12, by: 'moon', moon: 'moon' } }); expect(c.from.day).toBeCloseTo(86400, 0);
  const long = Array.from({ length: 400 }, (_, y) => { const t = put(c, 0n, [y + 1, 1, 1, 0, 0]); return Array.from({ length: 12 }, (_, m) => read(c, write(c, t, 1, m + 1))[2]!.most); });
  for (const y of long) { const all = y.reduce((a, b) => a + b); expect([365, 366]).toContain(all); for (const m of y) { expect(m).toBeGreaterThanOrEqual(29); expect(m).toBeLessThanOrEqual(32); } }
  expect(long.flat().reduce((a, b) => a + b) / 400).toBeCloseTo(c.from.year / c.from.day!, 1);
});
it('has the sun over the first meridian at noon, and over the equator going north when the year starts', () => {
  for (const id of ['earth', 'mars', 'venus', 'giant', 'moon']) {
    const c = of(id), noon = (d: number) => put(c, 0n, [3, 1, 1, 12, 0].slice(-c.parts.length)) + steps(d * c.from.day!); let most = 0, sum = 0; const n = 200, days = c.from.year / c.from.day!;
    for (let i = 0; i < n; i++) { const { d, ax } = sun(HOME, id, write(c, write(c, noon(Math.round(i * days / n)), c.parts.length - 2, 12), c.parts.length - 1, 0)), h = Math.atan2(dot(d, ax[1]), dot(d, ax[0])) / RAD / 15; most = Math.max(most, Math.abs(h)); sum += h / n; }
    // Hours: the true sun runs before and behind the mean one, for Mars by 50 minutes; whole minutes and days cost the rest.
    expect(most, id).toBeLessThan({ earth: .32, mars: .92, giant: .9, venus: .3, moon: .35 }[id]!); expect(Math.abs(sum), id).toBeLessThan(.06);
  }
  for (const id of ['earth', 'mars', 'giant']) { const c = of(id), t = put(c, 0n, [7, 1, 1, 0, 0]), day = steps(c.from.day!), high = (x: Moment) => { const { d, pole } = sun(HOME, id, x); return dot(d, pole); }; expect(high(t - day / 100n), id).toBeLessThan(0); expect(high(t + day), id).toBeGreaterThan(0); }
});
it('lets each world follow from its own sky', () => {
  // Mars has no moon to count by here: its seasons, cut further so that no month has a hundred days. 668.6 days, as measured.
  const mars = of('mars'); expect(mars.from.year / mars.from.day!).toBeCloseTo(668.6, 0); expect(mars.from.months).toEqual({ count: 8, by: 'seasons' });
  expect(of('venus').from.day! / DAY).toBeCloseTo(116.75, 1); expect(of('venus').parts.map(p => p.id)).toEqual(['year', 'day', 'hour', 'minute']);
  expect(of('moon').from.day! / DAY).toBeCloseTo(29.5, 0); expect(of('moon').from.months).toEqual({ count: 4, by: 'seasons' });
  expect(of('oval').from.starts).toBe('nearest'); expect(of('plain').from.months).toBeNull(); expect(of('plain').parts.map(p => p.id)).toEqual(['year', 'day', 'hour', 'minute']);
  // One face to its star: its year is its one turn.
  expect(of('near').parts.map(p => p.id)).toEqual(['year', 'hour', 'minute']); expect(of('near').from.day).toBeNull(); expect(calendarOf(HOME, 'sun')).toBeNull();
  // At the nearest point the oval's year begins.
  const o = of('oval'), t = put(o, 0n, [4, 1, 1, 0, 0]), far = (x: Moment) => { const p = places(HOME, x); return Math.hypot(...p.get('oval')!.map((v, i) => v - p.get('sun')![i]!)); }, week = steps(8 * o.from.day!); expect(far(t)).toBeLessThan(far(t - week)); expect(far(t)).toBeLessThan(far(t + week));
});
it('counts a home from its own zero', () => {
  const chosen = steps(40.3 * 365.25 * DAY), [home, own] = calendarsOf(HOME, 'mars', { system: HOME, world: 'earth', zero: chosen }); expect([home!.id, home!.name, own!.id, own!.name]).toEqual(['home', 'Home', 'mars', 'mars']);
  expect(at(home!, chosen)[0]).toBe(1); expect(at(home!, 0n)[0]).toBeLessThan(-38); expect(at(own!, 0n)[0]).toBe(1); expect(at(home!, 0n).slice(1)).toEqual(at(of('earth'), 0n).slice(1));
  expect(calendarsOf(null, null, null)).toEqual([]); expect(calendarsOf(HOME, 'sun', null)).toEqual([]);
});
it('gives back what is written, carries on past the end, and knows no day that a month has not', () => {
  const systems = [HOME, ...[1, 2, 3, 5, 8, 13].map(seed => makeSystem({ seed, mass: .6 + .1 * (seed % 5), age: 4, metals: 0 }))]; let n = 0, seen = 0; const luck = () => { n = (n * 1103515245 + 12345) % 2147483648; return n / 2147483648; };
  for (const s of systems) for (const b of s.bodies) {
    const c = calendarOf(s, b.id); if (!c) continue; seen++;
    for (const far of [1, 1e3, 1e9]) for (let k = 0; k < 6; k++) {
      const now = steps((luck() - .5) * Math.min(far * c.from.year, 9e18)), was = read(c, now); was.forEach(r => { expect(r.value, b.id).toBeGreaterThanOrEqual(r.least); expect(r.value, b.id).toBeLessThanOrEqual(r.most); expect(Number(r.text)).toBe(r.value); });
      c.parts.forEach((p, i) => {
        const r = was[i]!, v = Math.min(r.most, Math.max(r.least, r.value + Math.round((luck() - .5) * Math.min(300, 2 * (r.most - r.least))))), to = write(c, now, i, v), is = read(c, to); expect(is[i]!.value, `${b.id} ${p.id}`).toBe(v);
        // The parts over it stay, and those under it, but for a day that is not there.
        is.forEach((x, j) => { if (j !== i) expect(x.value, `${b.id} ${p.id} ${c.parts[j]!.id}`).toBe(c.parts[j]!.id === 'day' && j > i ? Math.min(was[j]!.value, x.most) : was[j]!.value); });
        expect(write(c, now, i, r.value)).toBe(now);
        if (i) { const on = read(c, write(c, now, i, r.most + 1)); expect(on[i]!.value, `${b.id} ${p.id} carried`).toBe(r.least); }
      });
    }
  }
  expect(seen).toBeGreaterThan(40);
});
it('says the same however far off, and nothing outside the clock', () => {
  const c = of('earth'), y = read(c, 0n)[0]!; expect(y.most).toBeGreaterThan(2.9e11); expect(write(c, 0n, 0, y.most * 2)).toBe(0n); expect(at(c, write(c, 0n, 0, y.most))[0]).toBe(y.most); expect(at(c, write(c, 0n, 0, y.least))[0]).toBe(y.least);
});
