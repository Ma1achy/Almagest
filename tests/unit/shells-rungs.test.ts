/**
 * `dynAuto` shells on the analytic ladder, and the limb (ADR 0128): the rungs stand where the time is
 * a whole number of half-periods, the detection tests exactly these radii, and a shell's stroke is
 * broad and full at the cap's tip and thinner and fainter toward its opening.
 */
import { describe, expect, it } from 'vitest';
import { presetParams } from '../../src/core/presets';
import { CpuShells } from '../../src/fallback/kernels/shells';
import type { Curve } from '../../src/model/curves';
import {
  SHELL_DT,
  detectArcsCpu,
  radialHalfPeriod,
  shellCurves,
  shellParamsOf,
  shellRungs,
  shellSteps,
  type ShellArc,
} from '../../src/sim/shells';

const sim = (seed: number, over: Record<string, number>) => {
  const p = shellParamsOf(presetParams('Shell galaxy', seed, over));
  const s = new CpuShells(p);
  s.run();
  return { p, s };
};

describe('the analytic ladder', () => {
  it('puts each rung where the time is a whole number of half-periods', () => {
    const p = shellParamsOf(presetParams('Shell galaxy', 1, { dynAuto: 1 }));
    const g = shellRungs(p);
    const t = shellSteps(p) * SHELL_DT;
    for (let i = 0; i < g.r.length; i++) {
      const per = radialHalfPeriod(g.r[i] as number);
      expect(((g.m0 + i) * per) / t).toBeCloseTo(1, 3);
      if (i) expect(g.r[i] as number).toBeLessThan(g.r[i - 1] as number);
    }
    expect(g.r[0] as number).toBeLessThan(4.2);
    expect(radialHalfPeriod(g.r[0] as number) * (g.m0 - 1)).toBeLessThan(t);
  });

  it('is the histogram detection, unchanged, without dynAuto', () => {
    const s = new CpuShells(shellParamsOf(presetParams('Shell galaxy', 3, {})));
    s.run();
    expect(s.arcs).toEqual(detectArcsCpu(s.xs, s.n, false));
  });

  it('puts the detected shells on the rungs, on the side of their parity', () => {
    const { p, s } = sim(2, { dynAuto: 1 });
    const g = shellRungs(p);
    expect(s.arcs.length).toBeGreaterThan(0);
    for (const a of s.arcs) {
      const k = Array.from(g.r).findIndex((r) => r === a.R);
      expect(k).toBeGreaterThanOrEqual(0);
      expect((g.m0 + k) & 1 ? -1 : 1).toBe(a.side);
    }
  });

  it('reports a ladder of shells, eight and more in a long run', () => {
    // v21's detection reports two or three a side; here every rung the starts supply (3% of the
    // stars within 0.1 of its radius) is one: 6–7 at the default 6000 stars and 9000, and 13 at
    // 12000 over twice the time
    for (const seed of [1, 2, 3, 4]) {
      const base = sim(seed, { dynAuto: 1 }).s.arcs.length;
      const long = sim(seed, { dynAuto: 1, shellTime: 140, shellStars: 12000 }).s.arcs.length;
      expect(base).toBeGreaterThanOrEqual(6);
      expect(base).toBeLessThanOrEqual(8);
      expect(long).toBeGreaterThanOrEqual(10);
      expect(long).toBeLessThanOrEqual(16);
    }
  });

  it('is the same list whatever the final positions drift by', () => {
    const { p, s } = sim(2, { dynAuto: 1 });
    const g = shellRungs(p);
    const moved = Float32Array.from(s.xs, (v, i) => (i % 4 === 3 ? v : v + 3e-4 * Math.sin(i)));
    const a = detectArcsCpu(s.xs, s.n, true, g);
    const b = detectArcsCpu(moved, s.n, true, g);
    expect(b.map((x) => [x.R, x.side])).toEqual(a.map((x) => [x.R, x.side]));
  });
});

describe('the limb', () => {
  it('draws a shell as its stroke and a broader, fuller overlay on the middle half', () => {
    const arcs: ShellArc[] = [{ R: 3, side: 1, open: 1.1 }];
    const p = shellParamsOf(presetParams('Shell galaxy', 7, { dynAuto: 1 }));
    const c = shellCurves(arcs, p, undefined, undefined, false);
    expect(c.length).toBe(2);
    const [whole, core] = c as [Curve, Curve];
    expect(whole.pts.length).toBe(41);
    expect(core.w).toBeGreaterThan(whole.w);
    expect(core.a).toBeLessThanOrEqual(whole.a);
    expect(core.k).toBe(whole.k);
    // the overlay is the middle half of the arc, and holds the tip on the axis
    expect(core.pts.length).toBe(21);
    expect(core.pts[0]).toEqual(whole.pts[10]);
    expect(core.pts[20]).toEqual(whole.pts[30]);
    const ax = (p.shellAxis * Math.PI) / 180;
    expect(core.pts.some((q) => Math.abs(Math.atan2(q[1], q[0]) - ax) < 1e-6)).toBe(true);
  });

  it('is one stroke a shell without dynAuto', () => {
    const arcs: ShellArc[] = [{ R: 3, side: 1, open: 1.1 }];
    const p = shellParamsOf(presetParams('Shell galaxy', 7, {}));
    expect(shellCurves(arcs, p, undefined, undefined, false).length).toBe(1);
  });
});
