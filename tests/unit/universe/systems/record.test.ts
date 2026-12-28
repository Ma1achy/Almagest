import { describe, expect, it } from 'vitest';
import { steps, YEAR_S } from '../../../../src/universe/time/clock';
import { makeSystem } from '../../../../src/universe/systems/make';
import { redLight } from '../../../../src/universe/systems/bodies';
import { trouble } from '../../../../src/universe/systems/orbits/stable';
import { eccentricAnomaly } from '../../../../src/core/physics/orbits/ellipse';
import { orbitAxes, places, turnOf } from '../../../../src/universe/systems/orbits/orbit';
import { AU, massOf, periodOf, stars, type Vector3 } from '../../../../src/universe/systems/record';
import { gravityM3KgS2 as G } from '../../../../src/core/physics/orbits/period';

const make = (seed: number, more = {}) => makeSystem({ seed, mass: 1, age: 4.6, metals: 0, ...more });
const sub = (a: Vector3, b: Vector3): Vector3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = (v: Vector3) => Math.hypot(...v), dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const many = Array.from({ length: 300 }, (_, i) => make(i + 1));

describe('systems from seeds', () => {
  it('come out the same from the same seed, and otherwise from another', () => { expect(make(7)).toEqual(make(7)); expect(make(8)).not.toEqual(make(7)); });
  it('hold 1 to 6 stars, about half of them alone, and all pass the rules that say what lasts', () => {
    const n = many.map(s => stars(s).length); expect(Math.min(...n)).toBe(1); expect(Math.max(...n)).toBeLessThanOrEqual(6); const alone = n.filter(x => x === 1).length / n.length; expect(alone).toBeGreaterThan(.44); expect(alone).toBeLessThan(.65);
    for (const [i, s] of many.entries()) expect(trouble(s), `seed ${i + 1}`).toEqual([]);
    for (const k of [1, 2, 3, 4, 5, 6]) expect(stars(make(3, { stars: k })).length).toBeLessThanOrEqual(k);
  });
  it('share among all suns the light that was seen as one star', () => {
    for (let seed = 1; seed < 80; seed++) for (const [light, age] of [[1, 4], [30, 1], [900, 9], [2e5, .01]] as const) { const s = makeSystem({ seed, mass: 1, age, metals: 0, light }), all = stars(s).reduce((a, b) => a + redLight(b.radius / 6.957e8, b.temperature), 0); expect(all / light, `${seed} ${light} ${stars(s).length}`).toBeCloseTo(1, 2); }
  });
  it('have names and numbers that are finite and used once', () => {
    for (const s of many) { const ids = [...s.bodies, ...s.pairs].map(b => b.id); expect(new Set(ids).size).toBe(ids.length); JSON.stringify(s, (_, v) => { if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true); return v; }); }
  });
  it('have planets of the kinds and numbers surveys find', () => {
    const lone = many.filter(s => stars(s).length === 1), planets = lone.map(s => s.bodies.filter(b => b.kind === 'planet')), giants = planets.filter(p => p.some(b => b.make === 'giant')).length / lone.length;
    expect(giants).toBeGreaterThan(.12); expect(giants).toBeLessThan(.4); const mean = planets.reduce((a, p) => a + p.length, 0) / lone.length; expect(mean).toBeGreaterThan(2); expect(mean).toBeLessThan(7);
    expect(new Set(planets.flat().map(b => b.make)).size).toBeGreaterThanOrEqual(5);
  });
});
describe('orbits', () => {
  it('solve Kepler for every oval', () => { for (const e of [0, .1, .5, .9, .99, .999]) for (let i = 0; i < 200; i++) { const x = eccentricAnomaly(i / 200, e); expect(Math.abs(x - e * Math.sin(x) - 2 * Math.PI * i / 200)).toBeLessThan(1e-13); } });
  const s = many.find(x => stars(x).length === 1 && x.bodies.some(b => b.kind === 'moon' && b.locked) && x.bodies.filter(b => b.kind === 'planet').length > 3)!;
  it('keep energy and the pole of the orbit, near today and a billion years off', () => {
    for (const from of [0n, steps(YEAR_S) * 1000000000n, -steps(YEAR_S) * 1000000000n]) for (const b of s.bodies.filter(b => b.orbit)) {
      const T = periodOf(s, b.id), h = T * 1e-5, mu = G * (massOf(s, b.about!) + b.mass), at = (t: bigint) => { const p = places(s, t); return sub(p.get(b.id)!, p.get(b.about!)!); };
      const t = from + steps(.3 * T), r = at(t), v = sub(at(t + steps(h)), at(t - steps(h))).map(x => x / 2 / h) as Vector3;
      expect(dot(v, v) / 2 - mu / len(r), b.name).toBeCloseTo(0, -Math.ceil(Math.log10(mu / b.orbit!.a)) - 1); expect((dot(v, v) / 2 - mu / len(r)) / (-mu / 2 / b.orbit!.a)).toBeCloseTo(1, 3);
      expect(Math.abs(dot(r, orbitAxes(s, b.about, b.orbit!)[2])) / len(r)).toBeLessThan(1e-9);
    }
  });
  it('do not depend on the way to a moment, and come round again', () => { const b = s.bodies.find(b => b.kind === 'planet')!, T = periodOf(s, b.id), t = steps(T); expect([...places(s, t)]).toEqual([...places(s, t)]); expect(len(sub(places(s, t).get(b.id)!, places(s, 0n).get(b.id)!)) / b.orbit!.a).toBeLessThan(1e-8); });
  it('keep one face of a locked moon to its planet', () => {
    const m = s.bodies.find(b => b.kind === 'moon' && b.locked)!;
    for (const k of [0, .13, .4, .77]) { const t = steps(k * periodOf(s, m.id)), p = places(s, t), to = sub(p.get(m.about!)!, p.get(m.id)!), [x, y] = turnOf(s, m, t); expect(dot(to, x) / len(to)).toBeGreaterThan(Math.cos(2.5 * m.orbit!.e + 1e-6)); expect(Math.abs(dot(to, y) / len(to))).toBeLessThan(2.5 * m.orbit!.e + 1e-6); }
  });
  it('move two suns about their common middle', () => {
    const d = many.find(x => stars(x).length === 2)!, p = d.pairs[0]!, at = places(d, steps(1e7)), a = at.get('A')!, b = at.get('B')!;
    expect(len([0, 1, 2].map(i => a[i]! * massOf(d, 'A') + b[i]! * massOf(d, 'B')) as Vector3) / massOf(d, 'AB') / p.orbit.a).toBeLessThan(1e-12); expect(p.orbit.a / AU).toBeGreaterThan(.01);
  });
});
