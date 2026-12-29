/** `barEnds` spurs and lanes (ADR 0125): a spur winds as the arms do; the bar's lanes sit at its edge. */
import { describe, expect, it } from 'vitest';
import { barLenOf } from '../../src/core/params';
import { presetParams } from '../../src/core/presets';
import { barWinding } from '../../src/fallback/kernels/stipple';
import { barWindingCpu } from '../../src/model/curves';
import { dustLanes } from '../../src/model/lanes';
import { makeVariation } from '../../src/model/variation';
import { META } from './support/vectors';

const DEG = Math.PI / 180;

describe('barWinding', () => {
  it('is the kernel and the model tier alike', () => {
    for (const p of [10, 22, 40, 60].map((d) => d * DEG))
      for (const u of [0, 0.1, 0.4, 0.5, 0.9, 1.6])
        expect(Math.abs(barWinding(p, u) - barWindingCpu(p, u))).toBeLessThan(2e-4);
  });

  it('winds fast where the arm leaves the bar and as v21 does well past it', () => {
    const p = 25 * DEG;
    const d = (u: number) => (barWindingCpu(p, u + 1e-4) - barWindingCpu(p, u)) / 1e-4;
    // the pitch there is a quarter of itself: the winding is cot(p/4), far above cot(p)
    expect(d(0.001)).toBeGreaterThan(2 * (1 / Math.tan(p)));
    // beyond 0.5 of ln R the winding per ln R is v21's cot(p)
    expect(d(0.8)).toBeCloseTo(1 / Math.tan(p), 3);
  });

  it('gives a spur an advance that grows with radius and equals v21 far from the bar', () => {
    const ps = 30 * DEG;
    const adv = (u0: number, u1: number) => barWindingCpu(ps, u1) - barWindingCpu(ps, u0);
    expect(adv(0.2, 0.5)).toBeGreaterThan(0);
    // two radii both past the bar's ramp: v21's ln(R/R0) / tan(p)
    expect(adv(0.7, 1.2)).toBeCloseTo(0.5 / Math.tan(ps), 9);
  });
});

describe('the bar lanes', () => {
  it('lie along the bar edge, not inside its dense core, as a continuous run of points', () => {
    const make = (barEnds: number) => {
      const P = presetParams('Barred spiral', 7, {
        barEnds,
        barAuto: 1,
        incl: 20,
        dustScribble: 0.9,
      });
      return { P, L: dustLanes(P, makeVariation(P, META), undefined, P.incl) };
    };
    const on = make(1);
    expect(make(0).L.pts.length).toBeLessThan(on.L.pts.length);
    const bl = barLenOf(on.P);
    // the points on the lane's curve, |y| = bl (0.07 + 0.08 (x / bl)²), opposite in sign to x
    const lane = on.L.pts.filter((h) => {
      const x = h[0];
      const y = h[1];
      return (
        Math.abs(x) <= 0.93 * bl &&
        x * y < 0 &&
        Math.abs(Math.abs(y) - bl * (0.07 + 0.08 * (x / bl) ** 2)) < 1e-6 * bl
      );
    });
    expect(lane.length).toBeGreaterThan(40);
    expect(lane.filter((h) => h[0] > 0).length).toBe(lane.filter((h) => h[0] < 0).length);
    const xs = lane
      .filter((h) => h[0] > 0)
      .map((h) => h[0])
      .sort((a, b) => a - b);
    let worst = 0;
    for (let i = 1; i < xs.length; i++) worst = Math.max(worst, (xs[i] ?? 0) - (xs[i - 1] ?? 0));
    expect(worst).toBeLessThan(0.1 * bl);
  });
});
