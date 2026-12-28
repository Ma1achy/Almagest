import { atan2 } from '../../../../src/core/math/det';
import { describe, expect, it } from 'vitest';
import { atTime, period, through, type Elements, type State } from '../../../../src/core/physics/orbits/conic';
import { along, curve, gazeAt, paceAt, watch, watchAt, type Burn, type Ground, type Journey } from '../../../../src/journey/ship/record';
import { System, type World } from '../../../../src/journey/worlds/system';
import { add, cross, dot, facing, len, qangle, rotate, scale, sub, type Vector3 } from '../../../../src/core/math/vec';

const MU = 3.986004418e14;
const world: World = { id: 'w', name: 'W', kind: 'planet', parent: null, mu: MU, radius: 6.371e6, reach: 9e8, pole: [0.3, 0.1, 0.9], day: 86164 };
const sys = new System([world]);
const slope = (f: (t: number) => State, t: number, h: number) => scale(add(sub(scale(f(t + h).r, 8), scale(f(t - h).r, 8)), sub(f(t + 2 * h).r, f(t - 2 * h).r), -1), 1 / (12 * h));

describe('turns and angles', () => {
  it('atan2 matches Math', () => { for (let i = 0; i < 2000; i++) { const y = Math.sin(i * 1.7) * 10 ** ((i % 13) - 6), x = Math.cos(i * 2.3); expect(Math.abs(atan2(y, x) - Math.atan2(y, x))).toBeLessThan(2e-15); } });
  it('facing looks ahead with its top up', () => {
    for (let i = 0; i < 200; i++) { const a: Vector3 = [Math.sin(i), Math.cos(i * 1.3), Math.sin(i * 0.7 + 1)], q = facing(a, [0, 0, 1]); expect(len(sub(rotate(q, [0, 0, -1]), scale(a, 1 / len(a))))).toBeLessThan(1e-14); expect(rotate(q, [0, 1, 0])[2]).toBeGreaterThan(0); }
  });
});
describe('conics', () => {
  it('place and speed give the elements back, from circles to fast hyperbolas', () => {
    for (const e of [0, 1e-9, 0.01, 0.6, 0.97, 0.9999999, 1, 1.0000001, 1.2, 3, 40]) for (const dt of [-3e5, -4000, -1, 0, 10, 2500, 8e4]) {
      const o: Elements = { mu: MU, q: 7e6, e, inc: 0.7, node: -2, peri: 1.1, tp: 100 }, s = atTime(o, 100 + dt), b = atTime(through(MU, s, 100 + dt), 100 + dt + 500), c = atTime(o, 600 + dt);
      expect(len(sub(b.r, c.r)) / len(c.r)).toBeLessThan(3e-9);
      expect(Math.abs(dot(s.v, s.v) / 2 - MU / len(s.r) + MU * (1 - e) / 2 / 7e6) / (MU / 7e6)).toBeLessThan(1e-12);
      expect(Math.abs(len(cross(s.r, s.v)) / Math.sqrt(MU * 7e6 * (1 + e)) - 1)).toBeLessThan(1e-12);
    }
  });
  it('speed is the slope of place', () => { for (const e of [0, 0.5, 1, 2]) { const o: Elements = { mu: MU, q: 7e6, e, inc: 1, node: 1, peri: 2, tp: 0 }; for (const t of [-5000, 300, 9000]) expect(len(sub(slope(x => atTime(o, x), t, 2), atTime(o, t).v))).toBeLessThan(1e-4); } });
  it('a turn brings it back', () => { const o: Elements = { mu: MU, q: 7e6, e: 0.4, inc: 1, node: 1, peri: 2, tp: 0 }, p = period(o); expect(len(sub(atTime(o, 1234).r, atTime(o, 1234 + 1000 * p).r))).toBeLessThan(0.1); });
});
describe('pieces', () => {
  it('a burn leaves one conic and ends on the other, pushing one way', () => {
    const s: State = { r: [7e6, 0, 0], v: [0, 7546, 0] }, dv = 3100, before = through(MU, s, 1000), after = through(MU, { r: s.r, v: [0, 7546 + dv, 0] }, 1000);
    const p: Burn = { kind: 'burn', frame: 'w', t0: 800, t1: 1200, before, after, at: 1000, dv, by: 'engine' };
    expect(len(sub(along(p, 800, sys).r, atTime(before, 800).r))).toBeLessThan(1e-6); expect(len(sub(along(p, 1200, sys).r, atTime(after, 1200).r))).toBeLessThan(1e-6);
    expect(len(sub(along(p, 1200, sys).v, atTime(after, 1200).v))).toBeLessThan(1e-9);
    let sum = 0;
    for (let t = 802; t < 1199; t += 1) {
      const m = along(p, t, sys); expect(len(sub(slope(x => along(p, x, sys), t, 0.4), m.v))).toBeLessThan(1e-3);
      const a = scale(sub(along(p, t + 0.5, sys).v, along(p, t - 0.5, sys).v), 1), g = scale(m.r, -MU / len(m.r) ** 3), push = sub(a, g);
      expect(push[1]).toBeGreaterThan(-0.05); sum += len(push);
    }
    expect(Math.abs(sum / dv - 1)).toBeLessThan(0.02);
  });
  it('the way to the ground is smooth and its speed is the slope of its place', () => {
    const p: Ground = { kind: 'ground', frame: 'w', t0: 0, t1: 900, from: [1, 0, 0], ahead: [0, 1, 0], along: [0, 0.001, 0, 0.4, 0, 0], side: [0, 1e-5, 0, 0.01, 0, 0], up: [6.45e6, -20, 0, 6.371e6, 0, 0] };
    for (const t of [10, 300, 890]) expect(len(sub(slope(x => along(p, x, sys), t, 0.5), along(p, t, sys).v))).toBeLessThan(1e-3);
    expect(len(along(p, 900, sys).r)).toBeCloseTo(6.371e6, 3); expect(curve([1, 2, 3, 4, 5, 6], 7, 7).map(x => +x.toFixed(9))).toEqual([4, 5, 6]);
  });
});
describe('pace and gaze', () => {
  const j = { pace: { step: 0.5, rates: Array.from({ length: 43 }, (_, i) => 10 ** (1 + 3 * Math.sin(i / 7) ** 2)) }, pieces: [{ kind: 'coast', frame: 'w', t0: 50, t1: 60 }] } as unknown as Journey;
  it('time runs on, its rate is its slope, and the way back finds it', () => {
    expect(watch(j)).toBe(20);
    for (let u = 0.01; u < 19.9; u += 0.173) { const a = paceAt(j, u), h = 1e-4; expect((paceAt(j, u + h).t - paceAt(j, u - h).t) / (2 * h) / a.rate).toBeCloseTo(1, 5); expect(watchAt(j, a.t)).toBeCloseTo(u, 8); }
  });
  it('the gaze has no corner', () => {
    const g = { step: 0.5, lens: Array(23).fill(0.8), at: Array.from({ length: 23 }, (_, i) => facing([Math.cos(i * i / 60), Math.sin(i * i / 60), 0.1], [0, 0, 1])) }, h = 1e-3;
    for (let u = 1; u < 9; u += 0.5) expect(Math.abs(qangle(gazeAt(g, u).q, gazeAt(g, u + h).q) - qangle(gazeAt(g, u - h).q, gazeAt(g, u).q))).toBeLessThan(5e-6);
  });
});
