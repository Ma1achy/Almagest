import { describe, expect, it } from 'vitest';
import { atTime, axes, circle } from '../../../../src/journey/orbits/conic';
import { HOME } from '../../../../src/journey/known';
import { System } from '../../../../src/journey/system';
import { flyby, meet, pull, raise, replane, transfer, type Route } from '../../../../src/journey/orbits/transfer';
import { add, dot, len, sub } from '../../../../src/journey/orbits/vec';

const sys = new System(HOME), DAY = 86400;
/** Largest jumps in place and speed between legs. */
export function joins(r: Route, s: System) { let d = 0, v = 0; for (let i = 1; i < r.legs.length; i++) { const a = r.legs[i - 1]!, b = r.legs[i]!; if (r.kicks.some(k => Math.abs(k.at - b.t0) < 1e-6 && k.why === 'flyby')) continue; const x = atTime(a.path, b.t0), y = atTime(b.path, b.t0), o = s.from(a.frame, b.frame, b.t0); d = Math.max(d, len(sub(add(o.r, y.r), x.r))); v = Math.max(v, len(sub(add(o.v, y.v), x.v))); } return { d, v }; }

describe('transfers', () => {
  it('Hohmann from 191 km to the 24-hour orbit costs 3.935 km/s (Vallado, example 6-1)', () => {
    const r = raise(sys, { from: { world: 'earth', q: 6569481.37, pole: [0, 0, 1] }, to: { world: 'earth', q: 42159480 }, leave: 0, arrive: 0, pole: [0, 0, 1] } as never)!;
    expect(r.dv / 1000).toBeCloseTo(3.935, 2); expect(r.legs[0]!.t1 / 60).toBeCloseTo(315.4, 0);
  });
  it('Earth to Moon in 3 days: some 3.1 km/s to leave and 0.8 to 1 to stay, as Apollo', () => {
    for (let k = 0; k < 27; k += 3) for (const pole of [[0, 0, 1], [0, 0, -1], [1, 0, 0.2]] as const) {
      const r = transfer(sys, { from: { world: 'earth', q: 6.371e6 + 185e3, pole: [0, 0, 1] }, to: { world: 'moon', q: 1.7374e6 + 110e3, pole: [...pole] }, leave: k * DAY, arrive: (k + 3) * DAY, pole: [0, 0, 1] })!;
      expect(r, `day ${k}`).not.toBeNull(); const j = joins(r, sys);
      expect(j.d).toBeLessThan(0.01); expect(j.v).toBeLessThan(1e-6); expect(Math.abs(r.legs[0]!.t0 - k * DAY)).toBeLessThan(1); expect(r.legs[0]!.path.q).toBeCloseTo(6.556e6, -1);
      expect(r.legs.at(-1)!.path.q).toBeCloseTo(1.8474e6, -2); expect(r.kicks[0]!.dv).toBeGreaterThan(3050); expect(r.kicks[0]!.dv).toBeLessThan(3200); expect(r.kicks[1]!.dv).toBeGreaterThan(750); expect(r.kicks[1]!.dv).toBeLessThan(1100);
    }
  });
  it('and back again', () => {
    const r = transfer(sys, { from: { world: 'moon', q: 1.85e6, pole: [0, 0, 1] }, to: { world: 'earth', q: 6.6e6, pole: [0, 0, 1] }, leave: 0, arrive: 3 * DAY, pole: [0, 0, 1] })!;
    expect(joins(r, sys).d).toBeLessThan(0.01); expect(r.legs.at(-1)!.path.q).toBeCloseTo(6.6e6, -2); expect(r.kicks[0]!.dv).toBeLessThan(1200);
  });
  it('Earth to Mars: the best window of two years costs what the porkchop plots say, 5.6 to 6.3 km/s', () => {
    let best: Route | null = null, n = 0;
    for (let d = 0; d < 790; d += 10) for (let f = 150; f < 400; f += 20) { const r = transfer(sys, { from: { world: 'earth', q: 6.671e6, pole: [0, 0, 1] }, to: { world: 'mars', q: 3.69e6, pole: [0, 0, 1] }, leave: d * DAY, arrive: (d + f) * DAY, pole: [0, 0, 1] }); if (r) { n++; if (!best || r.dv < best.dv) best = r; } }
    expect(n).toBeGreaterThan(900); expect(best!.dv).toBeGreaterThan(5400); expect(best!.dv).toBeLessThan(6300); const j = joins(best!, sys); expect(j.d).toBeLessThan(1); expect(j.v).toBeLessThan(1e-4);
  });
  it('past the Moon and home: joins hold and some days need no push at the Moon', () => {
    let least = Infinity, n = 0;
    for (let k = 0; k < 10; k++) for (let f = 2.6; f < 4; f += 0.2) for (let b = 2.6; b < 5; b += 0.2) {
      const r = flyby(sys, { from: { world: 'earth', q: 6.556e6, pole: [0, 0, 1] }, to: { world: 'earth', q: 6.5e6, pole: [0, 0, -1] }, via: 'moon', at: (k * 3 + f) * DAY, lowest: 1.75e6, leave: k * 3 * DAY, arrive: (k * 3 + f + b) * DAY, pole: [0, 0, 1] });
      if (!r) continue; n++; const j = joins(r, sys); expect(j.d).toBeLessThan(2000); least = Math.min(least, r.kicks.find(x => x.why === 'flyby')?.dv ?? 0);
    }
    expect(n).toBeGreaterThan(20); expect(least).toBeLessThan(30);
  });
  it('from the middle of a coast to somewhere else: out of the Earth\'s reach to Mars', () => {
    const path = circle(3.986004418e14, 6.9e6, [0.3, 0, 1], 0), r = meet(sys, { from: { world: 'earth', path }, to: { world: 'mars', q: 3.7e6, pole: [0, 0, 1] }, leave: 100, arrive: 200 * DAY, pole: [0, 0, 1] })!;
    expect(r).not.toBeNull(); const j = joins(r, sys); expect(j.d).toBeLessThan(1); expect(j.v).toBeLessThan(1e-3); expect(r.legs.map(l => l.frame)).toEqual(['earth', 'sun', 'mars']);
    expect(len(atTime(r.legs[0]!.path, r.legs[0]!.t1).r) / sys.get('earth').reach).toBeCloseTo(1, 1); expect(len(sub(atTime(r.legs[0]!.path, 100).r, atTime(path, 100).r))).toBeLessThan(1);
  });
  it('from a world of one star to a world of its companion', () => {
    const AU = 1.496e11, S = 1.327e20, m = 0.6, two = new System([
      { id: 'mid', name: 'Middle', kind: 'middle', parent: null, mu: 0, radius: 0, reach: Infinity, pole: [0, 0, 1] },
      { id: 'a', name: 'A', kind: 'star', parent: 'mid', share: -m / (1 + m), orbit: { a: 20 * AU, e: 0.4, inc: 0.2, node: 0, peri: 1, turn: 0.4, period: 2.23e9 }, mu: S, radius: 7e8, reach: 8 * AU, pole: [0, 0, 1] },
      { id: 'b', name: 'B', kind: 'star', parent: 'mid', share: 1 / (1 + m), orbit: { a: 20 * AU, e: 0.4, inc: 0.2, node: 0, peri: 1, turn: 0.4, period: 2.23e9 }, mu: S * m, radius: 5e8, reach: 6 * AU, pole: [0, 0, 1] },
      { id: 'p', name: 'P', kind: 'planet', parent: 'a', orbit: { a: AU, e: 0.02, inc: 0, node: 0, peri: 0, turn: 0, period: 365.25 * DAY }, mu: 4e14, radius: 6.4e6, reach: 9e8, pole: [0, 0, 1] },
      { id: 'q', name: 'Q', kind: 'planet', parent: 'b', orbit: { a: 0.7 * AU, e: 0.02, inc: 0.1, node: 0, peri: 0, turn: 0.3, period: 276 * DAY }, mu: 3e14, radius: 6e6, reach: 7e8, pole: [0, 0, 1] }]);
    let n = 0; for (let k = 0; k < 8; k++) {
      const r = meet(two, { from: { world: 'p', q: 6.9e6, pole: [0, 0, 1] }, to: { world: 'q', q: 6.6e6, pole: [0, 0, 1] }, leave: k * 45 * DAY, arrive: k * 45 * DAY + 6 * 365 * DAY, pole: [0, 0, 1] });
      if (!r) continue; n++; expect(r.legs.map(l => l.frame)).toEqual(['p', 'a', 'b', 'q']); const j = joins(r, two); expect(j.d).toBeLessThan(10); expect(j.v).toBeLessThan(0.01);
    }
    expect(n).toBeGreaterThan(4);
  });
  it('pulling a path at a point keeps its ends', () => {
    const r = transfer(sys, { from: { world: 'earth', q: 6.6e6, pole: [0, 0, 1] }, to: { world: 'moon', q: 1.9e6, pole: [0, 0, 1] }, leave: 0, arrive: 3 * DAY, pole: [0, 0, 1] })!, l = r.legs[0]!, t = 1.2 * DAY, to = add(atTime(l.path, t).r, [0, 0, 1], 3e7), p = pull(l, t, to, [0, 0, 1])!;
    expect(len(sub(atTime(p.legs[0].path, t).r, to))).toBeLessThan(1); expect(len(sub(atTime(p.legs[1].path, l.t1).r, atTime(l.path, l.t1).r))).toBeLessThan(5); expect(p.kicks[1]!.dv).toBeGreaterThan(10);
  });
  it('turns a plane where the planes meet: 2 v sin(i/2)', () => {
    const o = circle(3.986e14, 7e6, [0, 0, 1], 0), k = replane('earth', o, [Math.sin(0.5), 0, Math.cos(0.5)], 500)!;
    expect(k.dv).toBeCloseTo(2 * Math.sqrt(3.986e14 / 7e6) * Math.sin(0.25), 3); expect(dot(axes(k.after)[2], [Math.sin(0.5), 0, Math.cos(0.5)])).toBeCloseTo(1, 9); expect(k.at).toBeGreaterThan(500);
  });
});
