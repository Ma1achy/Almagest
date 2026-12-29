import { valueOf } from '../../names/value';
import { describe, expect, it } from 'vitest';
import { HappeningCalendar } from '../../../../src/makers/shared/happenings/calendar';
import { joinings, lives } from '../../../../src/makers/shared/happenings/lives';
import { momentAtCosmicGyr, momentFromDeltaGyr } from '../../../../src/universe/ages/cosmic-time';
import { stateAt } from '../../../../src/universe/ages/face';
import { joiningIn, kinOf } from '../../../../src/universe/ages/galaxy';
import { seenAt } from '../../../../src/universe/ages/seen';
import { stageEdgesGyr, starBodyAtAge, stellarTrack } from '../../../../src/universe/ages/stellar-track';
import { lifeOfSystem } from '../../../../src/universe/ages/system';
import { systemAt } from '../../../../src/universe/births/face';
import { addressRow, NOW, openCatalogue, placeOf } from '../../../../src/universe/catalogue/index';
import { FURTHEST_GYR } from '../../../../src/universe/time/limit';
import { snap } from '../../../../src/universe/time/epochs';
import { defaultCosmology } from '../../../../src/core/physics/cosmology';
import { efficiency, galaxy, haloPath, LAW, mainSequence } from '../../../../src/universe/census/galaxy';
import { BAND_NAMES } from '../../../../src/universe/census/starlight';
import { SECOND, YEAR_S, type Moment } from '../../../../src/universe/time/clock';
import { NONE } from '../../../../src/universe/common';
import { nowAt } from '../../../../src/universe/time/now';
import { makeSystem } from '../../../../src/universe/systems/make';
import { places } from '../../../../src/universe/systems/orbits/orbit';
import { AU, bodyOf, massOf, periodOf, stars, SUN_M, type Spec, type StarSystem, type Vector3 } from '../../../../src/universe/systems/record';
import { gravityM3KgS2 as G } from '../../../../src/core/physics/orbits/period';

const cosmos = defaultCosmology();

const YEAR: Moment = BigInt(YEAR_S) * SECOND, sky = openCatalogue({ seed: 1 });
const good = <T>(r: { ok: true; value: T } | { ok: false; error: unknown }): T => { if (!r.ok) throw Error(JSON.stringify(r.error)); return r.value; };
const away = (a: Vector3, b: Vector3 = [0, 0, 0]) => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
const singles = (n: number, over: Partial<Spec> = {}): Spec[] => Array.from({ length: n }, (_, i) => ({ seed: i + 1, mass: .8 + .012 * (i % 40), age: 3, metals: .05, stars: 1, ...over }));
const around = (() => { const a = sky.around(placeOf([0, 0, 0]), 22, NOW, 1e10); return Array.from({ length: a.count }, (_, i) => addressRow(a, i)); })();
const moonOf = (s: StarSystem, id: string) => bodyOf(s, id)!.orbit!.a;

describe('stars', () => {
  it('grow older by just the time between two moments', () => {
    const life = lifeOfSystem({ seed: 7, mass: 1, age: 4.6, metals: 0 }), a = good(life.at(-1_234_567_890n * YEAR)), b = good(life.at(2_000_000_110n * YEAR));
    expect(b.ageGyr - a.ageGyr).toBeCloseTo(3.234568, 12);
    expect(a.tracks.get('A')!.ageGyr).toBe(a.ageGyr);
  });
  it('tell one story, with their dead past and future', () => {
    const spec: Spec = { seed: 7, mass: 1, age: 4.6, metals: 0, stars: 1 }, at = (gyr: number) => good(stateAt({ spec, body: 'A' }, momentFromDeltaGyr(gyr)));
    expect([-5, -4.595, 0, 4.9, 8].map(t => at(t).phase)).toEqual(['not yet', 'being born', 'living', 'dying', 'what is left']);
    expect(at(8).body!.compact!.kind).toBe('white dwarf');
    expect(at(-5).changes).toEqual(at(8).changes);
    const early = momentFromDeltaGyr(-4.5995), births = systemAt(spec, early);
    expect(good(lifeOfSystem(spec).at(early)).system).toEqual(births.ok && births.value.system);
    expect(births.ok && births.value.birthMoment).toBe(at(0).born);
  });
  it('change without a step but where the helium lights, and fade by one law on both sides of today', () => {
    for (const mass of [.2, .5, 1, 3, 7]) {
      const p = stellarTrack(mass, 0, 0), edges = [p.dates.mainSequenceGyr, ...stageEdgesGyr(p)];
      for (const [i, edge] of edges.entries()) {
        if (mass >= .35 && i === 3 || edge >= p.dates.deathGyr) continue;
        const a = stellarTrack(mass, 0, edge * (1 - 1e-12)), b = stellarTrack(mass, 0, edge * (1 + 1e-12));
        for (const of of ['radiusSuns', 'temperatureK', 'luminositySuns', 'massSuns'] as const) expect(Math.abs(a[of] / b[of] - 1), `${mass} suns, edge ${i}, ${of}`).toBeLessThan(1e-3);
      }
    }
    for (const age of [.5, 6, 9.4]) {
      const sun = { ...stars(makeSystem({ seed: 3, mass: 1, age: 4, metals: 0, stars: 1 }))[0]!, radius: 1.3 * SUN_M };
      const at = (gyr: number) => starBodyAtAge(sun, age, 0, gyr).radiusSuns, off = starBodyAtAge(sun, age, 0, age).dates.turnoffGyr;
      expect(at(age)).toBeCloseTo(1.3, 12);
      for (const seam of [age, off]) expect(at(seam * (1 + 1e-9)) / at(seam * (1 - 1e-9))).toBeCloseTo(1, 4);
    }
  });
});

describe('systems', () => {
  it('are today what their maker makes, and a second before and after have not moved', () => {
    const specs: Spec[] = [...singles(30), ...Array.from({ length: 30 }, (_, i) => ({ seed: 100 + i, mass: .7 + .02 * i, age: 3, metals: 0 })), { seed: 17, mass: .6, age: 5.5, metals: -.1, dead: 2.2 }];
    let asked = 0;
    for (const spec of specs) {
      const life = lifeOfSystem(spec), today = good(life.at(0n)).system, now = places(today, 0n);
      expect(today).toEqual(makeSystem(spec));
      if (stars(today).some(b => b.feeds)) { expect(life.at(1n).ok).toBe(false); continue; }
      asked++;
      for (const t of [-1n, 1n]) {
        const { system } = good(life.at(t)), there = places(system, t);
        expect(system.bodies.map(b => [b.id, b.make])).toEqual(today.bodies.map(b => [b.id, b.make]));
        for (const b of today.bodies) {
          const o = bodyOf(system, b.id)!;
          expect(away(there.get(b.id)!, now.get(b.id)!), `${spec.seed} ${b.id}`).toBeLessThan(1e-3 + 1e-9 * away(now.get(b.id)!));
          expect(o.radius / b.radius).toBeCloseTo(1, 7); expect(o.warmth / Math.max(b.warmth, 1e-9)).toBeCloseTo(b.warmth ? 1 : 0, 3);
        }
      }
    }
    expect(asked).toBeGreaterThan(50);
  });
  it('widen as their star grows lighter, and never leap', () => {
    const spec = singles(40).find(s => lifeOfSystem(s).today.bodies.some(b => b.kind === 'planet' && b.orbit!.a > 5 * AU))!, life = lifeOfSystem(spec), far = life.today.bodies.find(b => b.kind === 'planet' && b.orbit!.a > 5 * AU)!;
    const death = life.changes.find(c => c.kind === 'planetary nebula')!, end = good(life.at(death.moment + YEAR)).system, before = massOf(life.today, 'A') + far.mass, after = massOf(end, 'A') + far.mass;
    expect(before / after).toBeGreaterThan(1.4);
    expect(bodyOf(end, far.id)!.orbit!.a / far.orbit!.a).toBeCloseTo(before / after, 9);
    let last: { a: number; t: Moment } | undefined, steps = 0;
    const span = death.moment - momentFromDeltaGyr(.03);
    for (let i = 0; i <= 2000; i++) {
      const t = span + (death.moment - span) * BigInt(i) / 2000n, a = bodyOf(good(life.at(t)).system, far.id)!.orbit!.a;
      if (last && a !== last.a) {
        steps++;
        let lo = last.t, hi = t; while (hi - lo > 1n) { const m = (lo + hi) / 2n; if (bodyOf(good(life.at(m)).system, far.id)!.orbit!.a === last.a) lo = m; else hi = m; }
        const [p, q] = [lo, hi].map(x => places(good(life.at(x)).system, x).get(far.id)!) as [Vector3, Vector3];
        expect(away(p, q) / away(p)).toBeLessThan(.021);
      }
      last = { a, t };
    }
    expect(steps).toBeGreaterThan(6);
  });
  it('lose the worlds their star reaches on the day it reaches them', () => {
    let met = 0;
    for (const spec of singles(60)) {
      const life = lifeOfSystem(spec);
      for (const c of life.changes) {
        if (c.kind !== 'swallowed' || bodyOf(life.today, c.body)!.kind === 'moon') continue;
        met++;
        const before = good(life.at(c.moment - 1000n * YEAR)), o = bodyOf(before.system, c.body)!.orbit!;
        expect(before.tracks.get('A')!.radiusSuns * SUN_M / (o.a * (1 - o.e))).toBeCloseTo(1, 1);
        expect(bodyOf(good(life.at(c.moment + YEAR)).system, c.body)).toBeUndefined();
        expect(good(stateAt({ spec, body: c.body }, c.moment + YEAR)).phase).toBe('gone');
      }
    }
    expect(met).toBeGreaterThan(20);
  });
  it('are kicked by an explosion as energy and spin ask: place and speed stay', () => {
    let kept = 0, lost = 0;
    for (const spec of [...singles(200, { mass: 9, age: .008 }), ...singles(200, { mass: 24, age: .003 })]) {
      const life = lifeOfSystem(spec), boom = life.changes.find(c => c.kind === 'supernova')!, b = good(life.at(boom.moment + SECOND)).system;
      const m = good(life.at(boom.moment - 1n)).system, M = massOf(m, 'A'), M2 = massOf(b, 'A');
      for (const w of m.bodies.filter(x => x.kind === 'planet')) {
        const all = places(m, boom.moment), pair = [w, ...m.bodies.filter(x => x.twin && x.about === w.id)], pairKg = pair.reduce((kg, x) => kg + x.mass, 0);
        const p = [0, 1, 2].map(i => pair.reduce((sum, x) => sum + all.get(x.id)![i]! * x.mass / pairKg, 0)) as [number, number, number], r = away(p), o = bodyOf(m, w.id)!.orbit!, v2 = G * (M + w.mass) * (2 / r - 1 / o.a), energy = v2 / 2 - G * (M2 + w.mass) / r, now = bodyOf(b, w.id);
        if (energy >= 0) { lost++; expect(now).toBeUndefined(); const out = life.changes.find(c => c.kind === 'thrown out' && c.body === w.id); if (out) expect(out.awayMS! ** 2 / 2 / energy).toBeCloseTo(1, 6); continue; }
        if (!now) continue;
        kept++;
        expect(now.orbit!.a / (-G * (M2 + w.mass) / (2 * energy))).toBeCloseTo(1, 6);
        expect(now.orbit!.a * (1 - now.orbit!.e ** 2) * (M2 + w.mass) / (o.a * (1 - o.e ** 2) * (M + w.mass))).toBeCloseTo(1, 6);
        expect(away(places(b, boom.moment).get(w.id)!, p) / r).toBeLessThan(1e-6);
      }
    }
    expect(lost).toBeGreaterThan(20); expect(kept).toBeGreaterThan(5);
  });
  it('drive moons out or in by the tide that put them where they are', () => {
    let out = 0; const ends = new Set<string>();
    for (const spec of singles(400)) {
      const life = lifeOfSystem(spec);
      for (const c of life.changes) if (c.kind.startsWith('moon ')) { ends.add(c.kind); expect(bodyOf(good(life.at(c.moment + YEAR)).system, c.body)).toBeUndefined(); }
      for (const m of life.today.bodies) {
        const planet = m.kind === 'moon' && m.make === 'rock' && !m.twin && bodyOf(life.today, m.about!);
        if (!planet || ['giant', 'neptune'].includes(planet.make) || planet.locked || planet.day > periodOf(life.today, m.id) || out >= 5) continue;
        out++;
        const first = good(life.at(momentFromDeltaGyr(-.9 * spec.age))).system, half = good(life.at(momentFromDeltaGyr(-spec.age / 2))).system, x = (a: number) => (a / planet.radius) ** 6.5;
        expect(moonOf(first, m.id) / planet.radius).toBeLessThan(.8 * moonOf(life.today, m.id) / planet.radius);
        expect(x(moonOf(half, m.id)) / ((x(moonOf(life.today, m.id)) + 3.5 ** 6.5) / 2)).toBeCloseTo(1, 0);
      }
    }
    expect(out).toBe(5); expect(ends.has('moon torn apart')).toBe(true);
  });
  it('say what is not known instead of guessing', () => {
    const dead = lifeOfSystem({ seed: 23, mass: .6, age: 5, metals: 0, dead: 2 });
    expect(dead.at(momentFromDeltaGyr(-4.9))).toMatchObject({ ok: false, error: { kind: 'not-in-yet' } });
    expect(dead.at(momentFromDeltaGyr(1)).ok).toBe(true);
    expect(dead.track(stars(dead.today)[0]!, dead.track(stars(dead.today)[0]!, 1).dates.giantTipGyr).radiusSuns).toBeGreaterThan(30);
    expect(lifeOfSystem({ seed: 1, mass: 1, age: 4, metals: 0, fed: .1 }).at(1n)).toMatchObject({ ok: false, error: { kind: 'not-in-yet' } });
    expect(lifeOfSystem({ seed: 1, mass: 1, age: 4, metals: 0 }).at(momentFromDeltaGyr(249))).toMatchObject({ ok: false });
    expect(lifeOfSystem({ seed: 1, mass: 1, age: 4, metals: 0, stars: 1, planets: 3 }).today).not.toEqual(lifeOfSystem({ seed: 1, mass: 1, age: 4, metals: 0, stars: 1 }).today);
  });
});

describe('galaxies', () => {
  const at = (i: number, gyr: number) => valueOf(sky.recordNow(around[i]!, snap(cosmos.etaMpc(cosmos.redshiftAtAgeGyr(gyr))))).galaxy, today = cosmos.ageGyr(0);
  it('pass today without a step in any band, by one law', () => {
    const name = { hi: 5, lo: 9 };
    for (const mass of [1e11, 1e12, 1e13, 1e14]) for (let lo = 1; lo < 9; lo++) {
      const ask = (t: number) => galaxy({ name: { ...name, lo }, path: haloPath(mass, 0), t }), a = ask(today - 1e-7), b = ask(today + 1e-7);
      for (const band of BAND_NAMES) expect(b.light[band] / a.light[band], `${mass} ${band}`).toBeCloseTo(1, 3);
      for (const of of ['sfr', 'hi', 'h2', 'dust', 'radius', 'stars', 'blackHole', 'av', 'speed'] as const) expect(Math.abs(b[of] / a[of] - 1), of).toBeLessThan(2e-3);
    }
  });
  it('fade and stop growing in the far future, asked in any order', () => {
    const gyrs = [99, 14, 50, 30, 70], first = gyrs.map(t => at(2, t)), again = [...gyrs].reverse().map(t => at(2, t)).reverse();
    expect(again).toEqual(first);
    const [end, soon, , mid, late] = first as [typeof first[0], typeof first[0], typeof first[0], typeof first[0], typeof first[0]];
    expect(mid!.stars).toBeGreaterThanOrEqual(soon!.stars); expect(late!.halo).toBe(end!.halo);
    expect(end!.light.r).toBeLessThan(.6 * mid!.light.r);
    expect(end!.age - late!.age).toBeCloseTo(29, 0);
  });
  it('change on the date that is told, to a step of the catalogue, though the census keeps its own count of years', () => {
    const near = momentFromDeltaGyr(.002); let met = 0;
    for (const at of around.slice(0, 12)) {
      const host = good(kinOf(sky, at));
      for (const h of good(new HappeningCalendar([joinings(host)]).between({ from: momentFromDeltaGyr(-6), to: momentFromDeltaGyr(30) })).happenings.slice(0, 6)) {
        const address = { ...host.address, path: h.id.split('/').slice(4, -1).map(Number) };
        if (address.path.length === host.address.path.length) continue;
        met++;
        expect(good(stateAt({ sky, address }, h.start - near)).phase, h.id).not.toBe('gone');
        expect(good(stateAt({ sky, address }, h.start + near)).phase, h.id).toBe('gone');
      }
    }
    expect(met).toBeGreaterThan(20);
  });
  it('go on bearing stars after today, by the fits of today', () => {
    const name = { hi: 5, lo: 9 }, ask = (t: number) => galaxy({ name, path: haloPath(2e11, 0), t }), n = 400, from = today + .01, to = 20, dt = (to - from) / n;
    const born = Array.from({ length: n }, (_, i) => ask(from + (i + .5) * dt).smoothSfr * dt * 1e9 * (1 - LAW.returned)).reduce((a, b) => a + b, 0), joined = ask(to).last;
    expect(joined?.t ?? 0).toBeLessThan(from);
    expect(born).toBeGreaterThan(.02 * ask(from).stars);
    expect((ask(to).stars - ask(from).stars) / born).toBeCloseTo(1, 0);
    expect(efficiency(1e12, -.5)).toBe(efficiency(1e12, 0)); expect(mainSequence(10, 60)).toBe(mainSequence(10, today));
  });
  it('tell their limits as values', () => {
    expect(nowAt(NONE, momentFromDeltaGyr(-15))).toMatchObject({ ok: false, error: { kind: 'before-beginning' } });
    expect(nowAt(NONE, momentAtCosmicGyr(FURTHEST_GYR + 2))).toMatchObject({ ok: false, error: { kind: 'beyond-law' } });
    expect(stateAt({ sky, address: { level: 10, cell: [0, 0, 0], path: [99] } }, 0n)).toMatchObject({ ok: false, error: { kind: 'address-not-found' } });
  });
  it('join on one date, told alike by both, by the record and by the calendar', () => {
    const host = good(kinOf(sky, around[2]!)), list = joiningIn(host).filter(a => a.merges > today && a.ratio > .01), a = list[0]!, address = { ...host.address, path: [...host.address.path, a.slot] }, late = momentAtCosmicGyr(a.merges);
    const span = { from: late - YEAR, to: late + YEAR }, [mine, its] = [host, good(kinOf(sky, address))].map(k => good(new HappeningCalendar([joinings(k)]).between(span)).happenings.filter(h => h.id.includes(`/${a.slot}/`)));
    expect(mine).toHaveLength(1); expect(its).toEqual(mine);
    const before = momentFromDeltaGyr(-.01), after = momentFromDeltaGyr(.01);
    expect(good(stateAt({ sky, address }, late + before)).phase).not.toBe('gone');
    expect(good(stateAt({ sky, address }, late + after))).toMatchObject({ phase: 'gone', galaxy: { joined: host.address } });
  });
});

describe('dates', () => {
  it('of stars and worlds are in the one calendar, whatever span is asked', () => {
    const spec = singles(60).find(s => lifeOfSystem(s).changes.some(c => c.kind === 'swallowed'))!, calendar = new HappeningCalendar(lives('here', spec)), all = good(calendar.between({ from: momentFromDeltaGyr(-20), to: momentFromDeltaGyr(40) })).happenings;
    expect(all.map(h => h.id)).toHaveLength(lifeOfSystem(spec).changes.length);
    expect(new Set(all.map(h => h.id)).size).toBe(all.length);
    const next = good(calendar.next(0n, { kind: 'swallowed' }));
    expect(next).toEqual(all.find(h => h.kind === 'swallowed'));
    expect(good(calendar.between({ from: next.start, to: next.start + 1n })).happenings).toContainEqual(next);
  });
  it('seen from afar are as old as the light, and nothing leaps on the way there', () => {
    const target = placeOf([240, 0, 0]); let last = -(1n << 90n), most = 0n;
    for (let i = 0; i <= 240; i++) { const seen = good(seenAt(target, { mode: 'light-running', moment: 0n, place: placeOf([i, 0, 0]) })); expect(seen >= last).toBe(true); if (i) most = seen - last > most ? seen - last : most; last = seen; }
    expect(last).toBe(0n); expect(Number(most / YEAR) / 3.2616e6).toBeCloseTo(1, 1);
    const eye = { moment: 5n * YEAR, place: placeOf([200, 0, 0]) }, home = { moment: 0n, place: placeOf([0, 0, 0]) };
    expect(good(seenAt(target, { mode: 'everywhere', ...eye }))).toBe(eye.moment);
    expect(good(seenAt(target, { mode: 'light-stopped', ...eye, stoppedAt: home }))).toBe(good(seenAt(target, { mode: 'light-running', ...home })));
  });
});
