import { describe, expect, it } from 'vitest';
import { direction, faceOf } from '../../../../../src/core/math/cube';
import { convertVector, universeFrame, type Vec3 } from '../../../../../src/core/physics/frames/coordinates';
import type { Vector3 } from '../../../../../src/core/physics/light/sunlight';
import { systemFrames } from '../../../../../src/engine/simulate/worlds/scene';
import { placed, systemFrame } from '../../../../../src/session/star-systems/scene';
import { HappeningCalendar, NOBODY } from '../../../../../src/makers/shared/happenings/calendar';
import { cellStepsFor, countOf } from '../../../../../src/makers/shared/happenings/chance';
import { eruptions, falls, quakes, steeperBy, type QuakeMap } from '../../../../../src/makers/shared/happenings/ground';
import type { Happening, HappeningLaw, Span } from '../../../../../src/makers/shared/happenings/record';
import { balancedTideM, eclipses, tides, upAt } from '../../../../../src/makers/shared/happenings/sky';
import { DAY_S, SOL, earth } from './earth';
import { SECOND, YEAR_S, seconds, steps, type Moment } from '../../../../../src/universe/time/clock';
import { places } from '../../../../../src/universe/systems/orbits/orbit';
import { bodyOf } from '../../../../../src/universe/systems/record';

const YEAR = steps(YEAR_S), DAY = steps(DAY_S), N = 32;
const plain = { address: 'sun/earth', seed: 77, radiusM: 6.371e6 };
const everywhere = (yearly: number): QuakeMap => ({ nodesAcross: N, yearlyPer10000Km2: new Float32Array(6 * (N + 1) ** 2).fill(yearly) });
const belt: QuakeMap = { nodesAcross: N, yearlyPer10000Km2: Float32Array.from({ length: 6 * (N + 1) ** 2 }, (_, k) => {
  const face = Math.floor(k / (N + 1) ** 2), j = Math.floor(k / (N + 1)) % (N + 1), i = k % (N + 1), [, , z] = direction(face, 2 * i / N - 1, 2 * j / N - 1);
  return Math.abs(z) < 0.2 ? 0.1 : 0;
}) };
const volcanoes = Array.from({ length: 40 }, (_, number) => ({ number, place: direction(number % 6, (number % 7) / 7 - 0.4, (number % 11) / 11 - 0.4) }));
const system = earth(), world = bodyOf(system, 'earth')!, sky = { address: 'sun/earth', system, world };
const calm = everywhere(0.0001), LAWS = { quake: quakes(plain, calm), fall: falls({ ...plain, massKg: world.mass }), eruption: eruptions({ ...plain, heatWm2: 0.092, volcanoes }), eclipse: eclipses(sky) };
const all = (law: HappeningLaw, span: Span): Happening[] => { const told = law.between(span); expect(told.tooMany).toEqual([]); return [...told.happenings]; };
const ids = (list: readonly Happening[]) => list.map(h => `${h.id} ${h.start} ${h.end} ${h.strength}`).sort();

describe('one date however it is asked', () => {
  const calendar = new HappeningCalendar(Object.values(LAWS)), from = 12_345n * DAY + 99n;
  const told = (span: Span) => { const r = calendar.between(span); if (!r.ok) throw Error(r.error.kind); expect(r.value.tooMany).toEqual([]); return r.value.happenings; };
  it('a year whole is its days, forwards, backwards and mixed', () => {
    const whole = ids(told({ from, to: from + 360n * DAY }));
    expect(new Set(whole.map(id => id.split('/')[2]))).toEqual(new Set(['quake', 'fall', 'eruption', 'eclipse']));
    const days = Array.from({ length: 360 }, (_, n) => BigInt(n));
    for (const order of [days, [...days].reverse(), days.map(n => n * 77n % 360n)]) {
      const met = new Set(order.flatMap(n => ids(told({ from: from + n * DAY, to: from + (n + 1n) * DAY }))));
      expect([...met].sort()).toEqual(whole);
    }
  }, 60_000);
  it('a part of the ground asked alone has what the whole world has there', () => {
    const area = { middle: direction(4, 0.17, -0.04), radiusM: 1.8e6 }, chord = (p: Vector3) => Math.hypot(...p.map((x, k) => x - area.middle[k]!)) * plain.radiusM;
    for (const [law, years] of [[quakes(plain, everywhere(0.0003)), 1n], [LAWS.fall, 200n], [LAWS.eruption, 20n]] as const) {
      const span = { from: 0n, to: years * YEAR };
      const within = all(law, span).filter(h => chord(h.onGround!) <= area.radiusM);
      expect(within.length).toBeGreaterThan(0);
      expect(ids(all(law, { ...span, area }))).toEqual(ids(within));
    }
  });
  it('the next and the last are those of a long list, far from today too', () => {
    for (const t of [0n, -3_000_000n * YEAR + 5n, 9_000_000_000n * YEAR]) for (const [kind, law] of Object.entries(LAWS)) {
      const list = all(law, { from: t - 2n * YEAR, to: t + 2n * YEAR }).filter(h => h.kind === kind).sort((a, b) => a.start < b.start ? -1 : 1);
      const next = calendar.next(t, { kind }), last = calendar.last(t, { kind });
      expect(next.ok && next.value.id).toBe(list.find(h => h.start > t)!.id);
      expect(last.ok && last.value.id).toBe(list.filter(h => h.start < t).at(-1)!.id);
    }
  }, 60_000);
});

describe('counts follow their laws', () => {
  it('the count of a cell has the mean and spread of Poisson', () => {
    for (const mean of [0.3, 1, 2]) {
      const list = Array.from({ length: 20_000 }, (_, k) => countOf(mean, (k + 0.5) / 20_000)), m = list.reduce((a, b) => a + b) / list.length;
      expect(m).toBeCloseTo(mean, 2); expect(list.reduce((a, b) => a + (b - m) ** 2, 0) / list.length).toBeCloseTo(mean, 1);
    }
  });
  it('quakes are as many as the map says, where it says, a tenth for each magnitude', () => {
    const list = all(quakes(plain, belt), { from: 0n, to: YEAR / 8n, least: 5 }).filter(h => h.kind === 'quake'), areaM2 = 4 * Math.PI * plain.radiusM ** 2 * 0.2, expected = 0.1 * areaM2 / 1e10 / 8;
    const strong = list.filter(h => h.strength >= 5);
    expect(Math.abs(strong.length - expected)).toBeLessThan(5 * Math.sqrt(expected));
    for (const { onGround } of list) expect(Math.abs(onGround![2])).toBeLessThan(0.25);
    const six = strong.filter(h => h.strength >= 6).length; expect(Math.abs(six - expected / 10)).toBeLessThan(5 * Math.sqrt(expected / 10));
  });
  it('spreads evenly over a ball where the rate is even', () => {
    const list = all(quakes(plain, everywhere(0.05)), { from: 0n, to: YEAR, least: 5 }).filter(h => h.kind === 'quake' && h.strength >= 5);
    const faces = Array.from({ length: 6 }, (_, f) => list.filter(h => faceOf(h.onGround!).face === f).length), high = list.filter(h => h.onGround![2] > 0.5).length;
    expect(list.length).toBeGreaterThan(2000);
    for (const n of faces) expect(Math.abs(n - list.length / 6)).toBeLessThan(5 * Math.sqrt(list.length / 6));
    expect(Math.abs(high - list.length / 4)).toBeLessThan(5 * Math.sqrt(list.length / 4));
  });
  it('falls of a kiloton are 3.7 a year on Earth, of a megaton one in 500 thereof', () => {
    const list = all(LAWS.fall, { from: 0n, to: 1000n * YEAR }), great = list.filter(h => h.strength >= 4.184e15).length;
    expect(Math.abs(list.length - 3700)).toBeLessThan(300); expect(Math.abs(great - 3700 * 1000 ** -0.9)).toBeLessThan(15);
  });
  it('a share of a law bends as the law', () => { expect(steeperBy(5, 6, 1, 0)).toBeCloseTo(5, 12); expect(steeperBy(2, 50, 1, 0.9)).toBeCloseTo(3, 9); });
});

describe('what follows', () => {
  const law = quakes(plain, everywhere(0.05)), wide = all(law, { from: 0n, to: YEAR, least: 5 }), after = wide.filter(h => h.parent);
  it('aftershocks come after, near and weaker, and are found when only their own hour is asked for', () => {
    expect(after.length).toBeGreaterThan(100);
    for (const child of after.slice(0, 40)) {
      const main = wide.find(h => h.id === child.parent);
      if (main) { expect(child.start).toBeGreaterThanOrEqual(main.start); expect(child.strength).toBeLessThanOrEqual(main.strength); expect(Math.hypot(...child.onGround!.map((x, k) => x - main.onGround![k]!)) * plain.radiusM).toBeLessThanOrEqual(main.reachM!); }
      expect(all(law, { from: child.start, to: child.start + SECOND, least: 5 }).map(h => h.id)).toContain(child.id);
    }
  });
  it('a quake that people prevented has no aftershocks, and what they made stands among the rest', () => {
    const child = after.find(h => wide.some(m => m.id === h.parent))!, made: Happening = { ...child, id: 'made/1', parent: undefined, label: 'Blast' };
    const span = { from: child.start, to: child.start + SECOND }, list = (people = NOBODY) => { const r = new HappeningCalendar([law], people).between(span); return r.ok ? r.value.happenings.map(h => h.id) : []; };
    expect(list()).toContain(child.id);
    const changed = list({ prevented: id => id === child.parent, made: () => [made] });
    expect(changed).not.toContain(child.id); expect(changed).toContain('made/1');
  });
});

describe('the sky by its motion', () => {
  it('up on the ground\'s axes is up where the ground is drawn', () => {
    const t = 5n * DAY + 12345n, scene = placed(system, systemFrame(system, universeFrame(), [0, 0, 0]), t, null), sphere = scene.spheres.find(s => s.id === 'earth')!, d: Vector3 = [0.48, 0.6, 0.64], ground = systemFrames(scene).solid.find(s => s.frame.id.endsWith('/earth'))!.ground;
    const drawn = convertVector(d.map(x => x * 1000) as Vec3, ground, scene.frame), sun = scene.spheres.find(s => s.id === 'sun')!, toSun = sun.position.map((x, k) => x - sphere.position[k]!) as Vector3;
    const at = places(system, t), own = at.get('sun')!.map((x, k) => x - at.get('earth')![k]!) as Vector3, up = upAt(system, world, d, t), cos = (a: readonly number[], b: readonly number[]) => a.reduce((s, x, k) => s + x * b[k]!, 0) / Math.hypot(...a) / Math.hypot(...b);
    expect(cos(up, own)).toBeCloseTo(cos(drawn, toSun), 6);
  });
  it('eclipses are two to five a year when the moon\'s way is tilted, none are missed, each lasts hours', () => {
    const list = all(LAWS.eclipse, { from: 0n, to: 40n * YEAR });
    expect(list.length / 40).toBeGreaterThan(1.9); expect(list.length / 40).toBeLessThan(3);
    for (const { start, peak, end, strength } of list) { expect(start < peak && peak < end).toBe(true); expect(seconds(end - start)).toBeLessThan(8 * 3600); expect(strength).toBeGreaterThan(0); expect(strength).toBeLessThanOrEqual(1); }
    let slow = 0;
    const gap = (t: Moment) => { const p = places(system, t), e = p.get('earth')!, v = (id: string) => p.get(id)!.map((x, k) => x - e[k]!), s = v('sun'), m = v('moon'), S = Math.hypot(...s), M = Math.hypot(...m); return Math.acos(s.reduce((q, x, k) => q + x * m[k]!, 0) / S / M) - Math.asin(SOL.radius / S) - Math.asin(1.7374e6 / M) - Math.asin(world.radius / M); };
    for (let t = 0n, was = gap(0n) < 0; t < 4n * YEAR; t += 1800n * SECOND) { const is = gap(t) < 0; if (is && !was) slow++; was = is; }
    expect(all(LAWS.eclipse, { from: 0n, to: 4n * YEAR }).length).toBe(slow);
  }, 60_000);
  it('from one place fewer are seen, by the same names and dates', () => {
    const whole = all(LAWS.eclipse, { from: 0n, to: 20n * YEAR }), here = all(LAWS.eclipse, { from: 0n, to: 20n * YEAR, area: { middle: [0.8, 0, 0.6], radiusM: 1e5 } });
    expect(here.length).toBeGreaterThan(3); expect(here.length).toBeLessThan(whole.length);
    for (const h of here) expect(whole.find(w => w.id === h.id)).toMatchObject({ start: h.start, peak: h.peak, end: h.end });
  });
  it('the sea in balance with moon and sun stands as high as Newton has it, highest twice a day', () => {
    let most = -Infinity, least = Infinity;
    for (let k = 0; k < 24 * 30; k++) { const h = balancedTideM(sky, [1, 0, 0], BigInt(k) * 3600n * SECOND); most = Math.max(most, h); least = Math.min(least, h); }
    // source: 0.36 m by the moon and 0.16 m by the sun, more by a sixth when the moon is nearest
    expect(most).toBeGreaterThan(0.45); expect(most).toBeLessThan(0.6); expect(least).toBeGreaterThan(-0.31); expect(least).toBeLessThan(-0.2);
    const list = all(tides(sky), { from: 0n, to: 30n * DAY, area: { middle: [1, 0, 0], radiusM: 1 } });
    expect(list.length).toBeGreaterThanOrEqual(57); expect(list.length).toBeLessThanOrEqual(59);
  });
});

describe('what cannot be told', () => {
  it('says how many there are instead of listing too many, and never lists a part', () => {
    const told = quakes(plain, everywhere(0.05)).between({ from: 0n, to: 100n * YEAR });
    expect(told.tooMany.length).toBeGreaterThan(0); expect(told.tooMany[0]!.about).toBeGreaterThan(4096);
    expect(told.happenings.every(h => h.strength >= 6 || h.parent)).toBe(true);
    expect(LAWS.eclipse.between({ from: 0n, to: 1_000_000n * YEAR }).tooMany).toHaveLength(1);
  });
  it('finds a great quake among very many small ones', () => {
    const found = new HappeningCalendar([quakes(plain, everywhere(0.05))]).next(0n, { kind: 'quake', least: 8 });
    expect(found.ok && found.value.strength).toBeGreaterThanOrEqual(8);
  });
  it('names each failure', () => {
    const calendar = new HappeningCalendar([LAWS.fall]);
    expect(calendar.between({ from: 5n, to: 4n })).toMatchObject({ ok: false, error: { kind: 'ends before it begins' } });
    expect(calendar.next(0n, { kind: 'storm' })).toEqual({ ok: false, error: { kind: 'nobody makes these', named: 'storm' } });
    expect(new HappeningCalendar([eclipses({ ...sky, world: SOL })]).next(0n, { kind: 'eclipse' })).toMatchObject({ ok: false, error: { kind: 'nobody makes these' } });
    const told = new HappeningCalendar([{ ...LAWS.fall, between: () => ({ happenings: [], tooMany: [] }) }]).next(0n, { kind: 'fall' }); expect(told).toMatchObject({ ok: false, error: { kind: 'none found', named: 'fall' } });
  });
  it('cuts time so that a cell holds half to one', () => { for (const r of [1e-20, 3e-9, 0.7, 40]) { const mean = r * seconds(cellStepsFor(r)); expect(mean).toBeLessThanOrEqual(1); if (r > 1e-17) expect(mean).toBeGreaterThan(0.5); } });
});
