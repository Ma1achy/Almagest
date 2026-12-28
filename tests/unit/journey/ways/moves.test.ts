import { describe, expect, it } from 'vitest';
import { circle } from '../../../../src/core/physics/orbits/conic';
import { along, type Piece } from '../../../../src/journey/ship/record';
import { System } from '../../../../src/journey/worlds/system';
import { add, cross, dot, len, scale, sub, type Vector3 } from '../../../../src/core/math/vec';
import { airPass, meet, meetPush, meetSoonest, sailShape, sailTime, spiral, spiralCost, spiralTurns, type Hook, type Repel, type Sail } from '../../../../src/journey/ways/moves';

const EARTH = 3.986004418e14, SUN = 1.32712440018e20, AU = 1.495978707e11, DAY = 86400, sys = new System([]);
const slope = (p: Piece, t: number, h: number) => scale(add(sub(scale(along(p, t + h, sys).r, 8), scale(along(p, t - h, sys).r, 8)), sub(along(p, t + 2 * h, sys).r, along(p, t - 2 * h, sys).r), -1), 1 / (12 * h));
const bend = (p: Piece, t: number, h: number) => scale(sub(along(p, t + h, sys).v, along(p, t - h, sys).v), 1 / (2 * h));
const fits = (p: Piece, h: number, tol = 1e-6) => { for (let i = 1; i < 40; i++) { const t = p.t0 + (p.t1 - p.t0) * i / 40, v = along(p, t, sys).v; expect(len(sub(slope(p, t, h), v)) / len(v)).toBeLessThan(tol); } };

describe('meet and brake', () => {
  it('joins both ends, and its speed is the slope of its place', () => {
    const a = { r: [1, 2, 3].map(x => x * 1e9) as Vector3, v: [3e4, 0, 100] as Vector3 }, b = { r: [9e10, 5e10, 0] as Vector3, v: [0, -2e4, 0] as Vector3 }, m = meet('s', 50, a, b, 3e5);
    const e = along(m, m.t1, sys); expect(len(sub(e.r, b.r))).toBeLessThan(0.1); expect(len(sub(e.v, b.v))).toBeLessThan(1e-6); fits(m, 30);
    for (const t of [2e4, 1e5, 1.5e5, 2.8e5]) expect(len(sub(bend(m, t, 20), meetPush(m, t)))).toBeLessThan(1e-6);
  });
  it('Mars distances at one g: 1.7 to 4.7 days (Cook)', () => {
    for (const [d, days] of [[5.5e10, 1.73], [4e11, 4.68]] as const) { const m = meetSoonest('s', 0, { r: [0, 0, 0], v: [0, 0, 0] }, () => ({ r: [d, 0, 0], v: [0, 0, 0] }), 9.81, 0); expect(m.t1 / DAY / days).toBeGreaterThan(0.99); expect(m.t1 / DAY / days).toBeLessThan(1.04); }
  });
});
describe('spiral', () => {
  it('low orbit to the 24 hour orbit costs the difference of speeds; with a tilt of 28.5 degrees 5.78 km/s and 191 days at .35 mm/s2 (Edelbaum)', () => {
    const v0 = Math.sqrt(EARTH / 7e6), v1 = Math.sqrt(EARTH / 4.2166e7), c = spiralCost(v0, v1, 28.5 * Math.PI / 180);
    expect(c).toBeCloseTo(5784, -1); expect(c / 3.5e-4 / DAY).toBeCloseTo(191.3, 0); expect(spiralCost(v0, v1, 0)).toBeCloseTo(v0 - v1, 6);
  });
  it('ends as a circle, turns as the sum says, and needs the push it claims', () => {
    const f = 1e-3, r: Vector3 = [7e6, 0, 0], v: Vector3 = [0, Math.sqrt(EARTH / 7e6), 0], p = spiral('w', EARTH, 0, { r, v }, 2.1e7, f), e = along(p, p.t1, sys);
    expect(len(e.r)).toBeCloseTo(2.1e7, 0); expect(len(e.v) / Math.sqrt(EARTH / 2.1e7)).toBeCloseTo(1, 9); expect(Math.abs(dot(e.r, e.v)) / len(e.r)).toBeLessThan(1e-6);
    const v1 = Math.sqrt(EARTH / 2.1e7), turns = (len(v) ** 4 - v1 ** 4) / (4 * f * EARTH) / (2 * Math.PI); expect(Math.abs(spiralTurns(p) / turns - 1)).toBeLessThan(0.08); fits(p, 5, 2e-6);
    for (let i = 4; i < 36; i++) { const t = p.t1 * i / 40, s = along(p, t, sys), a = sub(bend(p, t, 2), scale(s.r, -EARTH / len(s.r) ** 3)); expect(dot(a, s.v) / len(s.v) / f).toBeCloseTo(1, 1); expect(len(a) / f).toBeLessThan(1.1); }
  });
});
describe('light', () => {
  it('a sail follows its spiral under pull and light alone', () => {
    const light = 0.17, tilt = 0.6155, x: Vector3 = [1, 0, 0], y: Vector3 = [0, 1, 0], t1 = sailTime(SUN, AU, 1.524 * AU, light, tilt), p: Sail = { kind: 'sail', frame: 's', t0: 0, t1, mu: SUN, x, y, r0: AU, light, tilt };
    expect(len(along(p, t1, sys).r) / AU).toBeCloseTo(1.524, 9); fits(p, 2000);
    for (let i = 1; i < 20; i++) {
      const t = t1 * i / 20, s = along(p, t, sys), R = len(s.r), out = scale(s.r, 1 / R), on = cross([0, 0, 1], out), a = add(bend(p, t, 2000), out, SUN / R / R), k = light * SUN / R / R * Math.cos(tilt) ** 2;
      expect(dot(a, out) / (k * Math.cos(tilt))).toBeCloseTo(1, 5); expect(dot(a, on) / (k * Math.sin(tilt))).toBeCloseTo(1, 5);
    }
    expect(sailShape(light, -tilt).slope).toBeLessThan(0);
  });
  it('light brakes a thin sail and never turns up a push of its own', () => {
    const p: Repel = { kind: 'repel', frame: 's', t0: -4e6, t1: 4e6, mu: 40 * SUN, a: 40 * SUN / 5e6 ** 2, e: 1.4, x: [1, 0, 0], y: [0, 1, 0], tp: 0 }; fits(p, 0.5);
    for (const t of [-3e6, -1e4, 0, 1e5]) { const s = along(p, t, sys), R = len(s.r); expect(dot(s.v, s.v) / 2 + p.mu / R).toBeCloseTo(5e6 ** 2 / 2, -5); expect(len(sub(bend(p, t, 0.5), scale(s.r, p.mu / R ** 3))) / (p.mu / R / R)).toBeLessThan(1e-3); }
  });
  it('4.6 % of light speed can be shed at a Sun-like star (Heller and Hippke): a sail of graphene weight, five radii out', () => {
    // Speed whose energy the light takes up between far away and 5 radii of Alpha Centauri A: 1.522 Suns of light, 1.224 radii, 8.6e-4 g/m2.
    const push = 1.522 * 3.828e26 / (4 * Math.PI * 2.998e8) * 2 / 8.6e-7 - 1.1 * SUN, v = Math.sqrt(2 * push / (5 * 1.224 * 6.957e8)); expect(v / 2.998e8).toBeGreaterThan(0.03); expect(v / 2.998e8).toBeLessThan(0.06);
  });
});
describe('hook and air', () => {
  it('a 600 km line, middle at 700 km, tip 3.5 km/s: the tip passes over turning ground at some 3.6 km/s (HASTOL)', () => {
    const R = 6.378e6, path = circle(EARTH, R + 7e5, [0, 0, 1], 0, [1, 0, 0]), p: Hook = { kind: 'hook', frame: 'w', t0: 0, t1: 600, path, line: 6e5, rate: 3500 / 6e5, x: [-1, 0, 0], y: [0, -1, 0] }, s = along(p, 0, sys);
    expect(len(s.r) - R).toBeCloseTo(1e5, 0); expect((len(s.v) - 7.292e-5 * len(s.r)) / 1000).toBeCloseTo(3.6, 0); fits(p, 0.5);
  });
  it('skimming Mars sheds 1.76 km/s at about 2.5 g', () => {
    // Speed at the top of the air 5.4 to 5.7 km/s. Find the air that takes 1760 m/s at 120 kg/m2 and see the push.
    const mu = 4.2828e13, q = 3.3895e6 + 5e4, e = 1 + 7.9e6 * q / mu; let lo = 1e-7, hi = 1e-2; for (let i = 0; i < 60; i++) { const m = Math.sqrt(lo * hi); if (airPass(mu, q, e, m, 8e3, 120).dv < 1760) lo = m; else hi = m; }
    const g = airPass(mu, q, e, lo, 8e3, 120).push / 9.81; expect(g).toBeGreaterThan(1.5); expect(g).toBeLessThan(4);
  });
});
