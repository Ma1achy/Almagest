/**
 * `dynAuto` shells, the wide ladder (ADR 0127): up to eight shells are reported a side, their
 * edges are traced further round the axis, and in the scene each is drawn as two meridians.
 */
import { describe, expect, it } from 'vitest';
import { presetParams } from '../../src/core/presets';
import { CpuShells } from '../../src/fallback/kernels/shells';
import {
  OPEN_MAX_AUTO,
  OPEN_MIN_AUTO,
  SHELL_ARC_SLOTS,
  arcsOf,
  detectArcsCpu,
  shellCurves,
  shellParamsOf,
  type ShellArc,
} from '../../src/sim/shells';

const sim = (seed: number, over: Record<string, number>) => {
  const p = shellParamsOf(presetParams('Shell galaxy', seed, over));
  const s = new CpuShells(p);
  s.run();
  return { p, s };
};

describe('the wide ladder', () => {
  it('reports at most three a side at 0, and more with dynAuto over seeds', () => {
    let off = 0;
    let on = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const a = sim(seed, {}).s.arcs;
      const b = sim(seed, { dynAuto: 1 }).s.arcs;
      for (const side of [1, -1]) {
        expect(a.filter((x) => x.side === side).length).toBeLessThanOrEqual(3);
        expect(b.filter((x) => x.side === side).length).toBeLessThanOrEqual(8);
      }
      off += a.length;
      on += b.length;
    }
    expect(on).toBeGreaterThan(off);
  });

  it('opens the auto arcs wider, inside the clamp', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const { s } = sim(seed, { dynAuto: 1 });
      for (const a of s.arcs) {
        expect(a.open).toBeGreaterThanOrEqual(OPEN_MIN_AUTO - 1e-6);
        expect(a.open).toBeLessThanOrEqual(OPEN_MAX_AUTO + 1e-6);
      }
      for (const a of detectArcsCpu(s.xs, s.n, false))
        expect(a.open).toBeLessThanOrEqual(1.3 + 1e-6);
    }
  });

  it('reads sixteen slots from the buffer, in order', () => {
    const buf = new Float32Array(SHELL_ARC_SLOTS * 4);
    buf.set([3, 1, 0.8, 1], 0);
    buf.set([2.5, 1, 0.9, 1], 4 * 7);
    buf.set([3.2, -1, 0.7, 1], 4 * 8);
    expect(arcsOf(buf).map((a) => a.R)).toEqual([3, 2.5, 3.2].map(Math.fround));
  });
});

describe('the drawn shells', () => {
  const arcs: ShellArc[] = [
    { R: 3, side: 1, open: 1.1 },
    { R: 3.6, side: -1, open: 0.9 },
  ];
  const p = shellParamsOf(presetParams('Shell galaxy', 7, { dynAuto: 1 }));
  const flat = shellParamsOf(presetParams('Shell galaxy', 7, {}));

  it('draws two meridians a shell in the scene, out of the disc plane, with no rim', () => {
    const c = shellCurves(arcs, p, undefined, undefined, true);
    // four strokes a meridian (the stroke and its three limb windows, ADR 0127), two meridians a shell
    expect(c.length).toBe(16);
    for (const k of c) {
      const zs = k.pts.map((q) => Math.abs(q[2]));
      expect(Math.max(...zs)).toBeGreaterThan(0.5);
    }
    // the pair of a shell lies on opposite sides of the plane
    const z0 = c[0]?.pts[2]?.[2] ?? 0;
    const z1 = c[4]?.pts[2]?.[2] ?? 0;
    expect(z0 * z1).toBeLessThan(0);
  });

  it('keeps every point of a meridian on the shell sphere', () => {
    for (const c of shellCurves(arcs, p, undefined, undefined, true).slice(0, 8))
      for (const q of c.pts) expect(Math.hypot(q[0], q[1], q[2])).toBeCloseTo(3, 4);
  });

  it('is the flat arc and the rim without dynAuto', () => {
    expect(shellCurves(arcs, flat, undefined, undefined, true).length).toBe(4);
    const one = shellCurves(arcs, flat, undefined, undefined, false);
    expect(one.length).toBe(2);
    expect(one[0]?.pts.every((q) => q[2] === 0)).toBe(true);
  });
});
